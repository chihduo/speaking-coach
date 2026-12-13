// Transfer short blocks instead of emitting messages on every render quantum.
class Capture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.data = new Float32Array(2048)
    this.offset = 0
    this.port.onmessage = () => {
      if (this.offset) this.port.postMessage(this.data.slice(0, this.offset))
      this.port.postMessage(null)
    }
  }
  process(inputs) {
    const channel = inputs[0]?.[0]
    if (!channel) return true
    for (const value of channel) {
      this.data[this.offset++] = value
      if (this.offset === this.data.length) {
        this.port.postMessage(this.data)
        this.offset = 0
      }
    }
    return true
  }
}
registerProcessor('capture', Capture)
