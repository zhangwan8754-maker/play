import { getSettings, setSettings } from '../common/store.js';
import { toSrt, toBilingualText, download } from '../common/export.js';

const $ = (id) => document.getElementById(id);
let settings = null;
let current = null;

async function ui(type, payload = {}) {
  return chrome.runtime.sendMessage({ from: 'ui', type, ...payload });
}

async function init() {
  settings = await getSettings();

  $('fontSize').value = settings.fontSize;
  $('fontSizeVal').textContent = settings.fontSize;
  $('translator').value = settings.translator;
  paintMode(settings.displayMode);

  current = await ui('getState');
  paintState(current);

  $('toggle').addEventListener('click', onToggle);
  $('clear').addEventListener('click', async () => paintState(await ui('clear')));
  $('options').addEventListener('click', () => chrome.runtime.openOptionsPage());
  $('srt').addEventListener('click', () => exportAs('srt'));
  $('txt').addEventListener('click', () => exportAs('txt'));

  $('mode').addEventListener('click', async (e) => {
    const v = e.target.dataset.v;
    if (!v) return;
    paintMode(v);
    settings = await setSettings({ displayMode: v });
    ui('settingsChanged');
  });

  $('fontSize').addEventListener('input', (e) => {
    $('fontSizeVal').textContent = e.target.value;
  });
  $('fontSize').addEventListener('change', async (e) => {
    settings = await setSettings({ fontSize: Number(e.target.value) });
    ui('settingsChanged');
  });

  $('translator').addEventListener('change', async (e) => {
    settings = await setSettings({ translator: e.target.value });
    ui('settingsChanged');
    const missing = missingKey(settings);
    if (missing) showError(`${missing} 还没填，去「设置」里补上再开始。`);
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (msg?.from === 'bg' && msg.type === 'state') paintState(msg.state);
  });

  setInterval(async () => paintState(await ui('getState')), 1000);
}

function missingKey(s) {
  if (!s.asrApiKey) return '语音识别的 API Key';
  if (!s.translateEnabled) return null;
  if (s.translator === 'anthropic' && !s.anthropicApiKey) return 'Anthropic API Key';
  if (s.translator === 'openai' && !s.openaiApiKey) return 'OpenAI API Key';
  if (s.translator === 'deepl' && !s.deeplApiKey) return 'DeepL API Key';
  return null;
}

async function onToggle() {
  if (current?.status === 'running' || current?.status === 'starting') {
    paintState(await ui('stop'));
    return;
  }
  const missing = missingKey(settings);
  if (missing) {
    showError(`${missing} 还没填。点下面的「设置」填好之后再开始。`);
    chrome.runtime.openOptionsPage();
    return;
  }
  $('toggle').textContent = '启动中…';
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  paintState(await ui('start', { tabId: tab?.id }));
}

function paintMode(v) {
  for (const b of $('mode').querySelectorAll('button')) b.classList.toggle('on', b.dataset.v === v);
}

function paintState(s) {
  if (!s) return;
  current = s;

  const box = $('status');
  box.className = `status ${s.status}`;
  $('statusText').textContent =
    { idle: '未开始', starting: '启动中', running: '识别中', error: '出错' }[s.status] || s.status;

  const on = s.status === 'running' || s.status === 'starting';
  $('toggle').textContent = on ? '停止' : '开始识别当前标签页';
  $('toggle').classList.toggle('on', on);

  $('level').style.width = `${Math.min(100, (s.level || 0) * 900)}%`;

  if (s.status === 'running') {
    const secs = Math.max(0, Math.round((Date.now() - s.startedAt) / 1000));
    const q = s.pending ? `，队列 ${s.pending}` : '';
    $('meta').textContent = `已运行 ${fmt(secs)}，共 ${s.lineCount} 句${q}`;
  } else if (s.lineCount) {
    $('meta').textContent = `上次共识别 ${s.lineCount} 句，可以导出。`;
  } else {
    $('meta').textContent = '在有声音的视频页面上点开始，字幕会浮在页面上。';
  }

  if (s.error) showError(s.error);
  else $('error').hidden = true;

  const pv = $('preview');
  pv.innerHTML = '';
  for (const line of s.lastLines || []) {
    const item = document.createElement('div');
    item.className = 'item';
    item.innerHTML = `<div class="zh"></div><div class="en"></div>`;
    item.querySelector('.zh').textContent = line.zh || (line.error ? `⚠ ${line.error}` : '…');
    item.querySelector('.en').textContent = line.en || '';
    pv.appendChild(item);
  }
  if (!pv.children.length) pv.textContent = '还没有字幕。';
}

function showError(text) {
  $('error').hidden = false;
  $('error').textContent = text;
}

function fmt(s) {
  const m = Math.floor(s / 60);
  return m ? `${m} 分 ${s % 60} 秒` : `${s} 秒`;
}

async function exportAs(kind) {
  const { lines, videoOffset, title } = await ui('getTranscript');
  if (!lines?.length) { showError('还没有可导出的内容。'); return; }
  const base = (title || 'subtitles').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
  if (kind === 'srt') {
    download(`${base}.zh-en.srt`, toSrt(lines, videoOffset), 'text/plain;charset=utf-8');
  } else {
    download(`${base}.txt`, toBilingualText(lines, videoOffset), 'text/plain;charset=utf-8');
  }
}

init();
