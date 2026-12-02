// Utility functions for dates
import { format, isToday, isTomorrow, isYesterday } from 'date-fns'
import { es } from 'date-fns/locale'

// Acepta Timestamp de Firestore, el objeto serializado de la caché offline,
// Date, número o cadena. Devuelve null si no es una fecha válida.
const toDateValue = (dateTime) => {
  if (!dateTime) return null
  if (typeof dateTime?.toDate === 'function') return dateTime.toDate()
  if (typeof dateTime === 'object' && Number.isFinite(dateTime.seconds)) {
    return new Date(dateTime.seconds * 1000 + Math.floor((dateTime.nanoseconds || 0) / 1000000))
  }
  const date = new Date(dateTime)
  return Number.isNaN(date.getTime()) ? null : date
}

export const formatDateTime = (dateTime) => {
  const date = toDateValue(dateTime)
  if (!date) return ''
  if (isToday(date)) return `Hoy, ${format(date, 'HH:mm')}`
  if (isTomorrow(date)) return `Mañana, ${format(date, 'HH:mm')}`
  if (isYesterday(date)) return `Ayer, ${format(date, 'HH:mm')}`
  return format(date, "d MMM, HH:mm", { locale: es })
}

// Hora compacta para las tarjetas: relativa si es reciente y absoluta si no.
export const formatMessageTime = (dateTime) => {
  const date = toDateValue(dateTime)
  if (!date) return ''
  const elapsedMinutes = Math.floor((Date.now() - date.getTime()) / 60000)
  if (elapsedMinutes < 0) return format(date, 'HH:mm')
  if (elapsedMinutes < 1) return 'Ahora'
  if (elapsedMinutes < 60) return `hace ${elapsedMinutes} min`
  if (isToday(date)) return `Hoy, ${format(date, 'HH:mm')}`
  if (isYesterday(date)) return `Ayer, ${format(date, 'HH:mm')}`
  const sameYear = date.getFullYear() === new Date().getFullYear()
  return format(date, sameYear ? "d MMM, HH:mm" : "d MMM yyyy, HH:mm", { locale: es })
}

export const formatDate = (dateTime) => {
  const date = toDateValue(dateTime)
  if (!date) return ''
  return format(date, "d 'de' MMMM yyyy", { locale: es })
}

export const formatTime = (dateTime) => {
  const date = toDateValue(dateTime)
  if (!date) return ''
  return format(date, 'HH:mm')
}

export const toInputDateTime = (dateTime) => {
  const date = toDateValue(dateTime)
  if (!date) return ''
  return format(date, "yyyy-MM-dd'T'HH:mm")
}

export const isOverdue = (dateTime) => {
  const date = toDateValue(dateTime)
  if (!date) return false
  return date < new Date()
}
