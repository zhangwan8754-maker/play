/**
 * 把连续的音频流切成"一句一句"，交给识别接口。
 *
 * 流程：
 *   输入 (标签页采样率, 通常 48kHz)
 *     → 盒式低通 + 重采样到 16kHz
 *     → 切成 20ms 的帧，逐帧算 RMS
 *     → 用自适应噪声底 + 阈值做简易 VAD
 *     → 静音超过 silenceSec 就断句；超过 maxSegmentSec 就在最近的低能量点强制断
 */

const TARGET_RATE = 16000;
const FRAME = 320;            // 20ms @16k
const FRAME_SEC = FRAME / TARGET_RATE;

export class Segmenter {
  constructor({ inRate, maxSegmentSec, silenceSec, minSegmentSec, sensitivity, onSegment, onLevel }) {
    this.inRate = inRate;
    this.ratio = inRate / TARGET_RATE;
    this.maxFrames = Math.round((maxSegmentSec ?? 12) / FRAME_SEC);
    this.silenceFrames = Math.round((silenceSec ?? 0.55) / FRAME_SEC);
    this.minFrames = Math.round((minSegmentSec ?? 0.7) / FRAME_SEC);
    this.sensitivity = sensitivity ?? 1.0;
    this.onSegment = onSegment;
    this.onLevel = onLevel;

    this.prerollFrames = Math.round(0.35 / FRAME_SEC);
    this.tailKeepFrames = Math.round(0.2 / FRAME_SEC);
    this.triggerFrames = 3;

    // 重采样状态
    this.carry = new Float32Array(0);
    this.pos = 0;

    // 组帧状态
    this.frameBuf = new Float32Array(FRAME);
    this.frameFill = 0;

    // VAD 状态
    this.noise = 0.004;
    this.active = false;
    this.speechRun = 0;
    this.silenceRun = 0;

    this.frameIndex = 0;        // 全局帧计数，用来算时间戳
    this.segFrames = [];        // 当前句子的帧
    this.segRms = [];
    this.segStartIndex = 0;
    this.preroll = [];          // 静默时保留的前导音，避免吃掉句首
  }

  get elapsedSec() {
    return this.frameIndex * FRAME_SEC;
  }

  /** 输入一批原采样率的 Float32 PCM。 */
  push(input) {
    const resampled = this.#resample(input);
    let i = 0;
    while (i < resampled.length) {
      const take = Math.min(FRAME - this.frameFill, resampled.length - i);
      this.frameBuf.set(resampled.subarray(i, i + take), this.frameFill);
      this.frameFill += take;
      i += take;
      if (this.frameFill === FRAME) {
        this.#onFrame(this.frameBuf.slice(0));
        this.frameFill = 0;
      }
    }
  }

  /** 停止采集时调用，把还没断句的内容交出去。 */
  flush() {
    if (this.active) this.#close(this.segFrames.length);
    this.active = false;
    this.segFrames = [];
    this.segRms = [];
  }

  #resample(buf) {
    let src;
    if (this.carry.length) {
      src = new Float32Array(this.carry.length + buf.length);
      src.set(this.carry);
      src.set(buf, this.carry.length);
    } else {
      src = buf;
    }

    const out = [];
    let pos = this.pos;
    const r = this.ratio;
    while (pos + r <= src.length) {
      const start = Math.floor(pos);
      const end = Math.max(start + 1, Math.floor(pos + r));
      let sum = 0;
      let n = 0;
      for (let i = start; i < end && i < src.length; i++) {
        sum += src[i];
        n++;
      }
      out.push(n ? sum / n : 0);
      pos += r;
    }

    const consumed = Math.floor(pos);
    this.carry = src.slice(consumed);
    this.pos = pos - consumed;
    return Float32Array.from(out);
  }

  #onFrame(frame) {
    let sum = 0;
    for (let i = 0; i < frame.length; i++) sum += frame[i] * frame[i];
    const rms = Math.sqrt(sum / frame.length);
    this.frameIndex++;

    // 自适应噪声底：安静时跟得快，有声时几乎不动
    if (rms < this.noise) this.noise = this.noise * 0.9 + rms * 0.1;
    else this.noise = this.noise * 0.997 + rms * 0.003;

    const threshold = Math.max(this.noise * 2.8, 0.005) / this.sensitivity;
    const loud = rms > threshold;

    if (this.onLevel) this.onLevel(rms, threshold);

    if (!this.active) {
      this.preroll.push(frame);
      if (this.preroll.length > this.prerollFrames) this.preroll.shift();

      this.speechRun = loud ? this.speechRun + 1 : 0;
      if (this.speechRun >= this.triggerFrames) {
        this.active = true;
        this.silenceRun = 0;
        this.segFrames = this.preroll.slice();
        this.segRms = new Array(this.segFrames.length).fill(this.noise);
        this.segStartIndex = this.frameIndex - this.segFrames.length;
        this.preroll = [];
      }
      return;
    }

    this.segFrames.push(frame);
    this.segRms.push(rms);
    this.silenceRun = loud ? 0 : this.silenceRun + 1;

    if (this.silenceRun >= this.silenceFrames) {
      this.#close(this.segFrames.length - this.silenceRun + this.tailKeepFrames);
      this.active = false;
      this.speechRun = 0;
      this.preroll = [];
      return;
    }

    if (this.segFrames.length >= this.maxFrames) {
      // 强制断句：在最后 2 秒里找能量最低的一帧，尽量不切在词中间
      const window = Math.round(2 / FRAME_SEC);
      const from = Math.max(this.minFrames, this.segFrames.length - window);
      let cut = this.segFrames.length;
      let best = Infinity;
      for (let i = from; i < this.segFrames.length; i++) {
        if (this.segRms[i] < best) {
          best = this.segRms[i];
          cut = i;
        }
      }
      const rest = this.segFrames.slice(cut);
      const restRms = this.segRms.slice(cut);
      this.#close(cut);
      // 剩下的继续当作同一段话的延续
      this.segFrames = rest;
      this.segRms = restRms;
      this.segStartIndex = this.frameIndex - rest.length;
      this.silenceRun = 0;
    }
  }

  #close(cutFrames) {
    const count = Math.min(Math.max(cutFrames, 0), this.segFrames.length);
    if (count < this.minFrames) return;

    const samples = new Float32Array(count * FRAME);
    for (let i = 0; i < count; i++) samples.set(this.segFrames[i], i * FRAME);

    const t0 = this.segStartIndex * FRAME_SEC;
    const t1 = t0 + count * FRAME_SEC;

    let peak = 0;
    for (let i = 0; i < count; i++) peak = Math.max(peak, this.segRms[i]);
    // 全是底噪的片段直接丢掉，省钱也省得刷屏
    if (peak < Math.max(this.noise * 2, 0.004)) return;

    this.onSegment({ samples, sampleRate: TARGET_RATE, t0, t1 });
  }
}

export { TARGET_RATE, FRAME_SEC };
