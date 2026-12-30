<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import type { HistoryItem, HubModel, WingmanConfig, ZenModelOption } from '@shared/types'

const cfg = reactive<WingmanConfig>({
  model: { baseURL: '', apiKey: '', model: '' },
  persona: { myIdentity: '', otherIdentity: '', relation: '', style: '', taboo: '' },
  hotkey: 'Alt+Q',
  replyCount: 3,
  autoPaste: true,
  crop: { top: 0, bottom: 0, left: 0, right: 0 },
  maxContextMessages: 24,
  useQuotes: true,
  vision: true,
  autoStart: false
})

const loaded = ref(false)
const saving = ref(false)
const toast = ref('')
const toastType = ref<'ok' | 'err'>('ok')
const testing = ref(false)
const testResult = ref<{ ok: boolean; text: string } | null>(null)
const zenModels = ref<ZenModelOption[]>([])
const history = ref<HistoryItem[]>([])
const showKey = ref(false)

// AI 模型中心(ai.flowdash.cn)
const hub = reactive({ baseURL: 'https://ai.flowdash.cn/v1', apiKey: '' })
const hubModels = ref<HubModel[]>([])
const hubLoading = ref(false)
const hubMsg = ref('')

async function loadHubModels(): Promise<void> {
  hubLoading.value = true
  hubMsg.value = ''
  try {
    const r = await window.wingman.hubModels(hub.baseURL, hub.apiKey)
    if (r.ok && r.models) {
      hubModels.value = r.models
      hubMsg.value = `共 ${r.models.length} 个模型,点一下即可接入`
    } else {
      hubModels.value = []
      hubMsg.value = r.error || '拉取失败'
    }
  } finally {
    hubLoading.value = false
  }
}

function applyHubModel(m: HubModel): void {
  cfg.model.baseURL = hub.baseURL
  cfg.model.apiKey = hub.apiKey
  cfg.model.model = m.id
  testResult.value = null
  flash(`已接入模型中心: ${m.display_name}`)
}

function flash(msg: string, type: 'ok' | 'err' = 'ok'): void {
  toast.value = msg
  toastType.value = type
  setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 2600)
}

async function loadZenModels(): Promise<void> {
  zenModels.value = await window.wingman.importZenModels()
}

function applyZenModel(m: ZenModelOption): void {
  cfg.model.baseURL = m.baseURL
  cfg.model.apiKey = m.apiKey
  cfg.model.model = m.model
  testResult.value = null
  flash(`已填入模型: ${m.name}`)
}

onMounted(async () => {
  const c = await window.wingman.getConfig()
  Object.assign(cfg, c)
  cfg.model = { ...c.model }
  cfg.persona = { ...c.persona }
  cfg.crop = { ...c.crop }
  history.value = await window.wingman.getHistory()
  // 若当前配置本身就是模型中心(ak_ 开头),回填到模型中心那一栏并自动拉取模型列表
  if (c.model.baseURL) hub.baseURL = c.model.baseURL.replace(/\/chat\/completions$/, '')
  if (c.model.apiKey && c.model.apiKey.startsWith('ak_')) {
    hub.apiKey = c.model.apiKey
    void loadHubModels()
  }
  loaded.value = true
  void loadZenModels()
})

async function save(): Promise<void> {
  saving.value = true
  try {
    const r = await window.wingman.setConfig(JSON.parse(JSON.stringify(cfg)))
    Object.assign(cfg, r.config)
    if (r.ok) flash('已保存')
    else flash(r.hotkeyError || '保存失败', 'err')
  } catch (e: any) {
    flash(e?.message || '保存失败', 'err')
  } finally {
    saving.value = false
  }
}

async function testModel(): Promise<void> {
  testing.value = true
  testResult.value = null
  try {
    const r = await window.wingman.testModel({ ...cfg.model })
    testResult.value = r.ok
      ? { ok: true, text: `连接成功 · ${r.ms}ms · 回复: ${r.reply || ''}` }
      : { ok: false, text: r.error || '连接失败' }
  } finally {
    testing.value = false
  }
}

function openShotDir(): void {
  void window.wingman.openShotDir()
}

/** 历史记录里的句子:点一下复制到剪贴板 */
async function copyHistoryText(text: string): Promise<void> {
  if (!text) return
  await window.wingman.copy(text)
  flash('已复制到剪贴板')
}

async function clearHistory(): Promise<void> {
  await window.wingman.clearHistory()
  history.value = []
  flash('历史已清空')
}

function fmtTime(t: number): string {
  const d = new Date(t)
  const p = (n: number): string => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`
}
</script>

<template>
  <div v-if="loaded" class="settings">
    <header class="head">
      <div>
        <h1>聊天军师 · 设置</h1>
        <p class="sub">按 <b>{{ cfg.hotkey }}</b> 识别当前聊天窗口,AI 帮你推荐回复</p>
      </div>
      <button class="primary-btn" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存设置' }}</button>
    </header>

    <div v-if="toast" class="toast" :class="toastType">{{ toast }}</div>

    <section class="card">
      <h2>AI 模型</h2>
      <p class="hint">推荐直接接入你的 AI 模型中心(ai.flowdash.cn):填中心地址 + 中心密钥,拉取模型列表点一下即可,不用再单独配各家的供应商 Key</p>

      <div class="hub-box">
        <div class="hub-title">AI 模型中心</div>
        <div class="grid-2">
          <div class="field">
            <label>模型中心地址</label>
            <input v-model.trim="hub.baseURL" placeholder="https://ai.flowdash.cn/v1" spellcheck="false" />
          </div>
          <div class="field">
            <label>中心密钥 (ak_...)</label>
            <input v-model.trim="hub.apiKey" type="password" placeholder="ak_..." spellcheck="false" autocomplete="off" />
          </div>
        </div>
        <div class="row">
          <button class="ghost-btn" :disabled="hubLoading" @click="loadHubModels">
            {{ hubLoading ? '拉取中…' : '拉取模型列表' }}
          </button>
          <span v-if="hubMsg" class="hub-msg">{{ hubMsg }}</span>
        </div>
        <div v-if="hubModels.length" class="hub-models">
          <button
            v-for="m in hubModels"
            :key="m.id"
            class="chip-btn hub-chip"
            :class="{ active: cfg.model.model === m.id && cfg.model.baseURL === hub.baseURL }"
            :title="m.id + (m.endpoint ? '\n' + m.endpoint : '')"
            @click="applyHubModel(m)"
          >
            <span class="hub-dot" :class="m.last_ok === false ? 'bad' : m.last_ok === true ? 'good' : ''"></span>
            <span v-if="m.provider" class="hub-provider">{{ m.provider }}</span>
            {{ m.display_name }}
            <span v-if="m.last_latency_ms" class="hub-lat">{{ m.last_latency_ms }}ms</span>
          </button>
        </div>
      </div>

      <div class="manual-title">手动配置(当前生效的模型)</div>
      <div class="field">
        <label>接口地址 Base URL</label>
        <input v-model.trim="cfg.model.baseURL" placeholder="https://api.deepseek.com/v1" spellcheck="false" />
      </div>
      <div class="field">
        <label>API Key</label>
        <div class="row">
          <input
            v-model.trim="cfg.model.apiKey"
            :type="showKey ? 'text' : 'password'"
            placeholder="sk-..."
            spellcheck="false"
            autocomplete="off"
          />
          <button class="ghost-btn" @click="showKey = !showKey">{{ showKey ? '隐藏' : '显示' }}</button>
        </div>
      </div>
      <div class="field">
        <label>模型名</label>
        <input v-model.trim="cfg.model.model" placeholder="deepseek-chat" spellcheck="false" />
      </div>
      <div class="row">
        <button class="ghost-btn" :disabled="testing" @click="testModel">{{ testing ? '测试中…' : '测试连接' }}</button>
        <span v-if="testResult" class="test-result" :class="testResult.ok ? 'ok' : 'err'">{{ testResult.text }}</span>
      </div>
      <div v-if="zenModels.length" class="zen-import">
        <span class="zen-label">从本机 zen-gitsync 配置导入:</span>
        <div class="zen-list">
          <button v-for="m in zenModels" :key="m.name + m.model" class="chip-btn" @click="applyZenModel(m)">
            {{ m.name }}<span v-if="m.isDefault"> ★</span>
          </button>
        </div>
      </div>
    </section>

    <section class="card">
      <h2>聊天人设</h2>
      <p class="hint">这些是你自己填的<b>固定设定</b>(不是 AI 自动判断的),填得越具体回复越贴合;全部留空时,AI 会根据聊天内容自行推断对方身份与关系。</p>
      <div class="grid-2">
        <div class="field">
          <label>我是谁</label>
          <input v-model="cfg.persona.myIdentity" placeholder="如:28岁程序员,性格偏内向,说话简洁" />
        </div>
        <div class="field">
          <label>对方是谁</label>
          <input v-model="cfg.persona.otherIdentity" placeholder="如:相亲认识的女生,做设计的" />
        </div>
      </div>
      <div class="field">
        <label>关系 / 场景</label>
        <input v-model="cfg.persona.relation" placeholder="如:刚加好友第三天,想约她周末看电影" />
      </div>
      <div class="field">
        <label>风格偏好</label>
        <input v-model="cfg.persona.style" placeholder="如:幽默一点、别太油腻、短句为主" />
      </div>
      <div class="field">
        <label>禁忌</label>
        <input v-model="cfg.persona.taboo" placeholder="如:不要说教、不要用颜文字" />
      </div>
    </section>

    <section class="card">
      <h2>识别与通用</h2>
      <div class="grid-2">
        <div class="field">
          <label>全局快捷键</label>
          <input v-model.trim="cfg.hotkey" placeholder="Alt+Q" spellcheck="false" />
        </div>
        <div class="field">
          <label>回复建议数量</label>
          <input v-model.number="cfg.replyCount" type="number" min="1" max="6" />
        </div>
        <div class="field">
          <label>上下文最多取几条消息</label>
          <input v-model.number="cfg.maxContextMessages" type="number" min="4" max="100" />
        </div>
        <div class="field">
          <label>点击回复后自动粘贴到聊天窗口</label>
          <label class="switch">
            <input v-model="cfg.autoPaste" type="checkbox" />
            <span>{{ cfg.autoPaste ? '已开启' : '已关闭' }}</span>
          </label>
        </div>
        <div class="field">
          <label>回复时优先参考「北疯小同学」语录(自动匹配最合适的几条)</label>
          <label class="switch">
            <input v-model="cfg.useQuotes" type="checkbox" />
            <span>{{ cfg.useQuotes ? '已开启' : '已关闭' }}</span>
          </label>
        </div>
        <div class="field">
          <label>截图直传大模型(模型看图判断谁是谁,推荐;不支持图片的模型会自动退回本地 OCR 文字)</label>
          <label class="switch">
            <input v-model="cfg.vision" type="checkbox" />
            <span>{{ cfg.vision ? '已开启' : '已关闭' }}</span>
          </label>
        </div>
        <div class="field">
          <label>开机自动启动(登录 Windows 后自动在托盘运行)</label>
          <label class="switch">
            <input v-model="cfg.autoStart" type="checkbox" />
            <span>{{ cfg.autoStart ? '已开启' : '已关闭' }}</span>
          </label>
        </div>
      </div>
      <div class="row" style="margin-bottom: 10px">
        <button class="ghost-btn" @click="openShotDir">打开截图文件夹</button>
        <span class="hint" style="margin: 0">每次识别的截图存在临时目录 %TEMP%\chat-wingman,面板里也能点「查看截图」</span>
      </div>
      <details class="crop-details">
        <summary>识别区域裁剪(窗口标题栏 / 输入框等杂讯可裁掉)</summary>
        <div class="crop-grid">
          <div class="field">
            <label>上</label>
            <input v-model.number="cfg.crop.top" type="number" step="0.01" min="0" max="0.5" />
          </div>
          <div class="field">
            <label>下</label>
            <input v-model.number="cfg.crop.bottom" type="number" step="0.01" min="0" max="0.5" />
          </div>
          <div class="field">
            <label>左</label>
            <input v-model.number="cfg.crop.left" type="number" step="0.01" min="0" max="0.5" />
          </div>
          <div class="field">
            <label>右</label>
            <input v-model.number="cfg.crop.right" type="number" step="0.01" min="0" max="0.5" />
          </div>
        </div>
        <p class="hint">按窗口宽/高的比例裁剪,0 表示不裁。如微信可把 左 设为 0.28 去掉会话列表。</p>
      </details>
    </section>

    <section class="card">
      <div class="card-head">
        <h2>历史记录</h2>
        <button v-if="history.length" class="ghost-btn small" @click="clearHistory">清空</button>
      </div>
      <div v-if="!history.length" class="empty">还没有记录</div>
      <div v-for="(h, i) in history" :key="i" class="hist-item">
        <div class="hist-head">
          <span class="hist-app">{{ h.app || '聊天' }}</span>
          <span class="hist-time">{{ fmtTime(h.time) }}</span>
        </div>
        <div
          v-if="h.analysis"
          class="hist-analysis hist-copy"
          title="点击复制"
          @click="copyHistoryText(h.analysis)"
        >{{ h.analysis }}</div>
        <div
          v-for="(r, j) in h.replies"
          :key="j"
          class="hist-reply hist-copy"
          title="点击复制"
          @click="copyHistoryText(r.text)"
        >
          <span class="hist-style">{{ r.style }}</span>{{ r.text }}
        </div>
      </div>
    </section>

    <div class="foot-space"></div>
  </div>
  <div v-else class="loading">加载中…</div>
</template>

<style scoped>
.settings {
  min-height: 100vh;
  padding: 22px 26px 0;
  background: var(--bg);
  overflow-y: auto;
}

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
  margin-bottom: 16px;
}
.head h1 {
  margin: 0 0 6px;
  font-size: 20px;
  font-weight: 700;
}
.sub {
  margin: 0;
  font-size: 12.5px;
  color: var(--text-dim);
}

.primary-btn {
  border: none;
  border-radius: 8px;
  padding: 9px 20px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 13.5px;
  font-weight: 700;
  white-space: nowrap;
}
.primary-btn:hover {
  filter: brightness(1.08);
}
.primary-btn:disabled {
  opacity: 0.6;
}

.toast {
  position: sticky;
  top: 0;
  z-index: 5;
  margin-bottom: 12px;
  padding: 9px 14px;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
}
.toast.ok {
  background: rgba(61, 220, 151, 0.15);
  color: var(--accent);
}
.toast.err {
  background: rgba(239, 107, 107, 0.15);
  color: var(--danger);
}

.card {
  background: var(--surface);
  border-radius: 12px;
  padding: 16px 18px;
  margin-bottom: 14px;
}
.card h2 {
  margin: 0 0 4px;
  font-size: 15px;
  font-weight: 700;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.hint {
  margin: 0 0 12px;
  font-size: 12px;
  color: var(--text-faint);
  line-height: 1.5;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 5px;
  margin-bottom: 12px;
}
.field label {
  font-size: 12.5px;
  color: var(--text-dim);
}
.field input[type='text'],
.field input[type='password'],
.field input[type='number'],
.field input:not([type]) {
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: 7px;
  background: var(--surface-2);
  color: var(--text);
  font-size: 13.5px;
  outline: none;
}
.field input:focus {
  background: var(--surface-3);
}
.field input::placeholder {
  color: var(--text-faint);
}

.row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.row input {
  flex: 1;
}
.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 14px;
}

.ghost-btn {
  border: none;
  border-radius: 7px;
  padding: 8px 14px;
  background: var(--surface-3);
  color: var(--text-dim);
  font-size: 13px;
  white-space: nowrap;
}
.ghost-btn:hover {
  background: #323947;
  color: var(--text);
}
.ghost-btn:disabled {
  opacity: 0.5;
}
.ghost-btn.small {
  padding: 5px 10px;
  font-size: 12px;
}

.test-result {
  font-size: 12.5px;
  line-height: 1.4;
  word-break: break-word;
}
.test-result.ok {
  color: var(--accent);
}
.test-result.err {
  color: var(--danger);
}

.zen-import {
  margin-top: 6px;
  padding-top: 12px;
  border-top: 1px dashed var(--surface-3);
}

.hub-box {
  background: var(--surface-2);
  border-radius: 10px;
  padding: 14px 14px 12px;
  margin-bottom: 16px;
}
.hub-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--accent);
  margin-bottom: 10px;
}
.hub-box .field input {
  background: var(--surface-3);
}
.hub-msg {
  font-size: 12px;
  color: var(--text-dim);
  line-height: 1.4;
}
.hub-models {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 10px;
}
.hub-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 10px;
  font-size: 12.5px;
}
.hub-chip.active {
  background: var(--accent-soft);
  color: var(--accent);
  font-weight: 700;
}
.hub-dot {
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--text-faint);
}
.hub-dot.good {
  background: var(--accent);
}
.hub-dot.bad {
  background: var(--danger);
}
.hub-lat {
  font-size: 11px;
  color: var(--text-faint);
}
.hub-provider {
  font-size: 11px;
  font-weight: 600;
  color: var(--text-dim);
  background: var(--surface-3);
  padding: 1px 6px;
  border-radius: 4px;
}
.manual-title {
  font-size: 12px;
  color: var(--text-faint);
  margin: 0 0 8px;
}
.zen-label {
  font-size: 12px;
  color: var(--text-faint);
}
.zen-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
}
.chip-btn {
  border: none;
  border-radius: 6px;
  padding: 5px 10px;
  background: var(--surface-2);
  color: var(--text-dim);
  font-size: 12px;
}
.chip-btn:hover {
  background: var(--accent-soft);
  color: var(--accent);
}

.switch {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  color: var(--text);
  padding: 8px 0;
  cursor: pointer;
}
.switch input {
  width: 16px;
  height: 16px;
  accent-color: var(--accent);
}

.crop-details {
  margin-top: 4px;
}
.crop-details summary {
  cursor: pointer;
  font-size: 12.5px;
  color: var(--text-dim);
  padding: 6px 0;
}
.crop-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-top: 8px;
}

.empty {
  font-size: 13px;
  color: var(--text-faint);
  padding: 8px 0;
}
.hist-item {
  padding: 10px 0;
  border-top: 1px solid var(--surface-2);
}
.hist-item:first-of-type {
  border-top: none;
}
.hist-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--text-faint);
  margin-bottom: 5px;
}
.hist-app {
  color: var(--accent);
  font-weight: 600;
}
.hist-analysis {
  font-size: 12.5px;
  color: var(--warn);
  margin-bottom: 5px;
  line-height: 1.5;
}
.hist-reply {
  font-size: 13px;
  line-height: 1.6;
  color: var(--text-dim);
}
.hist-style {
  display: inline-block;
  font-size: 11px;
  color: var(--accent);
  margin-right: 6px;
}
.hist-copy {
  cursor: pointer;
  border-radius: 6px;
  padding: 4px 6px;
  margin-left: -6px;
  margin-right: -6px;
  transition: background 0.15s, color 0.15s;
}
.hist-copy:hover {
  background: var(--surface-2);
  color: var(--text);
}

.foot-space {
  height: 24px;
}
.loading {
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--bg);
  color: var(--text-dim);
}
</style>
