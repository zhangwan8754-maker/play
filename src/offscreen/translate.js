/**
 * 翻译后端。四种可选：
 *   chrome    — Chrome 内置 Translator API（端侧、免费、无需 Key，Chrome 138+）
 *   anthropic — Claude Messages API（术语和语气最稳，推荐给 OP 这类有行话的课程）
 *   openai    — 任何 OpenAI 兼容的 /chat/completions
 *   deepl     — DeepL API
 */

import { glossaryText } from '../common/glossary.js';

const SYSTEM_RULES = [
  '你是专业的英译中字幕译者，正在翻译一段英文课程的实时语音转写。',
  '',
  '要求：',
  '1. 只输出中文译文本身。不要加引号、不要加解释、不要重复英文原文、不要输出任何标签。',
  '2. 口语化、简洁、断句自然，符合字幕的阅读节奏。保留讲者的语气（包括口语和玩笑）。',
  '3. 严格按术语表翻译；术语表里没有的专有名词、人名保留英文原文。',
  '4. 输入来自语音识别，可能有断句不完整、漏词或同音错字。结合上文合理推断，不要逐字硬译。',
  '5. 如果这一句只是语气词或没有实际内容，就原样给出最简短的对应中文。',
  '',
  'Do not include internal or system XML tags in your response.',
].join('\n');

export function createTranslator(settings) {
  if (!settings.translateEnabled) return new NullTranslator();
  switch (settings.translator) {
    case 'chrome':
      return new ChromeTranslator(settings);
    case 'openai':
      return new OpenAiTranslator(settings);
    case 'deepl':
      return new DeepLTranslator(settings);
    case 'anthropic':
    default:
      return new AnthropicTranslator(settings);
  }
}

function systemPrompt(settings) {
  if (!settings.useGlossary) return SYSTEM_RULES;
  return `${SYSTEM_RULES}\n\n术语表（左边英文 → 右边中文）：\n${glossaryText(settings.customGlossary)}`;
}

function userPrompt(text, context) {
  const ctx = context.length
    ? `已经翻译过的上文（仅供理解，不要重复翻译）：\n${context.map((c) => `- ${c}`).join('\n')}\n\n`
    : '';
  return `${ctx}需要翻译的这一句：\n${text}`;
}

class NullTranslator {
  validate() { return null; }
  async translate() { return ''; }
}

// ── Claude ────────────────────────────────────────────────────────────────
class AnthropicTranslator {
  constructor(s) {
    this.s = s;
    this.baseUrl = (s.anthropicBaseUrl || 'https://api.anthropic.com').replace(/\/+$/, '');
  }

  validate() {
    if (!this.s.anthropicApiKey) return '没有填写 Anthropic API Key（选项页 → 翻译）';
    if (!this.s.anthropicModel) return '没有填写 Claude 模型名';
    return null;
  }

  async translate(text, context, signal) {
    const res = await fetch(`${this.baseUrl}/v1/messages`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': this.s.anthropicApiKey,
        'anthropic-version': '2023-06-01',
        // 扩展页面属于浏览器环境，必须显式声明才允许直连
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: this.s.anthropicModel,
        max_tokens: 1024,
        system: [{ type: 'text', text: systemPrompt(this.s), cache_control: { type: 'ephemeral' } }],
        // 字幕要跟得上画面，这里关掉思考并用最低 effort 换延迟
        thinking: { type: 'disabled' },
        output_config: { effort: 'low' },
        messages: [{ role: 'user', content: userPrompt(text, context) }],
      }),
      signal,
    });

    if (!res.ok) {
      throw new Error(`翻译失败 ${res.status}：${(await res.text().catch(() => '')).slice(0, 300)}`);
    }

    const data = await res.json();
    if (data.stop_reason === 'refusal') {
      throw new Error('翻译被模型拒绝（stop_reason: refusal），这一句跳过');
    }
    const block = (data.content || []).find((b) => b.type === 'text');
    return strip(block?.text || '');
  }
}

// ── OpenAI 兼容 ───────────────────────────────────────────────────────────
class OpenAiTranslator {
  constructor(s) {
    this.s = s;
    this.baseUrl = (s.openaiBaseUrl || '').replace(/\/+$/, '');
  }

  validate() {
    if (!this.baseUrl) return '没有填写 OpenAI 兼容接口地址（选项页 → 翻译）';
    if (!this.s.openaiApiKey) return '没有填写该接口的 API Key';
    if (!this.s.openaiModel) return '没有填写模型名';
    return null;
  }

  async translate(text, context, signal) {
    const res = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        Authorization: `Bearer ${this.s.openaiApiKey}`,
      },
      body: JSON.stringify({
        model: this.s.openaiModel,
        temperature: 0.2,
        max_tokens: 1024,
        messages: [
          { role: 'system', content: systemPrompt(this.s) },
          { role: 'user', content: userPrompt(text, context) },
        ],
      }),
      signal,
    });

    if (!res.ok) {
      throw new Error(`翻译失败 ${res.status}：${(await res.text().catch(() => '')).slice(0, 300)}`);
    }
    const data = await res.json();
    return strip(data.choices?.[0]?.message?.content || '');
  }
}

// ── DeepL ─────────────────────────────────────────────────────────────────
class DeepLTranslator {
  constructor(s) {
    this.s = s;
    this.baseUrl = (s.deeplBaseUrl || 'https://api-free.deepl.com').replace(/\/+$/, '');
  }

  validate() {
    return this.s.deeplApiKey ? null : '没有填写 DeepL API Key（选项页 → 翻译）';
  }

  async translate(text, _context, signal) {
    const body = new URLSearchParams();
    body.append('text', text);
    body.append('source_lang', 'EN');
    body.append('target_lang', 'ZH');

    const res = await fetch(`${this.baseUrl}/v2/translate`, {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        Authorization: `DeepL-Auth-Key ${this.s.deeplApiKey}`,
      },
      body,
      signal,
    });

    if (!res.ok) {
      throw new Error(`翻译失败 ${res.status}：${(await res.text().catch(() => '')).slice(0, 200)}`);
    }
    const data = await res.json();
    return strip(data.translations?.[0]?.text || '');
  }
}

// ── Chrome 内置端侧翻译 ────────────────────────────────────────────────────
class ChromeTranslator {
  constructor(s) {
    this.s = s;
    this.instance = null;
  }

  validate() {
    if (!('Translator' in self)) {
      return ' 当前 Chrome 不支持内置 Translator API（需要 Chrome 138+），请换用其它翻译方式';
    }
    return null;
  }

  async #ensure() {
    if (this.instance) return this.instance;
    const opts = { sourceLanguage: 'en', targetLanguage: 'zh-Hans' };
    const avail = await self.Translator.availability(opts);
    if (avail === 'unavailable') {
      throw new Error('Chrome 内置翻译不支持 英文→简体中文，请换用其它翻译方式');
    }
    this.instance = await self.Translator.create(opts);
    return this.instance;
  }

  async translate(text) {
    const t = await this.#ensure();
    return strip(await t.translate(text));
  }
}

function strip(s) {
  return (s || '')
    .replace(/<\/?thinking>/gi, '')
    .replace(/^\s*["'「『]|["'」』]\s*$/g, '')
    .trim();
}
