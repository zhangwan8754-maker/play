/**
 * 后台协调者：管离屏文档的生命周期、转发字幕、维护逐字稿、决定哪个 frame 负责画字幕。
 */

import { getSettings, setSettings, displayConfig } from '../common/store.js';

const OFFSCREEN_PATH = 'src/offscreen/offscreen.html';
const MAX_LINES = 4000;

const state = {
  status: 'idle',        // idle | starting | running | error
  tabId: null,
  tabTitle: '',
  error: '',
  startedAt: 0,
  videoOffset: 0,        // 开始采集时视频的 currentTime，用来对齐 SRT
  pending: 0,
  level: 0,
  lines: [],             // {id, t0, t1, en, zh, error}
  fullscreenFrame: new Map(), // tabId -> frameId
};

// ── 状态持久化（service worker 会被回收）──────────────────────────────────

async function persist() {
  await chrome.storage.session.set({
    swState: {
      status: state.status,
      tabId: state.tabId,
      tabTitle: state.tabTitle,
      error: state.error,
      startedAt: state.startedAt,
      videoOffset: state.videoOffset,
      lines: state.lines.slice(-MAX_LINES),
    },
  });
}

async function restore() {
  const { swState } = await chrome.storage.session.get('swState');
  if (!swState) return;
  Object.assign(state, swState);
  if (state.status === 'running' && !(await hasOffscreen())) {
    state.status = 'idle';
    state.error = '采集被浏览器中断，请重新开始';
  }
}

const ready = restore();

// ── 离屏文档 ──────────────────────────────────────────────────────────────

async function hasOffscreen() {
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ['OFFSCREEN_DOCUMENT'],
    documentUrls: [chrome.runtime.getURL(OFFSCREEN_PATH)],
  });
  return contexts.length > 0;
}

let creating = null;
async function ensureOffscreen() {
  if (await hasOffscreen()) return;
  if (creating) return creating;
  creating = chrome.offscreen.createDocument({
    url: OFFSCREEN_PATH,
    reasons: ['USER_MEDIA'],
    justification: '捕获当前标签页的音频，用于语音识别并生成字幕。',
  });
  try {
    await creating;
  } finally {
    creating = null;
  }
}

/** 文档刚创建时脚本可能还没挂上监听，ping 到通为止。 */
async function waitForOffscreen(tries = 20) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await chrome.runtime.sendMessage({ target: 'offscreen', type: 'ping' });
      if (res?.ok) return;
    } catch {
      /* 还没就绪，继续等 */
    }
    await new Promise((r) => setTimeout(r, 50));
  }
  throw new Error('离屏文档启动超时');
}

async function closeOffscreen() {
  if (await hasOffscreen()) {
    await chrome.offscreen.closeDocument().catch(() => {});
  }
}

// ── 启停 ──────────────────────────────────────────────────────────────────

async function start(tabId) {
  await ready;
  if (state.status === 'running' || state.status === 'starting') {
    if (state.tabId === tabId) return snapshot();
    await stop('切换到新的标签页');
  }

  const settings = await getSettings();
  state.status = 'starting';
  state.error = '';
  state.tabId = tabId;
  state.pending = 0;
  broadcastStatus();

  try {
    const tab = await chrome.tabs.get(tabId);
    state.tabTitle = tab.title || '';

    const streamId = await chrome.tabCapture.getMediaStreamId({ targetTabId: tabId });
    await ensureOffscreen();
    await waitForOffscreen();

    const res = await chrome.runtime.sendMessage({
      target: 'offscreen',
      type: 'start',
      streamId,
      settings,
    });
    if (!res?.ok) throw new Error(res?.error || '离屏文档没有响应');

    state.status = 'running';
    state.startedAt = Date.now();
    state.videoOffset = await askVideoTime(tabId);
    await pushConfig(tabId, settings);
  } catch (err) {
    state.status = 'error';
    state.error = friendly(err);
    await closeOffscreen();
  }

  broadcastStatus();
  await persist();
  return snapshot();
}

async function stop(reason = '') {
  await ready;
  if (await hasOffscreen()) {
    await chrome.runtime.sendMessage({ target: 'offscreen', type: 'stop' }).catch(() => {});
  }
  await closeOffscreen();
  state.status = 'idle';
  state.pending = 0;
  if (reason) state.error = reason;
  broadcastStatus();
  await persist();
  return snapshot();
}

/** 问页面上正在播放的视频当前进度，用来把字幕时间轴对齐到视频。 */
async function askVideoTime(tabId) {
  try {
    const replies = await chrome.tabs.sendMessage(tabId, { target: 'content', type: 'getVideoTime' });
    const t = Array.isArray(replies) ? replies.find((r) => typeof r?.time === 'number') : replies;
    return typeof t?.time === 'number' ? t.time : 0;
  } catch {
    return 0;
  }
}

// ── 与内容脚本通信 ────────────────────────────────────────────────────────

function toTab(tabId, msg) {
  if (tabId == null) return;
  chrome.tabs.sendMessage(tabId, { target: 'content', ...msg }).catch(() => {});
}

async function pushConfig(tabId, settings) {
  const s = settings || (await getSettings());
  toTab(tabId, { type: 'config', config: displayConfig(s) });
  electRenderer(tabId);
}

function electRenderer(tabId) {
  const frameId = state.fullscreenFrame.get(tabId) ?? 0;
  toTab(tabId, { type: 'renderer', frameId });
}

function broadcastStatus() {
  chrome.runtime.sendMessage({ from: 'bg', type: 'state', state: snapshot() }).catch(() => {});
  if (state.tabId != null) {
    toTab(state.tabId, { type: 'status', status: state.status, error: state.error });
  }
}

function snapshot() {
  return {
    status: state.status,
    tabId: state.tabId,
    tabTitle: state.tabTitle,
    error: state.error,
    startedAt: state.startedAt,
    pending: state.pending,
    level: state.level,
    lineCount: state.lines.length,
    lastLines: state.lines.slice(-3),
  };
}

// ── 消息路由 ──────────────────────────────────────────────────────────────

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.from === 'offscreen') {
    handleOffscreen(msg);
    return false;
  }
  if (msg?.from === 'content') {
    handleContent(msg, sender);
    return false;
  }
  if (msg?.from === 'ui') {
    handleUi(msg).then(sendResponse);
    return true;
  }
  return false;
});

function handleOffscreen(msg) {
  switch (msg.type) {
    case 'level':
      state.level = msg.rms;
      state.pending = msg.pending ?? state.pending;
      break;

    case 'queued':
    case 'progress':
    case 'dropped':
      state.pending = msg.pending ?? state.pending;
      break;

    case 'line': {
      const line = {
        id: msg.id,
        t0: msg.t0,
        t1: msg.t1,
        en: msg.en || '',
        zh: '',
        error: msg.error || '',
      };
      state.lines.push(line);
      if (state.lines.length > MAX_LINES) state.lines.shift();
      if (line.error) {
        state.error = line.error;
        broadcastStatus();
      }
      toTab(state.tabId, { type: 'line', line });
      persist();
      break;
    }

    case 'translated': {
      const line = state.lines.find((l) => l.id === msg.id);
      if (line) {
        line.zh = msg.zh || '';
        if (msg.error) line.error = msg.error;
        toTab(state.tabId, { type: 'update', line });
      }
      if (msg.error) {
        state.error = msg.error;
        broadcastStatus();
      }
      persist();
      break;
    }

    case 'stopped':
      state.status = 'idle';
      state.error = msg.reason || '';
      broadcastStatus();
      persist();
      break;

    case 'heartbeat':
    case 'started':
    default:
      break;
  }
}

function handleContent(msg, sender) {
  const tabId = sender.tab?.id;
  if (tabId == null) return;

  if (msg.type === 'hello') {
    getSettings().then((s) => {
      chrome.tabs
        .sendMessage(
          tabId,
          {
            target: 'content',
            type: 'config',
            config: displayConfig(s),
            frameId: sender.frameId,
            rendererFrameId: state.fullscreenFrame.get(tabId) ?? 0,
            status: tabId === state.tabId ? state.status : 'idle',
          },
          { frameId: sender.frameId },
        )
        .catch(() => {});
    });
    return;
  }

  if (msg.type === 'fullscreen') {
    if (msg.active) state.fullscreenFrame.set(tabId, sender.frameId);
    else if (state.fullscreenFrame.get(tabId) === sender.frameId) state.fullscreenFrame.delete(tabId);
    electRenderer(tabId);
    return;
  }

  if (msg.type === 'saveLayout') {
    setSettings({
      posLeft: msg.posLeft,
      posBottom: msg.posBottom,
      fontSize: msg.fontSize,
      displayMode: msg.displayMode,
    });
  }
}

async function handleUi(msg) {
  await ready;
  switch (msg.type) {
    case 'getState':
      return snapshot();

    case 'start': {
      const tabId = msg.tabId ?? (await activeTabId());
      return start(tabId);
    }

    case 'stop':
      return stop('');

    case 'clear':
      state.lines = [];
      state.error = '';
      toTab(state.tabId, { type: 'clear' });
      await persist();
      return snapshot();

    case 'getTranscript':
      return { lines: state.lines, videoOffset: state.videoOffset, title: state.tabTitle };

    case 'settingsChanged': {
      const s = await getSettings();
      if (state.tabId != null) await pushConfig(state.tabId, s);
      return snapshot();
    }

    default:
      return snapshot();
  }
}

async function activeTabId() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id;
}

// ── 生命周期挂钩 ──────────────────────────────────────────────────────────

chrome.tabs.onRemoved.addListener((tabId) => {
  state.fullscreenFrame.delete(tabId);
  if (tabId === state.tabId && state.status !== 'idle') stop('标签页已关闭');
});

chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (tabId !== state.tabId) return;
  if (info.status === 'loading' && state.status === 'running') stop('页面已跳转，采集停止');
});

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.session.setAccessLevel?.({ accessLevel: 'TRUSTED_CONTEXTS' }).catch(() => {});
});

function friendly(err) {
  const m = err?.message || String(err);
  if (/Extension has not been invoked/i.test(m)) {
    return '需要先点一下扩展图标授权当前标签页，然后重试';
  }
  if (/Cannot capture a tab with an active stream/i.test(m)) {
    return '这个标签页已经在被采集了，先停止再重来';
  }
  if (/chrome:\/\/|Cannot access/i.test(m)) {
    return '无法在浏览器内部页面（chrome:// 等）上采集，请切到普通网页';
  }
  return m;
}
