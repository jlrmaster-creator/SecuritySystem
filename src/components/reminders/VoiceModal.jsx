import { useEffect, useRef, useState } from 'react'
import { startDictation } from '../../services/speechService'
import { parseVoiceText } from '../../utils/voiceUtils'
import Modal from '../shared/Modal'

// Dictado local (Whisper en WebAssembly). `mode="text"` devuelve el texto tal
// cual; `mode="reminder"` interpreta también fecha/hora para crear recordatorios.
export default function VoiceModal({ open, onClose, onResult, mode = 'text' }) {
  const [status, setStatus] = useState('Solicitando micrófono…')
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const controllerRef = useRef(null)
  const activeRef = useRef(false)

  useEffect(() => {
    if (!open) {
      controllerRef.current?.cancel()
      controllerRef.current = null
      activeRef.current = false
      setListening(false)
      setBusy(false)
      setStatus('Solicitando micrófono…')
      return undefined
    }

    let cancelled = false
    activeRef.current = true
    setListening(true)
    setBusy(false)
    setStatus('Solicitando micrófono…')

    startDictation(setStatus)
      .then((controller) => {
        if (cancelled) {
          controller.cancel()
          return
        }
        controllerRef.current = controller
        setStatus('Escuchando… pulsa «Terminar» cuando acabes')
      })
      .catch((error) => {
        if (cancelled) return
        setListening(false)
        setStatus(error.message || 'No se pudo acceder al micrófono')
      })

    return () => {
      cancelled = true
      activeRef.current = false
      controllerRef.current?.cancel()
      controllerRef.current = null
    }
  }, [open])

  const handleStop = async () => {
    const controller = controllerRef.current
    if (!controller || busy) return
    setBusy(true)
    setListening(false)
    setStatus('Transcribiendo en el dispositivo…')
    try {
      const transcript = await controller.stop()
      if (!activeRef.current) return
      if (!transcript) {
        setStatus('No se detectó voz. Inténtalo de nuevo.')
        setBusy(false)
        return
      }
      const result = mode === 'reminder' ? (parseVoiceText(transcript) || { title: transcript }) : transcript
      onResult(result)
      onClose()
    } catch (error) {
      if (!activeRef.current) return
      setStatus(error.message || 'No se pudo transcribir el audio')
      setBusy(false)
    }
  }

  return (
    <Modal open={open} onClose={onClose}>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 24, padding: '16px 0' }}>
        <div style={{
          width: 80, height: 80, borderRadius: '50%',
          background: listening
            ? 'radial-gradient(circle, rgba(124,58,237,0.3) 0%, rgba(124,58,237,0.1) 70%)'
            : 'rgba(255,255,255,0.05)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          transition: 'all 0.3s',
          animation: listening ? 'pulse 1.2s ease-in-out infinite' : 'none'
        }}>
          <svg width="36" height="36" viewBox="0 0 24 24" fill="none"
            stroke={listening ? 'var(--primary)' : 'var(--text-muted)'}
            strokeWidth="1.5" strokeLinecap="round"
          >
            <path d="M12 2a3 3 0 00-3 3v7a3 3 0 006 0V5a3 3 0 00-3-3z"/>
            <path d="M19 10v2a7 7 0 01-14 0v-2M12 19v3M8 22h8"/>
          </svg>
        </div>

        <p style={{ color: 'var(--text-secondary)', textAlign: 'center', fontSize: '0.9rem', minHeight: 24 }}>
          {status}
        </p>

        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
          El audio se procesa en tu dispositivo. La primera vez se descarga el modelo (~40 MB).
        </p>

        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>Cancelar</button>
          <button
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={handleStop}
            disabled={!controllerRef.current || busy}
          >
            {busy ? 'Procesando…' : 'Terminar y transcribir'}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes pulse {
          0%, 100% { transform: scale(1); opacity: 0.8; }
          50% { transform: scale(1.08); opacity: 1; }
        }
      `}</style>
    </Modal>
  )
}
