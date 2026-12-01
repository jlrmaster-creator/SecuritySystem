import { pipeline } from '@huggingface/transformers'

// Reconocimiento de voz local: el audio nunca se envía a ningún servidor.
// El modelo se descarga una sola vez y queda en la caché del navegador.
let transcriberPromise = null

const getTranscriber = (onStatus) => {
  if (!transcriberPromise) {
    transcriberPromise = pipeline(
      'automatic-speech-recognition',
      'Xenova/whisper-tiny',
      {
        device: 'wasm',
        dtype: 'q8',
        progress_callback: (event) => {
          if (event.status === 'progress' && Number.isFinite(event.progress)) {
            onStatus(`Descargando modelo local… ${Math.round(event.progress)}%`)
          }
        }
      }
    )
  }
  return transcriberPromise
}

const decodeTo16kMono = async (blob) => {
  const arrayBuffer = await blob.arrayBuffer()
  const AudioContextClass = window.AudioContext || window.webkitAudioContext
  if (!AudioContextClass) throw new Error('Tu navegador no puede decodificar audio')
  const context = new AudioContextClass({ sampleRate: 16000 })
  try {
    const decoded = await context.decodeAudioData(arrayBuffer)
    return decoded.getChannelData(0).slice()
  } finally {
    await context.close()
  }
}

// Inicia la captura. Devuelve un control con `stop()` (transcribe) y
// `cancel()` (descarta la grabación sin cargar el modelo).
export const startDictation = async (onStatus = () => {}) => {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('Este navegador no permite grabar audio desde el micrófono')
  }

  const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
  const recorder = new MediaRecorder(stream)
  const chunks = []
  let finished = false
  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) chunks.push(event.data)
  }

  const release = () => stream.getTracks().forEach(track => track.stop())

  return {
    stop: () => new Promise((resolve, reject) => {
      if (finished) return reject(new Error('La grabación ya se ha detenido'))
      finished = true
      recorder.onstop = async () => {
        try {
          release()
          onStatus('Preparando audio…')
          const blob = new Blob(chunks, { type: recorder.mimeType || 'audio/webm' })
          if (blob.size === 0) throw new Error('No se capturó audio')
          const audio = await decodeTo16kMono(blob)
          onStatus('Cargando modelo de voz local…')
          const transcriber = await getTranscriber(onStatus)
          onStatus('Transcribiendo en el dispositivo…')
          const result = await transcriber(audio, {
            language: 'spanish',
            task: 'transcribe'
          })
          resolve((result?.text || '').trim())
        } catch (error) {
          release()
          reject(error)
        }
      }
      recorder.stop()
    }),
    cancel: () => {
      if (finished) return
      finished = true
      recorder.onstop = null
      if (recorder.state !== 'inactive') recorder.stop()
      release()
    }
  }
}
