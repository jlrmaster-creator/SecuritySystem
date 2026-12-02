export const DEFAULT_MESSAGE_ICON = 'spark'

// Pocos iconos, muy distintos entre sí, para reconocer al autor de un vistazo.
export const MESSAGE_ICONS = [
  { id: 'spark', label: 'Chispa' },
  { id: 'bolt', label: 'Rayo' },
  { id: 'star', label: 'Estrella' },
  { id: 'heart', label: 'Corazón' },
  { id: 'shield', label: 'Escudo' },
  { id: 'moon', label: 'Luna' },
]

export const isValidMessageIcon = (id) =>
  MESSAGE_ICONS.some(icon => icon.id === id) ? id : DEFAULT_MESSAGE_ICON
