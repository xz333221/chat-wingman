<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import type { PanelState } from '@shared/types'

const state = ref<PanelState>({ stage: 'idle' })
const hotkey = ref('Alt+Q')
const autoPaste = ref(true)
const toast = ref('')
const showTranscript = ref(false)
const showShot = ref(false)
const showQuotes = ref(false)
const pasteMode = ref(false)
const pasteText = ref('')
let offState: (() => void) | undefined
let offOpenPaste: (() => void) | undefined
let toastTimer: ReturnType<typeof setTimeout> | undefined

function flash(msg: string): void {
  toast.value = msg
  if (toastTimer) clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toast.value = ''), 1800)
}

onMounted(async () => {
  const cfg = await window.wingman.getConfig()
  hotkey.value = cfg.hotkey || 'Alt+Q'
  autoPaste.value = cfg.autoPaste
  state.value = await window.wingman.getState()
  offState = window.wingman.onState((s) => {
    state.value = s
    if (s.stage !== 'done') {
      showTranscript.value = false
      showQuotes.value = false
    }
    if (s.stage !== 'done' && s.stage !== 'error') showShot.value = false
    if (s.stage === 'capturing' || s.stage === 'thinking') pasteMode.value = false
  })
  offOpenPaste = window.wingman.onOpenPaste(() => {
    void enterPasteMode()
  })
  window.addEventListener('keydown', onKey)
})

onBeforeUnmount(() => {
  offState?.()
  offOpenPaste?.()
  window.removeEventListener('keydown', onKey)
})

function onKey(e: KeyboardEvent): void {
  if (e.key === 'Escape') {
    if (pasteMode.value) {
      pasteMode.value = false
      return
    }
    void window.wingman.hidePanel()
  }
}

async function capture(): Promise<void> {
  await window.wingman.capture()
}

async function copyReply(text: string): Promise<void> {
  await window.wingman.copy(text)
  flash('已复制回复')
}

async function pasteReply(text: string): Promise<void> {
  const r = await window.wingman.paste(text)
  flash(r.pasted ? '已粘贴到聊天窗口' : '已复制,请手动 Ctrl+V')
}

async function copyQuote(text?: string): Promise<void> {
  if (!text) return
  await window.wingman.copy(text)
  flash('已复制语录')
}

function openSettings(): void {
  void window.wingman.openSettings()
}

function hide(): void {
  void window.wingman.hidePanel()
}

function openShot(i = 0): void {
  const p = state.value.imagePaths?.[i]
  if (p) void window.wingman.openShot(p)
}

async function loadMore(): Promise<void> {
  await window.wingman.loadMore()
}

async function enterPasteMode(): Promise<void> {
  pasteMode.value = true
  try {
    const t = await window.wingman.readClipboard()
    if (t && t.trim()) pasteText.value = t
  } catch {
    /* ignore */
  }
}

function closePaste(): void {
  pasteMode.value = false
}

async function pasteFromClipboard(): Promise<void> {
  const t = await window.wingman.readClipboard()
  if (t && t.trim()) {
    pasteText.value = t
    flash('已读取剪贴板')
  } else {
    flash('剪贴板里没有文字')
  }
}

async function submitPaste(): Promise<void> {
  const t = pasteText.value.trim()
  if (!t) return
  await window.wingman.suggestText(t)
}

const busy = computed(() => state.value.stage === 'capturing' || state.value.stage === 'thinking')
const appLabel = computed(() => state.value.app || '')
const pad2 = (n: number): string => String(n).padStart(2, '0')
const quoteCount = computed(() => state.value.quotes?.length || 0)
</script>

<template>
  <div class="panel">
    <header class="top">
      <div class="brand">
        <span class="seal">军</span>
        <span class="brand-name">聊天军师</span>
        <span v-if="appLabel && state.stage !== 'idle'" class="app-chip">{{ appLabel }}</span>
      </div>
      <div class="tools">
        <button class="tool-btn" title="重新识别" :disabled="busy" @click="capture">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M20 11a8 8 0 1 0-2.34 5.66" />
            <path d="M20 4v7h-7" />
          </svg>
        </button>
        <button class="tool-btn" title="设置" @click="openSettings">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M4 7h10M18 7h2M4 17h4M12 17h8" />
            <circle cx="16" cy="7" r="2" />
            <circle cx="10" cy="17" r="2" />
          </svg>
        </button>
        <button class="tool-btn" title="隐藏 (Esc)" @click="hide">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </header>

    <main class="body">
      <!-- 手动粘贴输入 -->
      <section v-if="pasteMode" class="paste-view">
        <div class="section-head">
          <span class="section-title">手动粘贴聊天记录</span>
          <button class="link-btn" @click="pasteFromClipboard">读取剪贴板</button>
        </div>
        <textarea
          v-model="pasteText"
          class="paste-area"
          spellcheck="false"
          placeholder="把聊天记录粘贴到这里(Ctrl+V)。&#10;&#10;可以直接粘从微信 / QQ 复制的原文;也可以按「对方: xxx」「我: xxx」一行一条写,更准。"
        />
        <div class="paste-foot">
          <button class="btn btn-ghost" @click="closePaste">返回</button>
          <button class="btn btn-ink" :disabled="!pasteText.trim()" @click="submitPaste">生成回复</button>
        </div>
      </section>

      <template v-else>
        <!-- 空闲 -->
        <section v-if="state.stage === 'idle'" class="center-state">
          <div class="kbd-plate">{{ hotkey }}</div>
          <h2 class="hero-title">按一下,替你想好怎么回</h2>
          <p class="hero-desc">在任意聊天窗口按下快捷键,军师会看截图理解上下文,给你几条能直接发出去的话。</p>
          <div class="hero-actions">
            <button class="btn btn-ink" @click="capture">立即识别</button>
            <button class="btn btn-paper" @click="enterPasteMode">粘贴聊天记录</button>
          </div>
        </section>

        <!-- 忙碌 -->
        <section v-if="busy" class="busy-state">
          <div class="busy-head">
            <span class="dot-pulse"></span>
            <span class="busy-msg">{{ state.message || '处理中…' }}</span>
          </div>
          <p v-if="state.title" class="busy-sub" :title="state.title">{{ state.title }}</p>
          <div class="skeletons">
            <div class="sk-card"><div class="sk-line w-40"></div><div class="sk-line w-90"></div></div>
            <div class="sk-card"><div class="sk-line w-35"></div><div class="sk-line w-80"></div></div>
            <div class="sk-card"><div class="sk-line w-45"></div><div class="sk-line w-70"></div></div>
          </div>
        </section>

        <!-- 错误 -->
        <section v-if="state.stage === 'error'" class="error-state">
          <div class="error-block">
            <div class="error-label">提示</div>
            <p class="error-text">{{ state.error }}</p>
            <div class="error-actions">
              <button v-if="state.needSetup" class="btn btn-ink" @click="openSettings">去设置模型</button>
              <button class="btn btn-paper" @click="capture">重新识别</button>
            </div>
          </div>
          <section v-if="state.screenshots?.length" class="fold-card">
            <div class="fold-bar">
              <button class="fold-main" @click="showShot = !showShot">
                <span class="fold-title">本次识别用的截图</span>
                <span class="chev" :class="{ open: showShot }">▾</span>
              </button>
            </div>
            <div class="collapse" :class="{ open: showShot }">
              <div class="collapse-inner">
                <div class="shot-stack">
                  <img
                    v-for="(src, i) in state.screenshots"
                    :key="i"
                    :src="src"
                    class="shot-img"
                    alt="识别截图"
                    title="点击用系统看图打开原图"
                    @click="openShot(i)"
                  />
                </div>
              </div>
            </div>
          </section>
        </section>

        <!-- 结果 -->
        <template v-if="state.stage === 'done'">
          <!-- 对话与截图 -->
          <section v-if="state.messages?.length || state.screenshots?.length" class="fold-card">
            <div class="fold-bar">
              <button class="fold-main" @click="showTranscript = !showTranscript">
                <span class="fold-title">对话记录</span>
                <span class="count-chip">{{ state.messages?.length || 0 }} 条</span>
                <span class="chev" :class="{ open: showTranscript }">▾</span>
              </button>
              <button v-if="state.screenshots?.length" class="fold-side" @click="showShot = !showShot">
                {{ showShot ? '收起截图' : `截图 ${state.screenshots.length}` }}
              </button>
            </div>
            <div class="collapse" :class="{ open: showTranscript }">
              <div class="collapse-inner">
                <div class="bubbles">
                  <div v-for="(m, i) in state.messages" :key="i" class="b-row" :class="m.side">
                    <div class="b-bubble">{{ m.text }}</div>
                  </div>
                </div>
              </div>
            </div>
            <div class="collapse" :class="{ open: showShot }">
              <div class="collapse-inner">
                <div class="shot-stack">
                  <img
                    v-for="(src, i) in state.screenshots"
                    :key="i"
                    :src="src"
                    class="shot-img"
                    alt="识别截图"
                    title="这就是 OCR 用的截图,点击用系统看图打开原图"
                    @click="openShot(i)"
                  />
                </div>
              </div>
            </div>
          </section>

          <!-- 局势 -->
          <section v-if="state.analysis" class="stance">
            <div class="stance-label">局势</div>
            <p class="stance-text">{{ state.analysis }}</p>
          </section>

          <!-- 北疯语录参考 -->
          <section v-if="quoteCount" class="fold-card">
            <div class="fold-bar">
              <button class="fold-main" @click="showQuotes = !showQuotes">
                <span class="fold-title">北疯语录参考</span>
                <span class="count-chip">{{ quoteCount }} 条</span>
                <span class="chev" :class="{ open: showQuotes }">▾</span>
              </button>
              <span class="fold-hint">点开可复制</span>
            </div>
            <div class="collapse" :class="{ open: showQuotes }">
              <div class="collapse-inner">
                <div class="quote-list">
                  <div
                    v-for="(q, i) in state.quotes"
                    :key="i"
                    class="quote-row"
                    title="点击复制这句语录"
                    @click="copyQuote(q.text)"
                  >
                    <span class="quote-kind">{{ q.kind }}</span>
                    <span class="quote-body">{{ q.text }}</span>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- 回复建议 -->
          <section class="replies">
            <div v-for="(r, i) in state.replies" :key="i" class="reply-card">
              <div class="card-head">
                <span class="index">{{ pad2(i + 1) }}</span>
                <span class="style-name">{{ r.style }}</span>
                <span v-if="i === 0" class="best">首选</span>
              </div>
              <p class="reply-text">{{ r.text }}</p>
              <div
                v-if="r.quote"
                class="used-quote"
                title="点击复制这句语录"
                @click="copyQuote(r.quote)"
              >
                <span class="used-mark">化用语录</span>
                <span class="used-text">{{ r.quote }}</span>
              </div>
              <div class="card-actions">
                <button class="btn-text" @click="copyReply(r.text)">复制</button>
                <button v-if="autoPaste" class="btn btn-ink btn-sm" @click="pasteReply(r.text)">粘贴发送</button>
              </div>
            </div>
          </section>

          <div class="meta-row">
            <span class="meta-info">
              <template v-if="state.elapsedMs">{{ (state.elapsedMs / 1000).toFixed(1) }}s · </template>
              <span class="meta-title">{{ state.title || appLabel }}</span>
            </span>
            <button v-if="!state.manual" class="link-btn" :disabled="busy" title="自动向上翻聊天记录,多截几张,把更早的对话也带上" @click="loadMore">
              ↑ 加载更多上下文
            </button>
          </div>
        </template>
      </template>
    </main>

    <footer class="foot">
      <span class="foot-hint">按 <kbd class="mini-kbd">{{ hotkey }}</kbd> 重识</span>
      <div class="foot-right">
        <Transition name="fade-slide">
          <span v-if="toast" class="toast">{{ toast }}</span>
        </Transition>
        <button class="foot-link" @click="enterPasteMode">粘贴文本</button>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.panel {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--paper);
  color: var(--ink);
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 24px 60px rgba(20, 20, 18, 0.24);
}

/* 顶栏 */
.top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 13px 14px 10px 16px;
  -webkit-app-region: drag;
  background: var(--paper);
}
.brand {
  display: flex;
  align-items: center;
  gap: 9px;
  min-width: 0;
}
.seal {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  background: var(--seal);
  color: #fff;
  font-family: 'SimSun', 'Songti SC', serif;
  font-size: 14px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  line-height: 1;
  padding-top: 1px;
  box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.35);
}
.brand-name {
  font-size: 14px;
  font-weight: 700;
  letter-spacing: 1px;
  color: var(--ink);
}
.app-chip {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 11px;
  color: var(--ink-2);
  background: var(--paper-2);
  padding: 2px 7px;
  border-radius: 4px;
}
.tools {
  display: flex;
  gap: 2px;
  -webkit-app-region: no-drag;
}
.tool-btn {
  width: 28px;
  height: 28px;
  border-radius: 6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  color: var(--ink-2);
}
.tool-btn:hover:not(:disabled) {
  background: var(--paper-2);
  color: var(--ink);
}
.tool-btn:active:not(:disabled) {
  transform: scale(0.92);
}

/* 主体 */
.body {
  flex: 1;
  overflow-y: auto;
  padding: 8px 16px 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.body > * {
  flex: none;
}
.center-state {
  flex: 1;
}

/* 通用按钮 */
.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  font-size: 12.5px;
  font-weight: 600;
  padding: 8px 16px;
  letter-spacing: 0.3px;
}
.btn-ink {
  background: var(--ink);
  color: var(--paper);
}
.btn-ink:hover:not(:disabled) {
  background: #2c2e28;
}
.btn-paper {
  background: var(--paper-2);
  color: var(--ink);
}
.btn-paper:hover:not(:disabled) {
  background: #e0ded5;
}
.btn-ghost {
  background: transparent;
  color: var(--ink-2);
}
.btn-ghost:hover:not(:disabled) {
  background: var(--paper-2);
  color: var(--ink);
}
.btn-sm {
  padding: 5px 12px;
  font-size: 12px;
  border-radius: 6px;
}
.btn-text {
  font-size: 12px;
  color: var(--ink-2);
  padding: 5px 8px;
  border-radius: 6px;
}
.btn-text:hover {
  background: var(--tint);
  color: var(--ink);
}
.link-btn {
  font-size: 12px;
  color: var(--ink-2);
  padding: 3px 7px;
  border-radius: 5px;
}
.link-btn:hover:not(:disabled) {
  background: var(--paper-2);
  color: var(--seal);
}

/* 空闲 */
.center-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 14px;
  padding: 24px 16px 40px;
}
.kbd-plate {
  font-family: var(--font-mono);
  font-size: 18px;
  font-weight: 700;
  letter-spacing: 1px;
  padding: 12px 22px;
  background: var(--sheet);
  color: var(--ink);
  border-radius: 10px;
  box-shadow: 0 2px 0 rgba(26, 27, 24, 0.12), 0 10px 24px rgba(26, 27, 24, 0.06);
}
.hero-title {
  margin: 8px 0 0;
  font-size: 17px;
  font-weight: 700;
  letter-spacing: 0.5px;
}
.hero-desc {
  margin: 0;
  font-size: 12.5px;
  line-height: 1.75;
  color: var(--ink-3);
  max-width: 280px;
}
.hero-actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-top: 10px;
  width: 200px;
}
.hero-actions .btn {
  padding: 10px 16px;
}

/* 忙碌 */
.busy-state {
  padding: 14px 2px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.busy-head {
  display: flex;
  align-items: center;
  gap: 10px;
}
.dot-pulse {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--seal);
  animation: pulse 1.2s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { opacity: 1; transform: scale(1); }
  50% { opacity: 0.35; transform: scale(0.8); }
}
.busy-msg {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--ink);
}
.busy-sub {
  margin: 0 0 8px 18px;
  font-size: 11.5px;
  color: var(--ink-3);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.skeletons {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 6px;
}
.sk-card {
  background: var(--white);
  border-radius: 10px;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sk-line {
  height: 11px;
  border-radius: 6px;
  background: linear-gradient(90deg, var(--tint) 25%, #e6e3da 50%, var(--tint) 75%);
  background-size: 200% 100%;
  animation: shimmer 1.4s linear infinite;
}
.w-40 { width: 40%; }
.w-35 { width: 35%; }
.w-45 { width: 45%; }
.w-90 { width: 90%; }
.w-80 { width: 80%; }
.w-70 { width: 70%; }
@keyframes shimmer {
  from { background-position: 200% 0; }
  to { background-position: -200% 0; }
}

/* 错误 */
.error-state {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 4px;
}
.error-block {
  background: var(--white);
  border-radius: 10px;
  padding: 14px 14px 14px 16px;
  box-shadow: inset 3px 0 0 var(--seal);
}
.error-label {
  font-size: 11px;
  font-weight: 700;
  color: var(--seal);
  letter-spacing: 2px;
}
.error-text {
  margin: 8px 0 14px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--ink-2);
}
.error-actions {
  display: flex;
  gap: 8px;
}

/* 折叠卡片 */
.fold-card {
  background: var(--white);
  border-radius: 10px;
  overflow: hidden;
  box-shadow: 0 1px 3px rgba(26, 27, 24, 0.04);
}
.fold-bar {
  display: flex;
  align-items: center;
  padding-right: 12px;
}
.fold-main {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  background: transparent;
  text-align: left;
}
.fold-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--ink-2);
}
.count-chip {
  font-size: 11px;
  color: var(--ink-3);
  background: var(--tint);
  padding: 1px 6px;
  border-radius: 4px;
}
.chev {
  font-size: 11px;
  color: var(--ink-3);
  transition: transform 200ms var(--ease-out);
  margin-left: 2px;
}
.chev.open {
  transform: rotate(180deg);
}
.fold-side {
  font-size: 11.5px;
  color: var(--ink-2);
  padding: 4px 8px;
  border-radius: 5px;
  background: var(--tint);
}
.fold-side:hover {
  background: var(--paper-2);
  color: var(--ink);
}
.fold-hint {
  font-size: 11px;
  color: var(--ink-4);
}

.bubbles {
  padding: 2px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 210px;
  overflow-y: auto;
}
.b-row {
  display: flex;
}
.b-row.me {
  justify-content: flex-end;
}
.b-bubble {
  max-width: 84%;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.55;
  word-break: break-word;
  user-select: text;
  background: var(--tint);
  color: var(--ink-2);
}
.b-row.me .b-bubble {
  background: var(--sage-soft);
  color: var(--sage);
}
.shot-stack {
  padding: 2px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.shot-img {
  display: block;
  width: 100%;
  max-height: 240px;
  object-fit: contain;
  border-radius: 8px;
  background: var(--tint);
  cursor: zoom-in;
}

/* 局势 */
.stance {
  padding: 10px 14px 12px 16px;
  background: var(--white);
  border-radius: 10px;
  box-shadow: inset 3px 0 0 var(--ink);
}
.stance-label {
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 2px;
  color: var(--ink-3);
  margin-bottom: 5px;
}
.stance-text {
  margin: 0;
  font-size: 13.5px;
  line-height: 1.65;
  color: var(--ink);
}

/* 语录参考 */
.quote-list {
  padding: 2px 10px 10px;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.quote-row {
  display: flex;
  gap: 9px;
  align-items: flex-start;
  padding: 7px 8px;
  border-radius: 7px;
  cursor: pointer;
  transition: background-color 150ms ease;
}
.quote-row:hover {
  background: var(--tint);
}
.quote-kind {
  flex: none;
  font-size: 10.5px;
  color: var(--ink-3);
  background: var(--tint);
  border-radius: 4px;
  padding: 1px 5px;
  margin-top: 2px;
}
.quote-body {
  font-size: 12.5px;
  line-height: 1.6;
  color: var(--ink-2);
  user-select: text;
}

/* 回复卡片 */
.replies {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.reply-card {
  background: var(--white);
  border-radius: 10px;
  padding: 13px 14px 11px;
  box-shadow: 0 1px 2px rgba(26, 27, 24, 0.04), 0 4px 14px rgba(26, 27, 24, 0.04);
  transition: box-shadow 180ms var(--ease-out);
}
.reply-card:hover {
  box-shadow: 0 2px 4px rgba(26, 27, 24, 0.05), 0 8px 20px rgba(26, 27, 24, 0.07);
}
.card-head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}
.index {
  font-family: var(--font-serif);
  font-size: 12px;
  color: var(--ink-4);
  font-weight: 700;
  letter-spacing: 0.5px;
}
.style-name {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--ink-2);
  letter-spacing: 0.5px;
}
.best {
  font-size: 10.5px;
  color: var(--seal);
  background: var(--seal-soft);
  border-radius: 4px;
  padding: 1px 6px;
  font-weight: 600;
}
.reply-text {
  margin: 0;
  font-size: 15px;
  line-height: 1.68;
  color: var(--ink);
  letter-spacing: 0.2px;
  user-select: text;
  white-space: pre-wrap;
  word-break: break-word;
}
.used-quote {
  margin-top: 10px;
  padding: 7px 10px;
  border-radius: 7px;
  background: var(--tint);
  display: flex;
  flex-direction: column;
  gap: 3px;
  cursor: pointer;
  transition: background-color 150ms ease;
}
.used-quote:hover {
  background: var(--paper-2);
}
.used-mark {
  font-size: 10.5px;
  font-weight: 600;
  color: var(--seal);
  letter-spacing: 1px;
}
.used-text {
  font-size: 12px;
  line-height: 1.55;
  color: var(--ink-2);
}
.card-actions {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 4px;
  margin-top: 8px;
}

.meta-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 2px;
}
.meta-info {
  font-size: 11px;
  color: var(--ink-4);
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 4px;
}
.meta-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 190px;
}

/* 手动粘贴 */
.paste-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}
.section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.section-title {
  font-size: 13px;
  font-weight: 700;
}
.paste-area {
  flex: 1;
  min-height: 220px;
  width: 100%;
  resize: none;
  border: none;
  outline: none;
  border-radius: 10px;
  padding: 12px;
  background: var(--white);
  color: var(--ink);
  font-size: 13px;
  line-height: 1.65;
  box-shadow: 0 0 0 2px transparent;
  transition: box-shadow 160ms ease;
}
.paste-area:focus {
  box-shadow: 0 0 0 2px rgba(196, 67, 43, 0.22);
}
.paste-area::placeholder {
  color: var(--ink-4);
}
.paste-foot {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}

/* 底栏 */
.foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 16px;
  background: var(--paper-2);
  font-size: 11px;
  color: var(--ink-3);
}
.foot-hint {
  display: flex;
  align-items: center;
  gap: 5px;
}
.mini-kbd {
  font-family: var(--font-mono);
  font-size: 10.5px;
  padding: 1px 5px;
  background: var(--sheet);
  color: var(--ink-2);
  border-radius: 4px;
}
.foot-right {
  display: flex;
  align-items: center;
  gap: 10px;
}
.toast {
  font-size: 11.5px;
  font-weight: 600;
  color: var(--seal);
}
.foot-link {
  font-size: 11.5px;
  color: var(--ink-2);
  padding: 3px 8px;
  border-radius: 5px;
}
.foot-link:hover {
  background: var(--sheet);
  color: var(--ink);
}


</style>
