/**
 * 设置的默认值与读写封装。
 * 所有设置存在 chrome.storage.local（含 API Key，仅本机保存，不上传到任何第三方）。
 */

export const ASR_PRESETS = {
  groq: {
    label: 'Groq（免费额度大、速度快，推荐）',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3-turbo',
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini-transcribe',
  },
  custom: {
    label: '自定义（任何 OpenAI 兼容的 /audio/transcriptions 接口）',
    baseUrl: '',
    model: '',
  },
};

/** OpenAI 兼容翻译服务的快捷预设，选中后自动填地址和模型。 */
export const CHAT_PRESETS = {
  custom: { label: '自定义', baseUrl: '', model: '' },
  deepseek: {
    label: 'DeepSeek（便宜，中文好）',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
  },
  openai: {
    label: 'OpenAI',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
  },
  siliconflow: {
    label: '硅基流动 SiliconFlow',
    baseUrl: 'https://api.siliconflow.cn/v1',
    model: 'deepseek-ai/DeepSeek-V3',
  },
};

export const DEFAULTS = {
  // ── 语音识别（ASR）────────────────────────────────
  asrPreset: 'groq',
  asrBaseUrl: ASR_PRESETS.groq.baseUrl,
  asrModel: ASR_PRESETS.groq.model,
  asrApiKey: '',
  asrLanguage: 'en',

  // ── 翻译 ──────────────────────────────────────────
  // chrome | anthropic | openai | deepl
  translator: 'anthropic',
  translateEnabled: true,

  anthropicApiKey: '',
  anthropicModel: 'claude-opus-5',
  anthropicBaseUrl: 'https://api.anthropic.com',

  openaiPreset: 'deepseek',
  openaiBaseUrl: CHAT_PRESETS.deepseek.baseUrl,
  openaiModel: CHAT_PRESETS.deepseek.model,
  openaiApiKey: '',

  deeplApiKey: '',
  deeplBaseUrl: 'https://api-free.deepl.com',

  // ── 分句 / 断句 ───────────────────────────────────
  maxSegmentSec: 12,     // 单句最长秒数，超过强制切分
  silenceSec: 0.55,      // 静音多久算一句结束
  minSegmentSec: 0.7,    // 短于这个长度的片段丢弃（多半是噪声）
  sensitivity: 1.0,      // 语音检测灵敏度，越大越容易触发

  // ── 字幕外观 ──────────────────────────────────────
  // both | zh | en
  displayMode: 'both',
  fontSize: 30,
  opacity: 0.78,
  maxWidth: 82,          // 百分比
  posLeft: 50,           // 百分比，字幕中心点
  posBottom: 12,         // 百分比
  lockPosition: false,
  keepLines: 2,          // 同时显示几句

  // ── 术语表 ────────────────────────────────────────
  useGlossary: true,
  customGlossary: '',    // 每行 "English = 中文"
};

export async function getSettings() {
  const stored = await chrome.storage.local.get(DEFAULTS);
  return { ...DEFAULTS, ...stored };
}

export async function setSettings(patch) {
  await chrome.storage.local.set(patch);
  return getSettings();
}

/** 只返回字幕层需要的字段，避免把 API Key 发进网页上下文。 */
export function displayConfig(s) {
  return {
    displayMode: s.displayMode,
    fontSize: s.fontSize,
    opacity: s.opacity,
    maxWidth: s.maxWidth,
    posLeft: s.posLeft,
    posBottom: s.posBottom,
    lockPosition: s.lockPosition,
    keepLines: s.keepLines,
  };
}
