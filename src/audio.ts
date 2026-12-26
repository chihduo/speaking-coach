// Share a single audio context. Resume from a user gesture on mobile Safari.
let context: AudioContext | undefined
let worklet: Promise<void> | undefined
export async function audio() {
  context ??= new AudioContext()
  if (context.state !== 'running') await context.resume()
  return context
}
export const maxTime = 45
export type Recording = {
  snapshot: () => Promise<AudioBuffer>
  finish: () => Promise<AudioBuffer>
  cancel: () => void
}
export async function record(
  signal: AbortSignal,
  meter: (rms: number, time: number) => void,
  snapshots = false,
): Promise<Recording> {
  const ctx = await audio()
  if (!navigator.mediaDevices?.getUserMedia)
    throw new Error('Recording needs HTTPS or localhost. You can also upload an audio file.')
  const nativeRecorder = location.protocol === 'file:' || !ctx.audioWorklet
  if (!nativeRecorder) {
    worklet ??= ctx.audioWorklet.addModule('/mic.js').catch((error) => {
      worklet = undefined
      throw error
    })
    await worklet
  }
  signal.throwIfAborted()
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      channelCount: 1,
      autoGainControl: false,
      echoCancellation: true,
      noiseSuppression: true,
    },
  })
  const stopTracks = () => stream.getTracks().forEach((t) => t.stop())
  if (signal.aborted) {
    stopTracks()
    signal.throwIfAborted()
  }
  try {
    const input = ctx.createMediaStreamSource(stream)
    if (nativeRecorder) {
      // File origins support the native recorder even in browsers that cannot
      // import an AudioWorklet module from a local file.
      const recorder = new MediaRecorder(stream)
      const analyser = ctx.createAnalyser()
      input.connect(analyser)
      const samples = new Float32Array(analyser.fftSize)
      const chunks: Blob[] = []
      recorder.ondataavailable = (e) => chunks.push(e.data)
      // With smart stopping, make partial audio available without finalizing the take.
      if (snapshots) recorder.start(120)
      else recorder.start()
      const snapshot = async () => ctx.decodeAudioData(await new Blob(chunks).arrayBuffer())
      const started = ctx.currentTime
      const interval = window.setInterval(() => {
        analyser.getFloatTimeDomainData(samples)
        meter(
          Math.sqrt(samples.reduce((sum, x) => sum + x * x, 0) / samples.length),
          ctx.currentTime - started,
        )
      }, 50)
      function cancelNative() {
        window.clearInterval(interval)
        if (recorder.state !== 'inactive') recorder.stop()
        stopTracks()
        input.disconnect()
        signal.removeEventListener('abort', cancelNative)
      }
      signal.addEventListener('abort', cancelNative)
      return {
        cancel: cancelNative,
        snapshot,
        async finish() {
          if (recorder.state !== 'inactive') {
            await new Promise<void>((resolve) => {
              recorder.onstop = () => resolve()
              cancelNative()
            })
          } else cancelNative()
          return snapshot()
        },
      }
    }
    const node = new AudioWorkletNode(ctx, 'capture')
    const chunks: Float32Array[] = []
    let length = 0,
      flush: (() => void) | undefined
    node.port.onmessage = ({ data }) => {
      if (!data) {
        flush?.()
        return
      }
      if (length >= ctx.sampleRate * maxTime) return
      const chunk: Float32Array = data.subarray(0, ctx.sampleRate * maxTime - length)
      chunks.push(chunk)
      length += chunk.length
      const power = chunk.reduce((sum, v) => sum + v * v, 0)
      meter(Math.sqrt(power / chunk.length), length / ctx.sampleRate)
    }
    // The processor has silent output. Never monitor the microphone on speakers.
    input.connect(node).connect(ctx.destination)
    function cancel() {
      stopTracks()
      node.port.close()
      node.disconnect()
      input.disconnect()
      signal.removeEventListener('abort', cancel)
    }
    signal.addEventListener('abort', cancel)
    async function snapshot() {
      if (length < ctx.sampleRate * 0.2)
        throw new Error('Record a little more of the sentence and try again.')
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
      const pcm = buffer.getChannelData(0)
      let pos = 0
      for (const samples of chunks) {
        pcm.set(samples, pos)
        pos += samples.length
      }
      return buffer
    }
    return {
      cancel,
      snapshot,
      async finish() {
        await new Promise<void>((resolve) => {
          flush = resolve
          node.port.postMessage('flush')
          setTimeout(resolve, 180)
        })
        cancel()
        return snapshot()
      },
    }
  } catch (error) {
    stopTracks()
    throw error
  }
}

export async function encode(buffer: AudioBuffer) {
  if (buffer.duration > maxTime + 0.25) throw new Error('Choose a recording of 45 seconds or less.')
  const offline = new OfflineAudioContext(
    1,
    Math.floor(16000 * Math.min(maxTime, buffer.duration)),
    16000,
  )
  const src = offline.createBufferSource()
  src.buffer = buffer
  src.connect(offline.destination)
  src.start()
  const pcm = (await offline.startRendering()).getChannelData(0)
  const bytes = new Uint8Array(pcm.length * 2)
  const view = new DataView(bytes.buffer)
  for (let i = 0; i < pcm.length; i++)
    view.setInt16(i * 2, Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32768))), true)
  return pcm64(bytes)
}

export function pcm64(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192)
    binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary)
}

export function audioError(e: unknown) {
  if (e instanceof DOMException) {
    if (e.name === 'NotAllowedError')
      return 'Allow microphone access in the site settings, then press Record again.'
    if (e.name === 'NotFoundError') return 'No microphone found. Connect one or upload a recording.'
    if (e.name === 'EncodingError') return 'This audio file didn’t open. Try a WAV or MP3 file.'
    if (e.name === 'NotReadableError')
      return 'Microphone unavailable. Close any other recording apps and try again.'
  }
  return e instanceof Error ? e.message : 'Please try again.'
}
