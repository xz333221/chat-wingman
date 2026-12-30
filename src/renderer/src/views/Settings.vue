<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import type { HistoryItem, HubModel, WingmanConfig, ZenModelOption } from '@shared/types'

const cfg = reactive<WingmanConfig>({
  model: { baseURL: '', apiKey: '', model: '' },
  persona: { myIdentity: '', otherIdentity: '', relation: '', style: '', taboo: '' },
  hotkey: 'Alt+Q',
  replyCount: 5,
  autoPaste: true,
  crop: { top: 0, bottom: 0, left: 0, right: 0 },
  maxContextMessages: 24,
  useQuotes: true,
  vision: true,
  autoStart: false
})

type TabKey = 'model' | 'persona' | 'general' | 'history'
const tab = ref<TabKey>('model')
const navs: { key: TabKey; label: string }[] = [
  { key: 'model', label: '模型' },
  { key: 'persona', label: '聊天人设' },
  { key: 'general', label: '通用与识别' },
  { key: 'history', label: '历史记录' }
]

const tabMeta = computed(() => {
  switch (tab.value) {
    case 'model':
      return { title: '模型', sub: '接入你的 AI 模型中心,或手动配置任意 OpenAI 兼容接口' }
    case 'persona':
      return { title: '聊天人设', sub: '设定你是谁、对方是谁;全部留空则由 AI 根据聊天内容自行判断' }
    case 'general':
      return { title: '通用与识别', sub: '快捷键、回复数量、识别区域与自启动等偏好' }
    default:
      return { title: '历史记录', sub: '最近生成的回复,点句子即可复制' }
  }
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
const showCrop = ref(false)

// AI 模型中心(ai.flowdash.cn)
const hub = reactive({ baseURL: 'https://ai.flowdash.cn/v1', apiKey: '' })
const hubModels = ref<HubModel[]>([])
const hubLoading = ref(false)
const hubMsg = ref('')

let toastTimer: ReturnType<typeof setTimeout> | undefined
function flash(msg: string, type: 'ok' | 'err' = 'ok'): void {
  toast.value = msg
  toastType.value = type
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => {
    if (toast.value === msg) toast.value = ''
  }, 2400)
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

onMounted(async () => {
  const c = await window.wingman.getConfig()
  Object.assign(cfg, c)
  cfg.model = { ...c.model }
  cfg.persona = { ...c.persona }
  cfg.crop = { ...c.crop }
  history.value = await window.wingman.getHistory()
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
    if (r.ok) flash('设置已保存')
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
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
}
</script>

<template>
  <div v-if="loaded" class="app">
    <aside class="rail">
      <div class="rail-brand">
        <span class="seal">军</span>
        <div>
          <div class="rail-name">聊天军师</div>
          <div class="rail-sub">ChatStrategist</div>
        </div>
      </div>

      <nav class="nav">
        <button
          v-for="n in navs"
          :key="n.key"
          class="nav-item"
          :class="{ active: tab === n.key }"
          @click="tab = n.key"
        >
          <span class="nav-dot"></span>
          <span class="nav-label">{{ n.label }}</span>
          <span v-if="n.key === 'history' && history.length" class="nav-count">{{ history.length }}</span>
        </button>
      </nav>

      <div class="rail-foot">按 <kbd class="mini-kbd">{{ cfg.hotkey || 'Alt+Q' }}</kbd> 识别当前聊天</div>
    </aside>

    <div class="main">
      <header class="m-head">
        <h1>{{ tabMeta.title }}</h1>
        <p>{{ tabMeta.sub }}</p>
      </header>

      <div class="m-scroll">
        <Transition name="fade-slide" mode="out-in">
          <!-- 模型 -->
          <div v-if="tab === 'model'" key="model" class="pane">
            <section class="card">
              <div class="card-head">
                <h2>AI 模型中心</h2>
                <button class="btn btn-paper btn-sm" :disabled="hubLoading" @click="loadHubModels">
                  {{ hubLoading ? '拉取中…' : '拉取模型列表' }}
                </button>
              </div>
              <p class="card-sub">填中心地址和中心密钥,拉取模型后点一下即可接入,不用单独配各家供应商 Key</p>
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
              <p v-if="hubMsg" class="hint-line">{{ hubMsg }}</p>
              <div v-if="hubModels.length" class="chip-grid">
                <button
                  v-for="m in hubModels"
                  :key="m.id"
                  class="chip chip-model"
                  :class="{ active: cfg.model.model === m.id && cfg.model.baseURL === hub.baseURL }"
                  :title="m.id + (m.endpoint ? '\n' + m.endpoint : '')"
                  @click="applyHubModel(m)"
                >
                  <span class="chip-top">
                    <span class="dot" :class="m.last_ok === false ? 'bad' : m.last_ok === true ? 'good' : ''"></span>
                    <span class="chip-prov">{{ m.provider || '未知供应商' }}</span>
                    <span v-if="m.last_latency_ms" class="chip-lat">{{ m.last_latency_ms }}ms</span>
                  </span>
                  <span class="chip-name">{{ m.display_name }}</span>
                </button>
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <h2>当前生效的模型</h2>
                <button class="btn btn-paper btn-sm" :disabled="testing" @click="testModel">{{ testing ? '测试中…' : '测试连接' }}</button>
              </div>
              <div class="field">
                <label>接口地址 Base URL</label>
                <input v-model.trim="cfg.model.baseURL" placeholder="https://ai.flowdash.cn/v1" spellcheck="false" />
              </div>
              <div class="field">
                <label>API Key</label>
                <div class="input-row">
                  <input
                    v-model.trim="cfg.model.apiKey"
                    :type="showKey ? 'text' : 'password'"
                    placeholder="sk-... 或 ak_..."
                    spellcheck="false"
                    autocomplete="off"
                  />
                  <button class="btn btn-paper btn-sm" @click="showKey = !showKey">{{ showKey ? '隐藏' : '显示' }}</button>
                </div>
              </div>
              <div class="field">
                <label>模型名</label>
                <input v-model.trim="cfg.model.model" placeholder="deepseek-v4-1-flash-261214" spellcheck="false" />
              </div>
              <p v-if="testResult" class="test-line" :class="testResult.ok ? 'ok' : 'err'">{{ testResult.text }}</p>

              <div v-if="zenModels.length" class="zen-block">
                <div class="zen-title">本机 zen-gitsync 里的模型(点击填入):</div>
                <div class="chips">
                  <button v-for="m in zenModels" :key="m.name + m.model" class="chip" @click="applyZenModel(m)">
                    <span class="chip-name">{{ m.name }}</span>
                  </button>
                </div>
              </div>
            </section>
          </div>

          <!-- 人设 -->
          <div v-else-if="tab === 'persona'" key="persona" class="pane">
            <section class="card">
              <h2>你是谁,对方是谁</h2>
              <p class="card-sub">这些是固定设定,优先遵守;填得越具体,回复越像你说的话。留空的项由 AI 自行推断。</p>
              <div class="grid-2">
                <div class="field">
                  <label>我是谁</label>
                  <input v-model="cfg.persona.myIdentity" placeholder="如:28岁程序员,说话简洁" />
                </div>
                <div class="field">
                  <label>对方是谁</label>
                  <input v-model="cfg.persona.otherIdentity" placeholder="如:刚认识的朋友 / 同事" />
                </div>
              </div>
              <div class="field">
                <label>关系 / 场景</label>
                <input v-model="cfg.persona.relation" placeholder="如:刚认识第二天,想约周末吃饭" />
              </div>
              <div class="field">
                <label>风格偏好</label>
                <input v-model="cfg.persona.style" placeholder="如:幽默一点、别太油腻、短句为主" />
              </div>
              <div class="field">
                <label>禁忌</label>
                <input v-model="cfg.persona.taboo" placeholder="如:不要说教、不要长篇大论" />
              </div>
            </section>

            <section class="card">
              <h2>北疯小同学语录</h2>
              <p class="card-sub">回复时先按聊天内容匹配最合适的几条语录,交给模型优先参考(可原句引用或化用)</p>
              <label class="switch-row">
                <span class="switch-text">优先参考北疯小同学语录</span>
                <input v-model="cfg.useQuotes" type="checkbox" class="s-in" />
                <span class="s-track"><span class="s-knob"></span></span>
              </label>
            </section>
          </div>

          <!-- 通用 -->
          <div v-else-if="tab === 'general'" key="general" class="pane">
            <section class="card">
              <h2>快捷键与回复</h2>
              <div class="grid-2">
                <div class="field">
                  <label>全局快捷键</label>
                  <input v-model.trim="cfg.hotkey" placeholder="Alt+Q" spellcheck="false" />
                </div>
                <div class="field">
                  <label>回复建议数量(1-6)</label>
                  <input v-model.number="cfg.replyCount" type="number" min="1" max="6" />
                </div>
              </div>
              <div class="field half">
                <label>上下文最多取几条消息</label>
                <input v-model.number="cfg.maxContextMessages" type="number" min="4" max="100" />
              </div>

              <div class="switches">
                <label class="switch-row">
                  <span class="switch-text">
                    点击回复后自动粘贴到聊天窗口
                    <small>关闭则只复制到剪贴板</small>
                  </span>
                  <input v-model="cfg.autoPaste" type="checkbox" class="s-in" />
                  <span class="s-track"><span class="s-knob"></span></span>
                </label>
                <label class="switch-row">
                  <span class="switch-text">
                    截图直传大模型
                    <small>模型自己看截图判断谁是谁;不支持图片的模型会自动退回本地 OCR 文字</small>
                  </span>
                  <input v-model="cfg.vision" type="checkbox" class="s-in" />
                  <span class="s-track"><span class="s-knob"></span></span>
                </label>
                <label class="switch-row">
                  <span class="switch-text">
                    开机自动启动
                    <small>登录 Windows 后自动在托盘运行</small>
                  </span>
                  <input v-model="cfg.autoStart" type="checkbox" class="s-in" />
                  <span class="s-track"><span class="s-knob"></span></span>
                </label>
              </div>
            </section>

            <section class="card">
              <div class="card-head">
                <h2>识别区域裁剪</h2>
                <button class="btn btn-paper btn-sm" @click="openShotDir">打开截图文件夹</button>
              </div>
              <p class="card-sub">把标题栏、会话列表、输入框等噪声裁掉,按窗口宽高的比例设置,0 表示不裁</p>
              <button class="collapse-toggle" @click="showCrop = !showCrop">
                <span>{{ showCrop ? '收起裁剪参数' : '展开裁剪参数' }}</span>
                <span class="chev" :class="{ open: showCrop }">▾</span>
              </button>
              <div class="collapse" :class="{ open: showCrop }">
                <div class="collapse-inner">
                  <div class="grid-4">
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
                </div>
              </div>
            </section>
          </div>

          <!-- 历史 -->
          <div v-else key="history" class="pane">
            <section class="card">
              <div class="card-head">
                <h2>最近生成</h2>
                <button v-if="history.length" class="btn btn-paper btn-sm" @click="clearHistory">清空</button>
              </div>
              <div v-if="!history.length" class="empty">还没有历史记录,先按快捷键识别一次吧</div>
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
                  <span class="hist-style">{{ r.style }}</span>
                  <span class="hist-text">{{ r.text }}</span>
                </div>
              </div>
            </section>
          </div>
        </Transition>
      </div>

      <footer class="m-foot">
        <Transition name="fade-slide">
          <span v-if="toast" class="m-toast" :class="toastType">{{ toast }}</span>
        </Transition>
        <span class="spacer"></span>
        <button class="btn btn-ink save-btn" :disabled="saving" @click="save">{{ saving ? '保存中…' : '保存设置' }}</button>
      </footer>
    </div>
  </div>

  <div v-else class="loading">加载中…</div>
</template>

<style scoped>
.app {
  height: 100vh;
  display: flex;
  background: var(--paper);
  color: var(--ink);
  overflow: hidden;
}

/* 左侧导航栏 */
.rail {
  width: 196px;
  flex: none;
  background: var(--paper-2);
  padding: 24px 12px 16px;
  display: flex;
  flex-direction: column;
}
.rail-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 8px 22px;
}
.seal {
  width: 30px;
  height: 30px;
  border-radius: 6px;
  background: var(--seal);
  color: #fff;
  font-family: 'SimSun', 'Songti SC', serif;
  font-size: 19px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding-top: 1px;
  box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.32);
}
.rail-name {
  font-size: 15px;
  font-weight: 700;
  letter-spacing: 1px;
}
.rail-sub {
  font-family: var(--font-serif);
  font-size: 11px;
  color: var(--ink-3);
  letter-spacing: 0.4px;
  margin-top: 1px;
}

.nav {
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.nav-item {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 10px 12px;
  border-radius: 8px;
  font-size: 13.5px;
  color: var(--ink-2);
  text-align: left;
}
.nav-item:hover {
  background: rgba(255, 255, 255, 0.45);
}
.nav-item.active {
  background: var(--sheet);
  color: var(--ink);
  font-weight: 700;
}
.nav-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: transparent;
  flex: none;
}
.nav-item.active .nav-dot {
  background: var(--seal);
}
.nav-label {
  flex: 1;
}
.nav-count {
  font-size: 11px;
  color: var(--ink-3);
}

.rail-foot {
  margin-top: auto;
  font-size: 11px;
  color: var(--ink-3);
  padding: 0 8px;
  display: flex;
  align-items: center;
  gap: 5px;
}
.mini-kbd {
  font-family: var(--font-mono);
  font-size: 11px;
  background: var(--sheet);
  color: var(--ink-2);
  padding: 1px 6px;
  border-radius: 4px;
}

/* 主区 */
.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.m-head {
  padding: 26px 30px 14px;
}
.m-head h1 {
  margin: 0 0 5px;
  font-size: 22px;
  font-weight: 700;
  letter-spacing: 0.5px;
}
.m-head p {
  margin: 0;
  font-size: 12.5px;
  color: var(--ink-3);
}
.m-scroll {
  flex: 1;
  overflow-y: auto;
  padding: 0 30px 24px;
}
.pane {
  padding-top: 4px;
}

.card {
  background: var(--white);
  border-radius: 12px;
  padding: 18px 20px 10px;
  margin-bottom: 16px;
  box-shadow: 0 1px 2px rgba(26, 27, 24, 0.04), 0 6px 18px rgba(26, 27, 24, 0.04);
}
.card h2 {
  margin: 0;
  font-size: 14.5px;
  font-weight: 700;
}
.card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.card-sub {
  margin: 6px 0 14px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--ink-3);
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  font-size: 13px;
  font-weight: 600;
  padding: 9px 18px;
  white-space: nowrap;
}
.btn-ink {
  background: var(--ink);
  color: var(--paper);
}
.btn-ink:hover:not(:disabled) {
  background: #2c2e28;
}
.btn-paper {
  background: var(--tint);
  color: var(--ink-2);
}
.btn-paper:hover:not(:disabled) {
  background: var(--paper-2);
  color: var(--ink);
}
.btn-sm {
  padding: 6px 12px;
  font-size: 12px;
  border-radius: 6px;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 14px;
}
.field label {
  font-size: 12.5px;
  color: var(--ink-2);
  font-weight: 500;
}
.field input {
  width: 100%;
  padding: 9px 11px;
  border: none;
  border-radius: 8px;
  background: var(--tint);
  color: var(--ink);
  font-size: 13px;
  outline: none;
  transition: background-color 160ms ease, box-shadow 160ms ease;
}
.field input:hover {
  background: #eceae3;
}
.field input:focus {
  background: var(--white);
  box-shadow: 0 0 0 2.5px rgba(196, 67, 43, 0.18);
}
.field input::placeholder {
  color: var(--ink-4);
}
.grid-2 {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0 14px;
}
.grid-4 {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 10px;
  margin-top: 6px;
}
.field.half {
  max-width: calc(50% - 7px);
}
.input-row {
  display: flex;
  gap: 8px;
  align-items: center;
}
.input-row input {
  flex: 1;
}

.hint-line {
  margin: 0 0 10px;
  font-size: 12px;
  color: var(--ink-3);
}
.test-line {
  margin: -4px 0 12px;
  font-size: 12.5px;
  line-height: 1.5;
}
.test-line.ok { color: var(--sage); }
.test-line.err { color: var(--seal); }

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 4px 0 10px;
}
.chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 7px 11px;
  border-radius: 8px;
  background: var(--tint);
  color: var(--ink-2);
  font-size: 12.5px;
  text-align: left;
}
.chip:hover {
  background: #eae7df;
}
.chip.active {
  background: var(--seal-soft);
  color: var(--seal);
  font-weight: 600;
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink-4);
  flex: none;
}
.dot.good { background: var(--sage); }
.dot.bad { background: var(--seal); }
.chip-prov {
  font-size: 11px;
  color: var(--ink-3);
  background: rgba(26, 27, 24, 0.05);
  padding: 1px 5px;
  border-radius: 4px;
}
.chip-lat {
  font-size: 11px;
  color: var(--ink-4);
  margin-left: auto;
  flex: none;
}
.chip-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(226px, 1fr));
  gap: 8px;
  margin: 4px 0 12px;
}
.chip-model {
  flex-direction: column;
  align-items: stretch;
  gap: 5px;
  padding: 9px 11px;
  border-radius: 9px;
}
.chip-top {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
}
.chip-top .chip-prov {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  background: transparent;
  padding: 0;
}
.chip-name {
  font-size: 12.5px;
  color: var(--ink);
  line-height: 1.4;
  word-break: break-all;
}
.chip-model.active {
  background: var(--seal-soft);
  box-shadow: inset 0 0 0 2px rgba(196, 67, 43, 0.35);
}
.chip-model.active .chip-name {
  color: var(--seal);
}

.zen-block {
  margin-top: 4px;
  padding: 12px 0 4px;
  background: var(--tint);
  border-radius: 8px;
  padding-left: 12px;
  padding-right: 12px;
}
.zen-title {
  font-size: 12px;
  color: var(--ink-3);
  margin-bottom: 8px;
}

/* 开关 */
.switches {
  margin-top: 4px;
}
.switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 0;
  cursor: pointer;
  user-select: none;
}
.switch-text {
  font-size: 13px;
  color: var(--ink);
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.switch-text small {
  font-size: 11.5px;
  color: var(--ink-3);
  font-weight: 400;
}
.s-in {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.s-track {
  width: 36px;
  height: 20px;
  border-radius: 99px;
  background: #d9d6cc;
  padding: 2px;
  flex: none;
  transition: background-color 180ms var(--ease-out);
  display: inline-flex;
  align-items: center;
}
.s-knob {
  width: 16px;
  height: 16px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 2px rgba(0, 0, 0, 0.2);
  transition: transform 180ms var(--ease-out);
}
.s-in:checked + .s-track {
  background: var(--seal);
}
.s-in:checked + .s-track .s-knob {
  transform: translateX(16px);
}
.s-in:focus-visible + .s-track {
  box-shadow: 0 0 0 3px rgba(196, 67, 43, 0.2);
}

.collapse-toggle {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 12.5px;
  color: var(--ink-2);
  padding: 6px 0 10px;
}
.chev {
  font-size: 11px;
  color: var(--ink-3);
  transition: transform 200ms var(--ease-out);
}
.chev.open {
  transform: rotate(180deg);
}

/* 历史 */
.empty {
  padding: 16px 0 12px;
  font-size: 13px;
  color: var(--ink-3);
}
.hist-item {
  padding: 12px 0 14px;
  background: var(--tint);
  border-radius: 10px;
  padding: 12px 14px 10px;
  margin-bottom: 10px;
}
.hist-head {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
  color: var(--ink-3);
  margin-bottom: 8px;
}
.hist-app {
  color: var(--ink-2);
  font-weight: 700;
}
.hist-copy {
  cursor: pointer;
  border-radius: 6px;
  padding: 5px 7px;
  margin-left: -7px;
  margin-right: -7px;
  transition: background-color 150ms ease;
}
.hist-copy:hover {
  background: rgba(255, 255, 255, 0.85);
}
.hist-analysis {
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--ink-2);
  font-style: normal;
  margin-bottom: 4px;
}
.hist-reply {
  display: flex;
  gap: 10px;
  align-items: baseline;
  font-size: 13.5px;
  line-height: 1.6;
  color: var(--ink);
  margin-bottom: 2px;
}
.hist-style {
  flex: none;
  font-size: 11px;
  color: var(--seal);
}
.hist-text {
  flex: 1;
}

/* 底栏 */
.m-foot {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 30px;
  background: var(--paper);
}
.spacer {
  flex: 1;
}
.save-btn {
  min-width: 110px;
}
.m-toast {
  font-size: 12.5px;
  font-weight: 600;
}
.m-toast.ok { color: var(--sage); }
.m-toast.err { color: var(--seal); }

.loading {
  height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--paper);
  color: var(--ink-3);
}
</style>
