/** 语音识别：任何 OpenAI 兼容的 /audio/transcriptions 接口（Groq / OpenAI / 自建）。 */

import { encodeWav } from '../common/wav.js';

export class AsrClient {
  constructor(settings) {
    this.baseUrl = (settings.asrBaseUrl || '').replace(/\/+$/, '');
    this.model = settings.asrModel;
    this.apiKey = settings.asrApiKey;
    this.language = settings.asrLanguage || 'en';
  }

  validate() {
    if (!this.baseUrl) return '没有填写识别服务地址（选项页 → 语音识别）';
    if (!this.model) return '没有填写识别模型名';
    if (!this.apiKey) return '没有填写识别服务的 API Key';
    return null;
  }

  /**
   * @param {{samples: Float32Array, sampleRate: number}} segment
   * @param {string} prompt 上文 + 术语，帮助识别专有名词
   * @returns {Promise<string>}
   */
  async transcribe(segment, prompt, signal) {
    const blob = encodeWav(segment.samples, segment.sampleRate);
    const form = new FormData();
    form.append('file', blob, 'chunk.wav');
    form.append('model', this.model);
    form.append('response_format', 'json');
    if (this.language) form.append('language', this.language);
    if (prompt) form.append('prompt', prompt);
    form.append('temperature', '0');

    const res = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${this.apiKey}` },
      body: form,
      signal,
    });

    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(`识别失败 ${res.status}：${trim(detail)}`);
    }

    const data = await res.json();
    return cleanup(data.text || '');
  }
}

/** Whisper 在纯静音/音乐上容易吐出固定的幻听句子，这里过滤掉。 */
const HALLUCINATIONS = [
  'thank you for watching',
  'thanks for watching',
  'subscribe',
  'please subscribe',
  'you',
  'bye',
  'thank you.',
  '.',
  'sub by',
  'subtitles by',
  'amara.org',
  '[music]',
  '[silence]',
  '[blank_audio]',
];

function cleanup(text) {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return '';
  const lower = t.toLowerCase().replace(/[!.,?]+$/, '');
  if (HALLUCINATIONS.includes(lower)) return '';
  if (/^[\s.,!?-]*$/.test(t)) return '';
  return t;
}

function trim(s) {
  return (s || '').slice(0, 300);
}
