# ChatStrategist · 聊天军师

> 截屏 OCR 识别**任意**聊天窗口,AI 根据上下文推荐高情商回复 —— 让你看起来特别会聊天。

桌面端(Electron + Vue 3)先行,手机端见 [ROADMAP](docs/ROADMAP.md)。

![推荐面板](docs/images/panel.png)

![查看识别截图](docs/images/panel-shot.png)

## 它做什么

1. 你在**任何**聊天软件里聊天(微信、QQ、钉钉、飞书、Telegram、Discord、网页聊天……)
2. 按一下全局快捷键(默认 `Alt+Q`)
3. 它截取当前前台窗口 → Windows 自带 OCR 识别文字 → 按气泡左右位置还原成「对方 / 我」的对话
4. 把对话 + 你的人设交给 AI 模型,给出**局势分析** + 3 条不同风格的回复建议
5. 点「复制」或「粘贴发送」—— 后者会激活聊天窗口并自动 Ctrl+V

因为走的是**截屏 + OCR**,不依赖任何聊天软件的接口/协议,所以对任意聊天程序都通用。

## 特性

- 🖥️ 悬浮推荐面板:无边框置顶,不抢焦点,按 `Esc` 隐藏
- 🖼️ **查看识别截图**:面板里点「查看截图」就能看到 OCR 用的那张截图,点图用系统看图打开原图;设置页可「打开截图文件夹」
- ⬆️ **加载更多上下文**:上下文不够长时点「加载更多上下文」,它会自动向上滚动聊天窗口多截几张、OCR 后按重叠合并(容忍 OCR 错字/漏行),再让军师基于更长上下文给回复,最后滚回原位
- 📋 **手动粘贴聊天记录**:托盘右键「手动粘贴聊天记录…」或面板里的「粘贴聊天记录 / 粘贴文本」,把从微信/QQ 复制的原文(或按「对方: xxx / 我: xxx」一行一条)粘进来直接出建议,不走截图
- 🎙️ **北疯小同学语录**:从 B 站直播录屏转写整理出的语录库(`src/shared/quotes.json`,情话/回怼/哲理/幽默/接话五类),回复时先按聊天内容匹配最合适的几条,让模型优先参考(可直接引用或化用)。详见 [docs/QUOTES.md](docs/QUOTES.md)
- 🔍 Windows 原生 OCR(`Windows.Media.Ocr`,离线、免安装、中文可用)
- 🏢 **AI 模型中心**:设置页填「模型中心地址 + 中心密钥」→ 拉取模型列表 → 点一下接入(`ai.flowdash.cn` 的 `/v1/models`),不用再单独配各家供应商 Key
- 🧠 任意 OpenAI 兼容接口(DeepSeek / OpenAI / 通义 / Ollama / …),可在设置里一键测试连接
- 🎭 人设配置:我是谁 / 对方是谁 / 关系场景 / 风格偏好 / 禁忌
- 📋 一键复制 / 自动粘贴到聊天窗口
- 🎛️ 识别区域裁剪(去掉会话列表、输入框等噪声)
- 🕘 历史记录(最近 50 条)
- 🗂️ 托盘常驻、全局快捷键、单实例

![设置页](docs/images/settings.png)

## 快速开始

> 需要 Windows 10/11 + Node.js 20.19+。系统需安装中文 OCR 语言包(中文系统默认自带)。

```bash
git clone git@github.com:xz333221/chat-wingman.git
cd chat-wingman
npm install
npm run dev        # 开发模式(热重载)
```

> 若 `npm install` 时 Electron 二进制下载失败,可设置镜像:
> `set ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` 后重试。

首次启动会弹出设置页:

- **推荐**:在「AI 模型中心」块填中心地址(`https://ai.flowdash.cn/v1`)和中心密钥(`ak_...`),点「拉取模型列表」,点一下想要的模型即接入
- 也可以手动填 **接口地址 / API Key / 模型名** 并点「测试连接」
- 如果你本机装了 [zen-gitsync](https://github.com/xz333221/zen-gitsync),设置页底部会列出它的模型配置,点一下自动填入

### 使用

1. 打开任意聊天窗口,把要回复的那段对话停留在屏幕上
2. 按 `Alt+Q`(可在设置里改)
3. 面板弹出后:点回复卡片上的「复制」或「粘贴发送」;按 `Esc` 隐藏面板
4. 上下文不够长:点面板底部的「↑ 加载更多上下文」,自动向上翻 2 屏聊天记录合并进来再重新生成
5. 不想用截图:托盘右键 →「手动粘贴聊天记录…」(或面板底部「粘贴文本」),把聊天记录粘进来即可
6. 想换一批:再按一次快捷键即可

### 打包

```bash
npm run dist       # 生成 NSIS 安装包到 release/
npm run pack       # 只生成免安装目录
```

## 工作原理

```mermaid
flowchart LR
    A[全局快捷键 Alt+Q] --> B[截取前台窗口]
    B --> C[Windows.Media.Ocr<br/>OCR 识别 + 坐标]
    C --> D[chatParser<br/>清洗空格 / 按左右位置分说话人 / 合并气泡]
    D --> E[prompt<br/>人设 + 对话 + JSON 要求]
    E --> F[OpenAI 兼容接口]
    F --> G[parseSuggestResult<br/>解析局势分析 + 回复建议]
    G --> H[悬浮面板展示]
    H --> I[复制 / 自动粘贴]
```

## 项目结构

```
chat-wingman/
├─ scripts/
│  ├─ win-capture-ocr.ps1   # 前台窗口截图 + Windows OCR → JSON
│  ├─ win-paste.ps1         # 激活窗口并模拟 Ctrl+V
│  └─ gen-icon.ps1          # 生成应用图标
├─ src/
│  ├─ shared/               # 主进程/渲染层共用(后续手机端也可复用)
│  │  ├─ chatParser.ts      # OCR 行 → 对话消息
│  │  ├─ prompt.ts          # 提示词构造 + 模型返回解析
│  │  ├─ modelEndpoint.ts   # baseURL 归一化
│  │  ├─ defaults.ts        # 默认配置 + 进程名→软件名映射
│  │  └─ types.ts
│  ├─ main/                 # Electron 主进程
│  │  ├─ index.ts           # 生命周期 / 托盘 / 快捷键 / IPC
│  │  ├─ capture.ts         # 调用 PowerShell 脚本
│  │  ├─ llm.ts             # 模型调用 + 连接测试
│  │  └─ config.ts          # 配置与历史持久化
│  ├─ preload/index.ts      # contextBridge API
│  └─ renderer/             # Vue 3 界面(悬浮面板 + 设置页)
├─ tests/                   # vitest 单元测试 + 假聊天窗口 fixture
└─ docs/                    # 架构与路线图
```

## 开发命令

```bash
npm run typecheck   # 主进程 + 渲染层类型检查
npm test            # 单元测试
npm run build       # electron-vite 构建
npm run dev         # 启动开发模式
```

## 隐私说明

- 截图只保存在本机临时目录(`%TEMP%\chat-wingman`),不会上传
- 只有 OCR 出来的**文字**会发送给你配置的模型接口
- 配置(含 API Key)只保存在本机 `%APPDATA%\ChatStrategist\config.json`

## License

MIT
