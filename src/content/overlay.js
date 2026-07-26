/**
 * 页面上的字幕层。每个 frame 都会注入，但同一时刻只有一个 frame 真正显示：
 * 全屏时是持有全屏元素的那个 frame，否则是顶层 frame。
 */
(() => {
  if (window.__bilingualSubsInstalled) return;
  window.__bilingualSubsInstalled = true;

  const HOST_ID = '__bilingual_subs_host__';
  const isTop = window.top === window;

  let myFrameId = null;
  let rendererFrameId = 0;
  let config = {
    displayMode: 'both',
    fontSize: 30,
    opacity: 0.78,
    maxWidth: 82,
    posLeft: 50,
    posBottom: 12,
    lockPosition: false,
    keepLines: 2,
  };

  let lines = [];
  let status = 'idle';
  let host = null;
  let root = null;
  let box = null;
  let listEl = null;
  let hintEl = null;

  // ── DOM ────────────────────────────────────────────────────────────────

  function build() {
    if (host) return;
    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'all:initial;position:static;';
    root = host.attachShadow({ mode: 'open' });

    const style = document.createElement('style');
    style.textContent = CSS;
    root.appendChild(style);

    box = document.createElement('div');
    box.className = 'box';
    box.innerHTML = `
      <div class="bar">
        <span class="grip" title="拖动字幕位置">⋮⋮</span>
        <span class="dot"></span>
        <span class="hint"></span>
        <span class="spacer"></span>
        <button data-act="mode" title="切换 双语 / 中文 / 英文">双语</button>
        <button data-act="smaller" title="字号减小">A−</button>
        <button data-act="bigger" title="字号增大">A+</button>
        <button data-act="hide" title="隐藏字幕（不会停止识别）">×</button>
      </div>
      <div class="list"></div>`;
    root.appendChild(box);

    listEl = root.querySelector('.list');
    hintEl = root.querySelector('.hint');

    box.addEventListener('click', onToolbarClick);
    root.querySelector('.grip').addEventListener('pointerdown', onDragStart);

    (document.documentElement || document.body).appendChild(host);
    applyConfig();
    render();
  }

  function mountPoint() {
    return document.fullscreenElement || document.documentElement || document.body;
  }

  function reattach() {
    if (!host) return;
    const target = mountPoint();
    if (host.parentNode !== target) target.appendChild(host);
  }

  function applyConfig() {
    if (!box) return;
    box.style.setProperty('--size', `${config.fontSize}px`);
    box.style.setProperty('--bg', `rgba(0,0,0,${config.opacity})`);
    box.style.left = `${config.posLeft}%`;
    box.style.bottom = `${config.posBottom}%`;
    box.style.maxWidth = `${config.maxWidth}%`;
    box.classList.toggle('locked', !!config.lockPosition);
    const label = { both: '双语', zh: '中文', en: '英文' }[config.displayMode] || '双语';
    const btn = root?.querySelector('[data-act="mode"]');
    if (btn) btn.textContent = label;
  }

  function render() {
    if (!listEl) return;
    const visible = lines.slice(-Math.max(1, config.keepLines));
    listEl.innerHTML = '';
    for (const line of visible) {
      const item = document.createElement('div');
      item.className = 'line';

      if (line.error && !line.en) {
        const e = document.createElement('div');
        e.className = 'err';
        e.textContent = `⚠ ${line.error}`;
        item.appendChild(e);
      } else {
        if (config.displayMode !== 'en') {
          const zh = document.createElement('div');
          zh.className = 'zh';
          zh.textContent = line.zh || '…';
          item.appendChild(zh);
        }
        if (config.displayMode !== 'zh') {
          const en = document.createElement('div');
          en.className = 'en';
          en.textContent = line.en;
          item.appendChild(en);
        }
      }
      listEl.appendChild(item);
    }
    box.classList.toggle('empty', visible.length === 0);
  }

  function setHint(text, kind) {
    if (!hintEl) return;
    hintEl.textContent = text;
    const dot = root.querySelector('.dot');
    if (dot) dot.className = `dot ${kind || ''}`;
  }

  function show() {
    // 非渲染 frame 收到字幕也不画，避免 iframe 里出现第二份字幕
    if (!shouldRender()) { hide(); return; }
    build();
    reattach();
    host.style.display = '';
  }

  function hide() {
    if (host) host.style.display = 'none';
  }

  function shouldRender() {
    return myFrameId === rendererFrameId || (myFrameId === null && isTop && rendererFrameId === 0);
  }

  function sync() {
    if (shouldRender() && status !== 'idle') show();
    else hide();
  }

  // ── 交互 ───────────────────────────────────────────────────────────────

  function onToolbarClick(e) {
    const act = e.target?.dataset?.act;
    if (!act) return;
    e.stopPropagation();
    if (act === 'mode') {
      const order = ['both', 'zh', 'en'];
      config.displayMode = order[(order.indexOf(config.displayMode) + 1) % order.length];
    } else if (act === 'bigger') {
      config.fontSize = Math.min(72, config.fontSize + 2);
    } else if (act === 'smaller') {
      config.fontSize = Math.max(14, config.fontSize - 2);
    } else if (act === 'hide') {
      hide();
      return;
    }
    applyConfig();
    render();
    saveLayout();
  }

  let drag = null;
  function onDragStart(e) {
    if (config.lockPosition) return;
    e.preventDefault();
    const rect = box.getBoundingClientRect();
    drag = {
      dx: e.clientX - (rect.left + rect.width / 2),
      dy: e.clientY - rect.bottom,
    };
    e.target.setPointerCapture(e.pointerId);
    e.target.addEventListener('pointermove', onDragMove);
    e.target.addEventListener('pointerup', onDragEnd, { once: true });
  }

  function onDragMove(e) {
    if (!drag) return;
    const cx = e.clientX - drag.dx;
    const by = window.innerHeight - (e.clientY - drag.dy);
    config.posLeft = clamp((cx / window.innerWidth) * 100, 5, 95);
    config.posBottom = clamp((by / window.innerHeight) * 100, 0, 88);
    applyConfig();
  }

  function onDragEnd(e) {
    drag = null;
    e.target.removeEventListener('pointermove', onDragMove);
    saveLayout();
  }

  function saveLayout() {
    chrome.runtime
      .sendMessage({
        from: 'content',
        type: 'saveLayout',
        posLeft: config.posLeft,
        posBottom: config.posBottom,
        fontSize: config.fontSize,
        displayMode: config.displayMode,
      })
      .catch(() => {});
  }

  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  // ── 视频 ───────────────────────────────────────────────────────────────

  function bestVideo() {
    const vids = [...document.querySelectorAll('video')].filter(
      (v) => v.readyState > 0 && v.offsetWidth > 100,
    );
    if (!vids.length) return null;
    vids.sort((a, b) => b.offsetWidth * b.offsetHeight - a.offsetWidth * a.offsetHeight);
    return vids.find((v) => !v.paused) || vids[0];
  }

  // ── 消息 ───────────────────────────────────────────────────────────────

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.target !== 'content') return;

    switch (msg.type) {
      case 'config':
        if (msg.config) config = { ...config, ...msg.config };
        if (typeof msg.frameId === 'number') myFrameId = msg.frameId;
        if (typeof msg.rendererFrameId === 'number') rendererFrameId = msg.rendererFrameId;
        if (msg.status) status = msg.status;
        if (host) { applyConfig(); render(); }
        sync();
        break;

      case 'renderer':
        rendererFrameId = msg.frameId;
        sync();
        break;

      case 'status':
        status = msg.status;
        if (status === 'running') {
          show();
          setHint(lines.length ? '' : '正在听……', 'live');
        } else if (status === 'starting') {
          show();
          setHint('正在启动采集…', 'wait');
        } else if (status === 'error') {
          show();
          setHint(msg.error || '出错了', 'err');
        } else {
          setHint('', '');
          hide();
        }
        break;

      case 'line':
        show();
        lines.push(msg.line);
        if (lines.length > 200) lines.shift();
        setHint('', 'live');
        render();
        break;

      case 'update': {
        const i = lines.findIndex((l) => l.id === msg.line.id);
        if (i >= 0) lines[i] = { ...lines[i], ...msg.line };
        render();
        break;
      }

      case 'clear':
        lines = [];
        render();
        break;

      case 'getVideoTime': {
        const v = bestVideo();
        // 没有视频的 frame 不应答，让有视频的那个 frame 的答案胜出
        if (v) sendResponse({ time: v.currentTime });
        break;
      }

      default:
        break;
    }
  });

  document.addEventListener('fullscreenchange', () => {
    const active = !!document.fullscreenElement;
    chrome.runtime.sendMessage({ from: 'content', type: 'fullscreen', active }).catch(() => {});
    if (host) reattach();
  });

  // 有些播放器会重建 DOM，把字幕层顺手带走，这里定期确认一下
  setInterval(() => {
    if (host && host.style.display !== 'none') reattach();
  }, 2000);

  chrome.runtime.sendMessage({ from: 'content', type: 'hello' }).catch(() => {});

  // ── 样式 ───────────────────────────────────────────────────────────────

  const CSS = `
:host { all: initial; }
.box {
  --size: 30px;
  --bg: rgba(0,0,0,.78);
  position: fixed;
  left: 50%;
  bottom: 12%;
  transform: translateX(-50%);
  z-index: 2147483647;
  max-width: 82%;
  min-width: 260px;
  box-sizing: border-box;
  padding: 6px 6px 10px;
  border-radius: 12px;
  background: var(--bg);
  color: #fff;
  font-family: "PingFang SC", "Microsoft YaHei", "Noto Sans SC", system-ui, sans-serif;
  text-align: center;
  pointer-events: auto;
  user-select: none;
  box-shadow: 0 6px 28px rgba(0,0,0,.45);
  backdrop-filter: blur(2px);
}
.box.empty .list { min-height: 0; }
.bar {
  display: flex;
  align-items: center;
  gap: 6px;
  opacity: 0;
  transition: opacity .15s;
  font-size: 12px;
  line-height: 1;
  padding: 2px 4px 6px;
}
.box:hover .bar { opacity: 1; }
.grip { cursor: move; letter-spacing: -2px; opacity: .7; padding: 2px 4px; }
.box.locked .grip { cursor: default; opacity: .25; }
.spacer { flex: 1; }
.dot { width: 8px; height: 8px; border-radius: 50%; background: #555; flex: none; }
.dot.live { background: #35d07f; }
.dot.wait { background: #f0b429; }
.dot.err  { background: #ef5350; }
.hint { opacity: .75; font-size: 12px; white-space: nowrap; }
button {
  all: unset;
  cursor: pointer;
  padding: 3px 8px;
  border-radius: 6px;
  font-size: 12px;
  background: rgba(255,255,255,.14);
  color: #fff;
}
button:hover { background: rgba(255,255,255,.28); }
.list { display: flex; flex-direction: column; gap: 8px; }
.line { display: flex; flex-direction: column; gap: 2px; }
.zh {
  font-size: var(--size);
  font-weight: 600;
  line-height: 1.32;
  text-shadow: 0 2px 6px rgba(0,0,0,.85);
  word-break: break-word;
}
.en {
  font-size: calc(var(--size) * .62);
  line-height: 1.3;
  opacity: .82;
  color: #dbe7ff;
  text-shadow: 0 2px 5px rgba(0,0,0,.85);
  word-break: break-word;
}
.err { font-size: 14px; color: #ffb4ab; }
`;
})();
