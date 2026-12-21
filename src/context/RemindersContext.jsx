import { createContext, useContext, useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthContext'
import {
  subscribeToMyReminders,
  subscribeToMyReceivedShares,
  subscribeToMySentShares
} from '../services/remindersService'

const RemindersContext = createContext(null)

export const RemindersProvider = ({ children }) => {
  const { user } = useAuth()
  const [reminders, setReminders] = useState([])
  const [sentShares, setSentShares] = useState([])
  const [receivedShares, setReceivedShares] = useState([])
  const cacheKey = user ? `securitysystem-cached-messages-${user.uid}` : null
  const lastUid = useRef(null)
  const removedIdsRef = useRef(new Set())

  // Si la sesión se cierra (botón, inactividad o expiración), vacía también
  // la memoria y la caché del último usuario para no mostrar mensajes ya borrados.
  useEffect(() => {
    if (user) {
      if (lastUid.current && lastUid.current !== user.uid) {
        removedIdsRef.current.clear()
      }
      lastUid.current = user.uid
      return
    }
    if (lastUid.current) {
      try { localStorage.removeItem(`securitysystem-cached-messages-${lastUid.current}`) } catch {}
      lastUid.current = null
    }
    removedIdsRef.current.clear()
    setReminders([])
    setSentShares([])
    setReceivedShares([])
  }, [user])

  useEffect(() => {
    if (!user) return
    const cached = localStorage.getItem(cacheKey)
    if (cached) {
      try {
        const parsed = JSON.parse(cached)
        setReminders(Array.isArray(parsed)
          ? parsed.filter(item => !removedIdsRef.current.has(item.id))
          : [])
      } catch { localStorage.removeItem(cacheKey) }
    }
    const updateReminders = next => {
      const filtered = removedIdsRef.current.size
        ? next.filter(item => !removedIdsRef.current.has(item.id))
        : next
      setReminders(filtered)
      try {
        localStorage.setItem(cacheKey, JSON.stringify(filtered))
      } catch (error) {
        console.warn('No se pudo guardar la caché offline de mensajes', error)
      }
    }
    const unsub1 = subscribeToMyReminders(user.uid, updateReminders)
    const unsub2 = subscribeToMySentShares(user.uid, setSentShares)
    const unsub3 = subscribeToMyReceivedShares(user.uid, setReceivedShares)
    return () => { unsub1(); unsub2(); unsub3() }
  }, [user, cacheKey])

  const pendingCount = reminders.filter(r => r.isShared && r.status === 'pending').length

  // Quita de la lista y de la caché local los mensajes que acaban de borrarse,
  // para que no vuelvan a aparecer al recargar ni por snapshots en vuelo.
  const removeReminders = (ids) => {
    if (!user || !cacheKey || !ids?.length) return
    ids.filter(Boolean).forEach(id => removedIdsRef.current.add(id))
    const removed = new Set(ids)
    setReminders(current => {
      const next = current.filter(item => !removed.has(item.id))
      try { localStorage.setItem(cacheKey, JSON.stringify(next)) } catch {}
      return next
    })
  }

  return (
    <RemindersContext.Provider value={{ reminders, sentShares, receivedShares, pendingCount, removeReminders }}>
      {children}
    </RemindersContext.Provider>
  )
}

export const useReminders = () => {
  const ctx = useContext(RemindersContext)
  if (!ctx) throw new Error('useReminders must be used within RemindersProvider')
  return ctx
}
