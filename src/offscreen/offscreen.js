/**
 * 离屏文档：真正干活的地方。
 *
 *   tabCapture 拿到的音频流
 *     → AudioContext（同时接回扬声器，否则页面会静音）
 *     → AudioWorklet 收 PCM
 *     → Segmenter 断句
 *     → 识别队列（串行，保证字幕顺序）
 *     → 翻译队列（串行，带上文）
 *     → 发回 service worker
 */

import { Segmenter } from './segmenter.js';
import { AsrClient } from './asr.js';
import { createTranslator } from './translate.js';
import { asrPrompt } from '../common/glossary.js';

let stream = null;
let audioCtx = null;
let workletNode = null;
let sourceNode = null;
let segmenter = null;
let asr = null;
let translator = null;
let settings = null;

let running = false;
let seq = 0;
let asrQueue = Promise.resolve();
let translateQueue = Promise.resolve();
let recentEnglish = [];   // 给 Whisper 当 prompt
let recentChinese = [];   // 给翻译当上文
let pending = 0;
let levelThrottle = 0;

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  if (msg?.target !== 'offscreen') return;
  if (msg.type === 'start') {
    start(msg.streamId, msg.settings)
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: describe(err) }));
    return true;
  }
  if (msg.type === 'stop') {
    stop().then(() => sendResponse({ ok: true }));
    return true;
  }
  if (msg.type === 'ping') {
    sendResponse({ ok: true, running });
    return true;
  }
});

function send(type, payload) {
  chrome.runtime.sendMessage({ from: 'offscreen', type, ...payload }).catch(() => {});
}

async function start(streamId, s) {
  if (running) await stop();
  settings = s;

  asr = new AsrClient(s);
  const asrErr = asr.validate();
  if (asrErr) throw new Error(asrErr);

  translator = createTranslator(s);
  const trErr = translator.validate();
  if (trErr) throw new Error(trErr);

  stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      mandatory: {
        chromeMediaSource: 'tab',
        chromeMediaSourceId: streamId,
      },
    },
  });

  audioCtx = new AudioContext();
  await audioCtx.audioWorklet.addModule(chrome.runtime.getURL('src/offscreen/pcm-worklet.js'));

  sourceNode = audioCtx.createMediaStreamSource(stream);
  workletNode = new AudioWorkletNode(audioCtx, 'pcm-collector');

  // 关键：把声音接回输出，否则捕获期间标签页会变哑巴
  sourceNode.connect(audioCtx.destination);
  sourceNode.connect(workletNode);
  // worklet 不产生输出，但连上 destination 才能保证它持续被调度
  workletNode.connect(audioCtx.destination);

  segmenter = new Segmenter({
    inRate: audioCtx.sampleRate,
    maxSegmentSec: s.maxSegmentSec,
    silenceSec: s.silenceSec,
    minSegmentSec: s.minSegmentSec,
    sensitivity: s.sensitivity,
    onSegment: handleSegment,
    onLevel: handleLevel,
  });

  workletNode.port.onmessage = (e) => {
    if (!running) return;
    segmenter.push(new Float32Array(e.data));
  };

  // 用户直接在页面上停掉共享时，也要收尾
  for (const track of stream.getTracks()) {
    track.addEventListener('ended', () => {
      if (running) stop().then(() => send('stopped', { reason: '音频采集被浏览器结束' }));
    });
  }

  seq = 0;
  pending = 0;
  recentEnglish = [];
  recentChinese = [];
  asrQueue = Promise.resolve();
  translateQueue = Promise.resolve();
  running = true;
  send('started', { sampleRate: audioCtx.sampleRate });
  keepAlive();
}

async function stop() {
  running = false;
  try { segmenter?.flush(); } catch { /* 收尾失败无所谓 */ }
  try { workletNode?.port && (workletNode.port.onmessage = null); } catch { /* noop */ }
  try { workletNode?.disconnect(); } catch { /* noop */ }
  try { sourceNode?.disconnect(); } catch { /* noop */ }
  try { stream?.getTracks().forEach((t) => t.stop()); } catch { /* noop */ }
  try { await audioCtx?.close(); } catch { /* noop */ }
  stream = null;
  audioCtx = null;
  workletNode = null;
  sourceNode = null;
  segmenter = null;
}

function handleLevel(rms, threshold) {
  const now = Date.now();
  if (now - levelThrottle < 200) return;
  levelThrottle = now;
  send('level', { rms, threshold, pending });
}

function handleSegment(segment) {
  if (!running) return;
  const id = ++seq;
  pending++;
  send('queued', { id, pending });

  asrQueue = asrQueue.then(async () => {
    if (!running) { pending--; return; }
    let english = '';
    try {
      const prompt = `${asrPrompt(settings.customGlossary)}\n${recentEnglish.join(' ')}`.slice(-1000);
      english = await asr.transcribe(segment, prompt);
    } catch (err) {
      pending--;
      send('line', { id, t0: segment.t0, t1: segment.t1, en: '', zh: '', error: describe(err) });
      return;
    }

    if (!english) { pending--; send('dropped', { id, pending }); return; }

    recentEnglish.push(english);
    if (recentEnglish.length > 4) recentEnglish.shift();

    // 英文先上屏，中文随后补上，减少观感上的延迟
    send('line', { id, t0: segment.t0, t1: segment.t1, en: english, zh: '' });

    const context = recentChinese.slice(-3);
    translateQueue = translateQueue.then(async () => {
      if (!running) { pending--; return; }
      try {
        const zh = await translator.translate(english, context);
        if (zh) {
          recentChinese.push(zh);
          if (recentChinese.length > 6) recentChinese.shift();
        }
        send('translated', { id, zh });
      } catch (err) {
        send('translated', { id, zh: '', error: describe(err) });
      } finally {
        pending--;
        send('progress', { pending });
      }
    });
  });
}

/** 采集期间每 20 秒戳一下，防止 service worker 被回收。 */
function keepAlive() {
  const timer = setInterval(() => {
    if (!running) { clearInterval(timer); return; }
    send('heartbeat', {});
  }, 20000);
}

function describe(err) {
  if (!err) return '未知错误';
  if (err.name === 'NotAllowedError') return '浏览器拒绝了音频采集权限';
  return err.message || String(err);
}
