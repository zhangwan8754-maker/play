/**
 * 在音频线程上把标签页的声音混成单声道，攒够一批再丢给主线程。
 * 直接每 128 帧 postMessage 一次会太频繁，这里攒到 4096 帧（48kHz 下约 85ms）。
 */
class PCMCollector extends AudioWorkletProcessor {
  constructor() {
    super();
    this.size = 4096;
    this.buf = new Float32Array(this.size);
    this.n = 0;
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0 || !input[0]) return true;

    const channels = input.length;
    const len = input[0].length;
    for (let i = 0; i < len; i++) {
      let s = 0;
      for (let c = 0; c < channels; c++) s += input[c][i];
      this.buf[this.n++] = s / channels;
      if (this.n === this.size) {
        const out = this.buf.slice(0);
        this.port.postMessage(out, [out.buffer]);
        this.n = 0;
      }
    }
    return true;
  }
}

registerProcessor('pcm-collector', PCMCollector);
