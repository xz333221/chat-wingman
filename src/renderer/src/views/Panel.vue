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
    if (s.stage !== 'done') showTranscript.value = false
    if (s.stage !== 'done') showQuotes.value = false
    if (s.stage !== 'done' && s.stage !== 'error') showShot.value = false
    // 开始识别 / 思考时,退出粘贴输入界面让结果露出来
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
  if (e.key === 'Escape') void window.wingman.hidePanel()
}

async function capture(): Promise<void> {
  await window.wingman.capture()
}

async function copyReply(text: string): Promise<void> {
  await window.wingman.copy(text)
  flash('已复制到剪贴板')
}

async function copyQuote(text?: string): Promise<void> {
  if (!text) return
  await window.wingman.copy(text)
  flash('已复制语录')
}

async function pasteReply(text: string): Promise<void> {
  const r = await window.wingman.paste(text)
  if (r.pasted) flash('已粘贴到聊天窗口')
  else {
    flash('已复制,请手动 Ctrl+V')
  }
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

/** 进入「手动粘贴聊天记录」输入界面;剪贴板里有文字就自动带进来 */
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
    flash('已从剪贴板读取')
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
</script>

<template>
  <div class="panel">
    <header class="header">
      <div class="brand">
        <span class="logo" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
          </svg>
        </span>
        <span class="brand-name">聊天军师</span>
        <span v-if="appLabel" class="app-chip">{{ appLabel }}</span>
      </div>
      <div class="header-actions">
        <button class="icon-btn" title="重新识别" :disabled="busy" @click="capture">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M21 12a9 9 0 1 1-2.64-6.36" />
            <path d="M21 3v6h-6" />
          </svg>
        </button>
        <button class="icon-btn" title="设置" @click="openSettings">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
          </svg>
        </button>
        <button class="icon-btn" title="隐藏 (Esc)" @click="hide">
          <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>
    </header>

    <main class="body">
      <!-- 手动粘贴聊天记录 -->
      <section v-if="pasteMode" class="paste-view">
        <div class="paste-head">
          <span class="paste-title">粘贴聊天记录</span>
          <button class="shot-btn" @click="pasteFromClipboard">从剪贴板读取</button>
        </div>
        <textarea
          v-model="pasteText"
          class="paste-area"
          spellcheck="false"
          placeholder="把聊天记录粘贴到这里(Ctrl+V)。&#10;&#10;· 可以直接粘贴从微信/QQ 复制的原文;&#10;· 也可以写成「对方: xxx」「我: xxx」一行一条,更准。"
        />
        <div class="paste-actions">
          <button class="ghost-btn" @click="closePaste">返回</button>
          <button class="primary-btn" :disabled="!pasteText.trim()" @click="submitPaste">生成回复</button>
        </div>
      </section>

      <template v-else>
      <!-- 空闲 -->
      <section v-if="state.stage === 'idle'" class="state-idle">
        <div class="idle-ring">
          <span class="kbd">{{ hotkey }}</span>
        </div>
        <h2 class="idle-title">按快捷键识别当前聊天</h2>
        <p class="idle-desc">打开任意聊天窗口,按一下快捷键,军师帮你想好怎么回。</p>
        <button class="primary-btn" @click="capture">立即识别</button>
        <button class="ghost-btn" @click="enterPasteMode">粘贴聊天记录</button>
      </section>

      <!-- 识别中 / 思考中 -->
      <section v-if="busy" class="state-busy">
        <div class="spinner"></div>
        <div class="busy-text">{{ state.message || '处理中…' }}</div>
        <div v-if="state.title" class="busy-sub">{{ state.title }}</div>
      </section>

      <!-- 错误 -->
      <section v-if="state.stage === 'error'" class="state-error">
        <div class="error-badge">!</div>
        <div class="error-text">{{ state.error }}</div>
        <div class="error-actions">
          <button v-if="state.needSetup" class="primary-btn" @click="openSettings">去设置模型</button>
          <button class="ghost-btn" @click="capture">重试</button>
        </div>
        <button v-if="state.screenshots?.length" class="shot-btn" @click="showShot = !showShot">
          {{ showShot ? '收起截图' : '查看识别截图' }}
        </button>
        <div v-if="showShot && state.screenshots?.length" class="shot-wrap">
          <img
            v-for="(src, i) in state.screenshots"
            :key="i"
            :src="src"
            class="shot-img"
            alt="识别截图"
            @click="openShot(i)"
          />
        </div>
      </section>

      <!-- 结果 -->
      <template v-if="state.stage === 'done'">
        <section v-if="state.messages?.length || state.screenshots?.length" class="transcript">
          <div class="transcript-head">
            <button class="transcript-toggle" @click="showTranscript = !showTranscript">
              <span>识别到的对话 · {{ state.messages?.length || 0 }} 条</span>
              <span class="chevron" :class="{ open: showTranscript }">▾</span>
            </button>
            <button v-if="state.screenshots?.length" class="shot-btn" @click="showShot = !showShot">
              {{ showShot ? '收起截图' : `查看截图(${state.screenshots.length})` }}
            </button>
          </div>
          <div v-if="showTranscript" class="bubbles">
            <div v-for="(m, i) in state.messages" :key="i" class="bubble" :class="m.side">
              {{ m.text }}
            </div>
          </div>
          <div v-if="showShot && state.screenshots?.length" class="shot-wrap">
            <img
              v-for="(src, i) in state.screenshots"
              :key="i"
              :src="src"
              class="shot-img"
              alt="识别截图"
              title="点击用系统看图打开原图"
              @click="openShot(i)"
            />
            <div class="shot-hint">这就是 OCR 用的截图 · 点击用系统看图打开原图</div>
          </div>
        </section>

        <section v-if="state.analysis" class="analysis">
          <span class="analysis-label">局势</span>
          <span class="analysis-text">{{ state.analysis }}</span>
        </section>

        <section v-if="state.quotes?.length" class="quotes-ref">
          <button class="transcript-toggle" @click="showQuotes = !showQuotes">
            <span>北疯语录参考 · {{ state.quotes.length }} 条</span>
            <span class="chevron" :class="{ open: showQuotes }">▾</span>
          </button>
          <div v-if="showQuotes" class="quotes-list">
            <div
              v-for="(q, i) in state.quotes"
              :key="i"
              class="quote-item"
              title="点击复制"
              @click="copyQuote(q.text)"
            >
              <span class="style-tag">{{ q.kind }}</span>
              <span class="quote-text">{{ q.text }}</span>
            </div>
          </div>
        </section>

        <section class="replies">
          <div v-for="(r, i) in state.replies" :key="i" class="reply-card">
            <div class="reply-head">
              <span class="style-tag">{{ r.style }}</span>
              <span v-if="i === 0" class="best-tag">首选</span>
            </div>
            <div class="reply-text">{{ r.text }}</div>
            <div
              v-if="r.quote"
              class="reply-quote"
              title="点击复制这句语录"
              @click="copyQuote(r.quote)"
            >
              <span class="quote-mark">✦ 化用语录</span>
              <span class="quote-body">{{ r.quote }}</span>
            </div>
            <div class="reply-actions">
              <button class="ghost-btn small" @click="copyReply(r.text)">复制</button>
              <button v-if="autoPaste" class="accent-btn small" @click="pasteReply(r.text)">粘贴发送</button>
            </div>
          </div>
        </section>

        <div class="meta-line">
          <span v-if="state.elapsedMs">用时 {{ (state.elapsedMs / 1000).toFixed(1) }}s</span>
          <span v-if="state.title" class="meta-title">{{ state.title }}</span>
          <button
            v-if="!state.manual"
            class="shot-btn"
            :disabled="busy"
            title="自动向上翻聊天记录,多截几张,把更早的对话也带上"
            @click="loadMore"
          >
            ↑ 加载更多上下文
          </button>
        </div>
      </template>
      </template>
    </main>

    <footer class="footer">
      <span class="footer-hint">按 <span class="kbd small">{{ hotkey }}</span> 随时重新识别</span>
      <span class="footer-right">
        <button class="footer-link" @click="enterPasteMode">粘贴文本</button>
        <span v-if="toast" class="toast">{{ toast }}</span>
      </span>
    </footer>
  </div>
</template>

<style scoped>
.panel {
  height: 100vh;
  display: flex;
  flex-direction: column;
  background: var(--bg);
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
}

.header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 14px 10px;
  -webkit-app-region: drag;
  background: var(--surface);
}

.brand {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.logo {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 6px;
  background: var(--accent);
  color: var(--accent-ink);
}

.brand-name {
  font-weight: 700;
  font-size: 14px;
  letter-spacing: 0.5px;
}

.app-chip {
  font-size: 11px;
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--accent-soft);
  color: var(--accent);
  white-space: nowrap;
}

.header-actions {
  display: flex;
  gap: 4px;
  -webkit-app-region: no-drag;
}

.icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 28px;
  height: 28px;
  border: none;
  border-radius: 6px;
  background: transparent;
  color: var(--text-dim);
  transition: background 0.15s, color 0.15s;
}
.icon-btn:hover {
  background: var(--surface-3);
  color: var(--text);
}
.icon-btn:disabled {
  opacity: 0.4;
  cursor: default;
}

.body {
  flex: 1;
  overflow-y: auto;
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
/* 内容超出时让面板滚动,而不是把子块(截图/回复卡片)压扁 */
.body > * {
  flex: none;
}

.state-idle {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  gap: 12px;
  padding: 20px;
}
.idle-ring {
  width: 108px;
  height: 108px;
  border-radius: 50%;
  background: var(--surface);
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: inset 0 0 0 1px var(--surface-3);
}
.idle-title {
  margin: 6px 0 0;
  font-size: 16px;
  font-weight: 600;
}
.idle-desc {
  margin: 0;
  color: var(--text-dim);
  font-size: 13px;
  line-height: 1.6;
  max-width: 280px;
}

.kbd {
  display: inline-block;
  padding: 6px 12px;
  border-radius: 6px;
  background: var(--surface-2);
  color: var(--text);
  font-size: 15px;
  font-weight: 600;
  letter-spacing: 0.5px;
}
.kbd.small {
  padding: 2px 6px;
  font-size: 11px;
  font-weight: 600;
}

.primary-btn {
  border: none;
  border-radius: 8px;
  padding: 10px 26px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 14px;
  font-weight: 700;
  transition: filter 0.15s;
}
.primary-btn:hover {
  filter: brightness(1.08);
}

.state-busy {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  color: var(--text-dim);
}
.spinner {
  width: 34px;
  height: 34px;
  border-radius: 50%;
  border: 3px solid var(--surface-3);
  border-top-color: var(--accent);
  animation: spin 0.8s linear infinite;
}
@keyframes spin {
  to {
    transform: rotate(360deg);
  }
}
.busy-text {
  font-size: 14px;
  color: var(--text);
}
.busy-sub {
  font-size: 12px;
  color: var(--text-faint);
  max-width: 320px;
  text-align: center;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.state-error {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  text-align: center;
  padding: 20px;
}
.error-badge {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  background: rgba(239, 107, 107, 0.15);
  color: var(--danger);
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 20px;
  font-weight: 800;
}
.error-text {
  color: var(--text-dim);
  font-size: 13px;
  line-height: 1.6;
  max-width: 300px;
}
.error-actions {
  display: flex;
  gap: 8px;
}

.transcript {
  background: var(--surface);
  border-radius: 8px;
  overflow: hidden;
}
.transcript-head {
  display: flex;
  align-items: center;
  gap: 6px;
  padding-right: 10px;
}
.transcript-toggle {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 9px 12px;
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: 12px;
}
.shot-btn {
  flex: none;
  border: none;
  border-radius: 5px;
  padding: 4px 8px;
  background: var(--surface-3);
  color: var(--text-dim);
  font-size: 11px;
  white-space: nowrap;
}
.shot-btn:hover {
  background: #323947;
  color: var(--text);
}
.shot-wrap {
  padding: 0 12px 12px;
}
.shot-img {
  display: block;
  width: 100%;
  max-height: 260px;
  object-fit: contain;
  border-radius: 6px;
  background: #0b0d10;
  cursor: zoom-in;
}
.shot-img + .shot-img {
  margin-top: 8px;
}
.shot-hint {
  margin-top: 6px;
  font-size: 11px;
  color: var(--text-faint);
  text-align: center;
}
.chevron {
  transition: transform 0.15s;
}
.chevron.open {
  transform: rotate(180deg);
}
.bubbles {
  padding: 4px 12px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  max-height: 180px;
  overflow-y: auto;
  user-select: text;
}
.bubble {
  max-width: 82%;
  padding: 6px 10px;
  border-radius: 8px;
  font-size: 12.5px;
  line-height: 1.5;
  word-break: break-word;
}
.bubble.them {
  align-self: flex-start;
  background: var(--surface-2);
  color: var(--text-dim);
}
.bubble.me {
  align-self: flex-end;
  background: var(--accent-soft);
  color: var(--accent);
}

.analysis {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  background: var(--surface);
  border-radius: 8px;
  padding: 10px 12px;
}
.analysis-label {
  flex: none;
  font-size: 11px;
  font-weight: 700;
  color: var(--warn);
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(240, 180, 41, 0.12);
}
.analysis-text {
  font-size: 13px;
  line-height: 1.55;
  color: var(--text);
}

.replies {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.reply-card {
  background: var(--surface);
  border-radius: 10px;
  padding: 12px;
  transition: background 0.15s;
}
.reply-card:hover {
  background: var(--surface-2);
}
.reply-head {
  display: flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
}
.style-tag {
  font-size: 11px;
  font-weight: 700;
  color: var(--accent);
  padding: 2px 7px;
  border-radius: 4px;
  background: var(--accent-soft);
}
.best-tag {
  font-size: 10px;
  color: var(--warn);
  padding: 2px 6px;
  border-radius: 4px;
  background: rgba(240, 180, 41, 0.12);
}
.reply-text {
  font-size: 14.5px;
  line-height: 1.6;
  color: var(--text);
  user-select: text;
  white-space: pre-wrap;
  word-break: break-word;
}
.reply-quote {
  margin-top: 8px;
  padding: 6px 8px;
  border-radius: 6px;
  background: var(--surface-2);
  font-size: 11.5px;
  line-height: 1.5;
  color: var(--text-dim);
  white-space: normal;
  word-break: break-word;
  cursor: pointer;
  transition: background 0.15s, color 0.15s;
}
.reply-quote:hover {
  background: var(--surface-3);
  color: var(--text);
}
.quote-mark {
  color: var(--accent);
  margin-right: 6px;
}

/* 北疯语录参考 */
.quotes-ref {
  background: var(--surface);
  border-radius: 8px;
  overflow: hidden;
}
.quotes-list {
  padding: 0 12px 10px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.quote-item {
  display: flex;
  gap: 8px;
  align-items: flex-start;
  cursor: pointer;
  border-radius: 6px;
  padding: 3px 4px;
  margin: -3px -4px;
  transition: background 0.15s;
}
.quote-item:hover {
  background: var(--surface-2);
}
.quote-item .style-tag {
  flex: none;
  margin-top: 2px;
}
.quote-text {
  font-size: 12.5px;
  line-height: 1.55;
  color: var(--text-dim);
}
.reply-actions {
  display: flex;
  gap: 6px;
  margin-top: 10px;
  justify-content: flex-end;
}

.ghost-btn {
  border: none;
  border-radius: 6px;
  padding: 7px 14px;
  background: var(--surface-3);
  color: var(--text-dim);
  font-size: 13px;
  transition: background 0.15s, color 0.15s;
}
.ghost-btn:hover {
  background: #323947;
  color: var(--text);
}
.accent-btn {
  border: none;
  border-radius: 6px;
  padding: 7px 14px;
  background: var(--accent);
  color: var(--accent-ink);
  font-size: 13px;
  font-weight: 700;
  transition: filter 0.15s;
}
.accent-btn:hover {
  filter: brightness(1.08);
}
.ghost-btn.small,
.accent-btn.small {
  padding: 5px 11px;
  font-size: 12px;
}

.meta-line {
  display: flex;
  justify-content: space-between;
  gap: 10px;
  font-size: 11px;
  color: var(--text-faint);
}
.meta-title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 8px 14px;
  background: var(--surface);
  font-size: 11px;
  color: var(--text-faint);
}
.footer-right {
  display: flex;
  align-items: center;
  gap: 8px;
}
.footer-link {
  border: none;
  background: transparent;
  color: var(--text-dim);
  font-size: 11px;
  padding: 2px 4px;
  border-radius: 4px;
}
.footer-link:hover {
  color: var(--accent);
  background: var(--surface-3);
}

/* 手动粘贴聊天记录 */
.paste-view {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 10px;
  min-height: 0;
}
.paste-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.paste-title {
  font-size: 13px;
  font-weight: 700;
  color: var(--text);
}
.paste-area {
  flex: 1;
  min-height: 220px;
  width: 100%;
  resize: none;
  border: none;
  outline: none;
  border-radius: 8px;
  padding: 10px 12px;
  background: var(--surface);
  color: var(--text);
  font-size: 13px;
  line-height: 1.55;
  user-select: text;
}
.paste-area::placeholder {
  color: var(--text-faint);
}
.paste-actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
.footer-hint {
  display: flex;
  align-items: center;
  gap: 5px;
}
.toast {
  color: var(--accent);
  font-weight: 600;
}
</style>
