import { useEffect } from 'react'

// Bloquea el scroll de la página mientras el modal está abierto. Se aplica a
// <html> y <body> porque el documento es el único contenedor de scroll; en
// iOS `body { overflow: hidden }` por sí solo no siempre detiene el gesto.
// Al cerrar se restauran los valores previos (no se fuerza `''`, que podría
// pisar estilos de otro componente).
export default function Modal({ open, onClose, title, children }) {
  useEffect(() => {
    if (!open) return undefined
    const { body, documentElement } = document
    const previousBodyOverflow = body.style.overflow
    const previousHtmlOverflow = documentElement.style.overflow
    body.style.overflow = 'hidden'
    documentElement.style.overflow = 'hidden'
    return () => {
      body.style.overflow = previousBodyOverflow
      documentElement.style.overflow = previousHtmlOverflow
    }
  }, [open])

  if (!open) return null

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal-sheet" onClick={e => e.stopPropagation()}>
        <div className="modal-handle" />
        {title && <h2 className="modal-title">{title}</h2>}
        {children}
      </div>
    </div>
  )
}
