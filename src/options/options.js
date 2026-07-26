import { getSettings, setSettings, DEFAULTS, ASR_PRESETS, CHAT_PRESETS } from '../common/store.js';
import { toSrt, toBilingualText, download } from '../common/export.js';

const $ = (id) => document.getElementById(id);

const TEXT_FIELDS = [
  'asrBaseUrl', 'asrModel', 'asrApiKey', 'asrLanguage',
  'anthropicApiKey', 'anthropicModel', 'anthropicBaseUrl',
  'openaiBaseUrl', 'openaiModel', 'openaiApiKey',
  'deeplApiKey', 'deeplBaseUrl',
  'customGlossary',
];
const NUMBER_FIELDS = [
  'maxSegmentSec', 'silenceSec', 'minSegmentSec', 'sensitivity',
  'fontSize', 'opacity', 'maxWidth', 'keepLines',
];
const BOOL_FIELDS = ['translateEnabled', 'useGlossary', 'lockPosition'];
const SELECT_FIELDS = ['translator', 'displayMode', 'asrPreset', 'openaiPreset'];

function fillPresets(selectId, presets) {
  const el = $(selectId);
  for (const [key, p] of Object.entries(presets)) {
    const opt = document.createElement('option');
    opt.value = key;
    opt.textContent = p.label;
    el.appendChild(opt);
  }
  return el;
}

async function init() {
  const presetSelect = fillPresets('asrPreset', ASR_PRESETS);
  const chatPreset = fillPresets('openaiPreset', CHAT_PRESETS);

  const s = await getSettings();
  for (const f of [...TEXT_FIELDS, ...SELECT_FIELDS]) if ($(f)) $(f).value = s[f] ?? '';
  for (const f of NUMBER_FIELDS) if ($(f)) $(f).value = s[f];
  for (const f of BOOL_FIELDS) if ($(f)) $(f).checked = !!s[f];

  syncTranslatorPanels();
  refreshCount();

  presetSelect.addEventListener('change', () => {
    const p = ASR_PRESETS[presetSelect.value];
    if (p && p.baseUrl) {
      $('asrBaseUrl').value = p.baseUrl;
      $('asrModel').value = p.model;
    }
  });

  chatPreset.addEventListener('change', () => {
    const p = CHAT_PRESETS[chatPreset.value];
    if (p && p.baseUrl) {
      $('openaiBaseUrl').value = p.baseUrl;
      $('openaiModel').value = p.model;
    }
  });

  $('translator').addEventListener('change', syncTranslatorPanels);
  $('save').addEventListener('click', save);

  $('srt').addEventListener('click', () => exportAs('srt'));
  $('srtZh').addEventListener('click', () => exportAs('srt-zh'));
  $('txt').addEventListener('click', () => exportAs('txt'));
  $('clear').addEventListener('click', async () => {
    if (!confirm('确定清空已记录的逐字稿？')) return;
    await chrome.runtime.sendMessage({ from: 'ui', type: 'clear' });
    refreshCount();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') { e.preventDefault(); save(); }
  });
}

function syncTranslatorPanels() {
  const v = $('translator').value;
  for (const el of document.querySelectorAll('.sub')) {
    el.classList.toggle('on', el.dataset.for === v);
  }
}

async function save() {
  const patch = {};
  for (const f of [...TEXT_FIELDS, ...SELECT_FIELDS]) if ($(f)) patch[f] = $(f).value.trim();
  for (const f of NUMBER_FIELDS) {
    if (!$(f)) continue;
    const n = Number($(f).value);
    patch[f] = Number.isFinite(n) ? n : DEFAULTS[f];
  }
  for (const f of BOOL_FIELDS) if ($(f)) patch[f] = $(f).checked;

  await setSettings(patch);
  await chrome.runtime.sendMessage({ from: 'ui', type: 'settingsChanged' }).catch(() => {});

  $('saved').textContent = '已保存 ✓';
  setTimeout(() => ($('saved').textContent = ''), 2000);
}

async function transcript() {
  return chrome.runtime.sendMessage({ from: 'ui', type: 'getTranscript' });
}

async function refreshCount() {
  const t = await transcript().catch(() => null);
  $('count').textContent = t?.lines?.length ?? 0;
}

async function exportAs(kind) {
  const { lines, videoOffset, title } = await transcript();
  if (!lines?.length) { alert('还没有可导出的内容。'); return; }
  const base = (title || 'subtitles').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);

  if (kind === 'srt') {
    download(`${base}.zh-en.srt`, toSrt(lines, videoOffset), 'text/plain;charset=utf-8');
  } else if (kind === 'srt-zh') {
    const zhOnly = lines.map((l) => ({ ...l, en: '' }));
    download(`${base}.zh.srt`, toSrt(zhOnly, videoOffset), 'text/plain;charset=utf-8');
  } else {
    download(`${base}.txt`, toBilingualText(lines, videoOffset), 'text/plain;charset=utf-8');
  }
}

init();
