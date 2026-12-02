import { useEffect, useRef, useState } from 'react'
import {
  appendText,
  messageForError,
  privacyNote,
  startDictation,
  unavailableMessage
} from '../../services/speechService'
import { parseVoiceText } from '../../utils/voiceUtils'
import Modal from '../shared/Modal'

// Dictado con el servicio de voz del sistema (Web Speech API). `mode="text"`
// devuelve el texto tal cual; `mode="reminder"` interpreta también fecha/hora.
export default function VoiceModal({ open, onClose, onResult, mode = 'text', initialText = '' }) {
  const [status, setStatus] = useState('Solicitando micrófono…')
  const [transcript, setTranscript] = useState('')
  const [listening, setListening] = useState(false)
  const [busy, setBusy] = useState(false)
  const controllerRef = useRef(null)
  const activeRef = useRef(false)
  const baseRef = useRef(initialText)

  useEffect(() => {
    if (!open) {
      controllerRef.current?.cancel()
      controllerRef.current = null
      activeRef.current = false
      setListening(false)
      setBusy(false)
      setTranscript('')
      setStatus('Solicitando micrófono…')
      return undefined
    }

    let cancelled = false
    activeRef.current = true
    baseRef.current = initialText
    setTranscript('')
    setListening(false)
    setBusy(false)
    setStatus('Solicitando micrófono…')

    startDictation(setStatus, {
      onPartial: (words) => {
        if (!cancelled && activeRef.current) setTranscript(words)
      },
      onListeningChanged: (value) => {
        if (!cancelled && activeRef.current) setListening(value)
      },
      onError: (error) => {
        if (!cancelled && activeRef.current) {
          setStatus(messageForError(error))
          setListening(false)
          setBusy(false)
        }
      }
    })
      .then((controller) => {
        if (cancelled) {
          controller.cancel()
          return
        }
        controllerRef.current = controller
      })
      .catch((error) => {
        if (cancelled) return
        setStatus(error.message || unavailableMessage)
        setListening(false)
      })

    return () => {
      cancelled = true
      activeRef.current = false
      controllerRef.current?.cancel()
      controllerRef.current = null
    }
    // initialText se lee al abrir; cambiar el campo mientras se dicta no debe
    // reiniciar el micrófono.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleStop = async () => {
    const controller = controllerRef.current
    if (!controller || busy) return
    setBusy(true)
    setListening(false)
    try {
      const finalText = await controller.stop()
      if (!activeRef.current) return
      const dictated = finalText || transcript
      if (!dictated.trim()) {
        setStatus('No se ha entendido el audio. Puedes intentarlo otra vez o escribir el texto.')
        setBusy(false)
        return
      }
      const text = appendText(baseRef.current, dictated)
      const result = mode === 'reminder' ? (parseVoiceText(text) || { title: text }) : text
      onResult(result)
      onClose()
    } catch {
      if (!activeRef.current) return
      setStatus('No se ha podido dictar. Puedes intentarlo otra vez o escribir el texto.')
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

        {transcript && (
          <p style={{
            color: 'var(--text-primary)', textAlign: 'center', fontSize: '0.9rem',
            background: 'rgba(255,255,255,0.04)', borderRadius: 8, padding: 12,
            maxHeight: 120, overflowY: 'auto', width: '100%'
          }}>
            {transcript}
          </p>
        )}

        <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
          {privacyNote}
        </p>

        <div style={{ display: 'flex', gap: 8, width: '100%' }}>
          <button className="btn btn-ghost" style={{ flex: 1 }} onClick={onClose}>Cancelar</button>
          <button
            className="btn btn-primary"
            style={{ flex: 1 }}
            onClick={handleStop}
            disabled={!controllerRef.current || busy}
          >
            {busy ? 'Terminando…' : 'Terminar'}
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
