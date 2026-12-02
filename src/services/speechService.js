// Dictado con el reconocimiento de voz del sistema (Web Speech API), el mismo
// enfoque que speech_to_text usa en navegador. No se descarga ningún modelo y
// los resultados parciales aparecen mientras se habla. El dictado es siempre
// opcional: se puede escribir con el teclado.

export const unavailableMessage =
  'Este navegador no ofrece dictado por voz. Puedes escribir el texto con el teclado.'

export const privacyNote =
  'El dictado usa el servicio de voz del sistema y puede enviar el audio a sus servidores. Si lo prefieres, escribe con el teclado.'

const normalizeLocale = (locale) => (locale || '').replace('_', '-').toLowerCase()

// El repo de referencia fuerza el español; aquí hacemos lo mismo, eligiendo
// la variante del dispositivo cuando esté disponible.
const resolveSpanishLocale = () => {
  const languages = (navigator.languages?.length ? navigator.languages : [navigator.language])
    .map(normalizeLocale)
  const spanish = languages.find((locale) => locale === 'es' || locale.startsWith('es-'))
  return spanish || 'es-ES'
}

export const messageForError = (error) => {
  switch (error?.error || error?.errorMsg) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'No hay permiso para usar el micrófono. Puedes activarlo en los ajustes del navegador o escribir el texto.'
    case 'no-speech':
    case 'audio-capture':
      return 'No se ha entendido el audio o no se ha podido acceder al micrófono. Puedes intentarlo otra vez o escribir el texto.'
    case 'network':
      return 'El servicio de voz no tiene conexión en este momento. Puedes escribir el texto con el teclado.'
    case 'aborted':
      return 'El dictado se ha detenido. Puedes intentarlo otra vez o escribir el texto.'
    case 'language-not-supported':
    case 'bad-grammar':
      return 'El dictado en español no está disponible en este navegador. Puedes escribir el texto con el teclado.'
    default:
      return 'No se ha podido dictar. Puedes intentarlo otra vez o escribir el texto.'
  }
}

// Los resultados parciales llegan como la frase completa de la sesión, igual
// que en DictationService.appendText del proyecto de referencia.
export const appendText = (base, words) => {
  const dictated = (words || '').trim()
  if (!dictated) return base || ''
  if (!(base || '').trim()) return dictated
  const separator = /\s$/.test(base) ? '' : ' '
  return `${base}${separator}${dictated}`
}

// Devuelve un control con `stop()` (termina y entrega el texto) y `cancel()`
// (descarta la sesión). `onPartial` recibe lo reconocido hasta el momento.
export const startDictation = async (onStatus = () => {}, handlers = {}) => {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
  if (!Recognition) throw new Error(unavailableMessage)

  const recognition = new Recognition()
  recognition.continuous = true
  recognition.interimResults = true
  recognition.maxAlternatives = 1
  recognition.lang = resolveSpanishLocale()

  let finalText = ''
  let interimText = ''
  let stopping = false
  let cancelled = false
  let fatalError = null
  let resolveStop = null
  let stopTimer = null

  const currentText = () => appendText(finalText, interimText)

  recognition.onstart = () => {
    handlers.onListeningChanged?.(true)
    onStatus('Escuchando… Habla con calma. Pulsa «Terminar» cuando acabes.')
  }

  recognition.onresult = (event) => {
    let interim = ''
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index]
      const words = result[0]?.transcript || ''
      if (result.isFinal) finalText = appendText(finalText, words)
      else interim += words
    }
    interimText = interim.trim()
    handlers.onPartial?.(currentText())
  }

  recognition.onerror = (event) => {
    // "no-speech" y "aborted" se resuelven en onend sin cortar la sesión.
    if (event.error === 'no-speech' || event.error === 'aborted') return
    fatalError = event.error
    const message = messageForError(event)
    handlers.onError?.(event)
    onStatus(message)
  }

  recognition.onend = () => {
    handlers.onListeningChanged?.(false)
    if (stopping || cancelled || fatalError) {
      if (resolveStop) {
        const resolve = resolveStop
        resolveStop = null
        clearTimeout(stopTimer)
        resolve(finalText.trim())
      }
      return
    }
    // El navegador puede dar la sesión por terminada tras un silencio; la
    // reiniciamos para seguir escuchando hasta que la persona pulse Terminar.
    interimText = ''
    handlers.onPartial?.(currentText())
    try {
      recognition.start()
    } catch {
      // El navegador ya está reiniciando; no hacemos nada.
    }
  }

  try {
    recognition.start()
  } catch (error) {
    throw new Error(messageForError({ error: error?.name || 'unknown' }))
  }

  return {
    stop: () => new Promise((resolve) => {
      if (cancelled || resolveStop) {
        resolve(finalText.trim())
        return
      }
      stopping = true
      resolveStop = resolve
      stopTimer = setTimeout(() => {
        if (!resolveStop) return
        const finish = resolveStop
        resolveStop = null
        finish(finalText.trim())
      }, 1500)
      try {
        recognition.stop()
      } catch {
        const finish = resolveStop
        resolveStop = null
        clearTimeout(stopTimer)
        finish(finalText.trim())
      }
    }),
    cancel: () => {
      if (cancelled) return
      cancelled = true
      stopping = true
      handlers.onListeningChanged?.(false)
      recognition.onresult = null
      recognition.onerror = null
      recognition.onend = null
      try {
        recognition.abort()
      } catch {
        // Ya estaba detenido.
      }
      clearTimeout(stopTimer)
      if (resolveStop) {
        const resolve = resolveStop
        resolveStop = null
        resolve('')
      }
    }
  }
}
