// The context is opened at 24 kHz. Send 80 ms packets, with no recording or file.
class CounterMicrophone extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Int16Array(1920);
    this.offset = 0;
  }
  process(inputs) {
    const samples = inputs[0]?.[0];
    if (samples) for (const sample of samples) {
      this.buffer[this.offset++] = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      if (this.offset === this.buffer.length) {
        this.port.postMessage(this.buffer.buffer, [this.buffer.buffer]);
        this.buffer = new Int16Array(1920);
        this.offset = 0;
      }
    }
    return true;
  }
}
registerProcessor('counter-microphone', CounterMicrophone);
