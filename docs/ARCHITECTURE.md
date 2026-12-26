# 架构说明

## 总览

ChatStrategist 是一个 Electron 桌面应用。核心思路:**不接入任何聊天软件,只截屏 + OCR**,
所以对"任意聊天程序"通用。

```mermaid
flowchart TB
    subgraph Renderer[渲染层 Vue 3]
        Panel[Panel.vue 悬浮推荐面板]
        Settings[Settings.vue 设置页]
    end

    subgraph Main[主进程 Electron]
        IPC[IPC handlers]
        Flow[runCaptureFlow 流程编排]
        Cap[capture.ts]
        LLM[llm.ts]
        Store[config.ts 配置/历史]
        Tray[Tray + globalShortcut]
    end

    subgraph OS[Windows]
        PS[win-capture-ocr.ps1<br/>截图 + Windows.Media.Ocr]
        Paste[win-paste.ps1<br/>SetForegroundWindow + SendKeys]
    end

    Tray --> Flow
    IPC --> Flow
    Flow --> Cap --> PS
    Flow --> LLM
    Flow --> Store
    Flow -- wingman:state --> Panel
    Panel -- invoke --> IPC
    Settings -- invoke --> IPC
```

## 一次识别的完整时序

```mermaid
sequenceDiagram
    actor U as 用户
    participant M as 主进程
    participant P as PowerShell OCR
    participant L as 模型接口
    participant V as 面板 (Vue)

    U->>M: 按 Alt+Q (globalShortcut)
    M->>V: 显示面板(showInactive,不抢焦点)
    M->>V: state = capturing
    M->>P: 运行 win-capture-ocr.ps1
    P-->>M: JSON{window, image, lines[]}
    M->>M: parseChatFromLines(lines, width)
    M->>V: state = thinking(含识别到的对话)
    M->>L: chat/completions(人设+对话)
    L-->>M: JSON{analysis, replies[]}
    M->>V: state = done
    U->>V: 点「粘贴发送」
    V->>M: wingman:paste
    M->>M: 写剪贴板 → 隐藏面板
    M->>P: win-paste.ps1 激活原窗口 + Ctrl+V
```

## 关键模块

### 1. 截屏 + OCR (`scripts/win-capture-ocr.ps1`)

滚动加载更多上下文另用 `scripts/win-scroll.ps1`(给指定窗口发鼠标滚轮:正数向上翻,负数滚回底部),
每翻一屏截一次图 + OCR,再由 `mergeMessageBatches`(LCS 对齐 + 相似度,容忍 OCR 错字/漏行/顺序颠倒)合并。

- 取前台窗口: `GetForegroundWindow` → `DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)` 得到真实可见边界
- DPI 感知: `SetProcessDpiAwarenessContext(PER_MONITOR_AWARE_V2)`,保证高分屏坐标与像素一致
- 截图: `System.Drawing.Graphics.CopyFromScreen`
- 裁剪: 按比例裁掉 `CropTop/CropBottom/CropLeft/CropRight`(用于去掉会话列表、输入框等)
- OCR: `Windows.Media.Ocr.OcrEngine`,优先用户语言(中文系统即 zh-Hans-CN),返回每行文字 + 包围盒
- 排除自身: 若前台是本应用(面板),回退到上一次识别的外部窗口(`last-hwnd.txt`)
- 输出: 写到 `-OutJson` 指定的 UTF-8 文件(避免控制台编码问题)

### 2. OCR 行 → 对话消息 (`src/shared/chatParser.ts`)

- `normalizeOcrText`: Windows OCR 会给中文逐字加空格("那 寄 了"),去掉中文字符间的空格,保留英文词间空格
- `parseChatFromLines`:
  - 按 y 排序;每行中心点 x 落在窗口宽度 58% 以右 → `me`,否则 → `them`
  - 同侧且纵向间距 < 行高 45% 的多行 → 合并为一条消息(气泡内换行)
- `tailMessages`: 只保留最近 N 条,控制上下文长度

### 3. 提示词 (`src/shared/prompt.ts`)

- system: 聊天军师角色,要求口语自然、每条风格不同、先给一句局势分析、严格输出 JSON
- user: 聊天软件 + 窗口标题 + 对话文本 + 人设信息 + 回复条数
- `parseSuggestResult`: 容忍 markdown 代码块 / 前后废话 / 字符串数组 / 尾逗号,失败时按行兜底

### 4. 模型调用 (`src/main/llm.ts`)

- 用 Electron 的 `net.fetch`(Chromium 网络栈,走系统证书库)而不是 Node 全局 `fetch` ——
  `ai.flowdash.cn` 只下发叶子证书,Node fetch 会报 `unable to get local issuer certificate`
- OpenAI 兼容 `POST {baseURL}/chat/completions`,`stream: false`
- 90s 超时(AbortController),错误信息截断后回传面板
- `testModel`: 发一条极短消息验证连通性
- `fetchHubModels`: 调 `GET {中心地址}/models` 拉取模型中心(`ai.flowdash.cn`)的可用模型列表,设置页点选即接入

### 5. 窗口与 IPC (`src/main/index.ts`)

- **面板窗口**: 420×640,无边框透明,置顶(`screen-saver` 层级),`skipTaskbar`,`showInactive()` 不抢焦点;关闭即隐藏
- **设置窗口**: 760×700,普通窗口,`#/settings` 路由
- **托盘**: 左键 = 识别当前聊天;右键 = 菜单(识别 / 手动粘贴聊天记录 / 设置 / 退出)
- **IPC 通道**:
  - `wingman:get-config` / `wingman:set-config`(保存后重注册快捷键)
  - `wingman:get-state` / `wingman:capture` / `wingman:hide-panel`
  - `wingman:copy` / `wingman:paste`
  - `wingman:test-model` / `wingman:hub-models`(拉模型中心模型列表)/ `wingman:import-zen-models`
  - `wingman:get-history` / `wingman:clear-history`
  - 事件 `wingman:state` → 面板

### 6. 配置与存储 (`src/main/config.ts`)

`%APPDATA%\ChatStrategist\config.json`、`history.json`(最近 50 条)。

### 7. 自动粘贴 (`scripts/win-paste.ps1`)

`ShowWindow(SW_RESTORE)` → `AttachThreadInput` + `SetForegroundWindow` → `WScript.Shell.SendKeys('^v')`。
面板点击时先写剪贴板、隐藏面板,再激活原窗口发送 Ctrl+V。

## 为什么这样设计(为手机端留的口子)

- `src/shared/` 里是纯逻辑(OCR 文本清洗、对话还原、提示词构造、返回解析),不依赖 Electron,
  手机端(或 Web 端)可以直接复用同一套逻辑与提示词
- 识别/模型调用/界面三层解耦:手机端只需替换"截图 OCR"这一层(Android 无障碍/通知监听,或手动粘贴文本)
- 配置结构(`WingmanConfig`)是平台无关的 JSON
