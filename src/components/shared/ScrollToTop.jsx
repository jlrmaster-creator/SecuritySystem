import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'

// Al cambiar de pestaña, vuelve al principio de la página. Antes cada página
// tenía su propio contenedor de scroll y empezaba arriba por defecto; ahora
// el scroll es el del documento y hay que reiniciarlo en cada navegación.
export default function ScrollToTop() {
  const { pathname } = useLocation()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [pathname])

  return null
}
