import { useMemo, useState } from 'react'
import { useReminders } from '../../context/RemindersContext'
import { EditIcon, DeleteIcon, ShareIcon, MessageIconGlyph } from '../shared/Icons'
import { isValidMessageIcon } from '../../utils/messageIcons'
import { formatDateTime } from '../../utils/dateUtils'
import Modal from '../shared/Modal'
import toast from 'react-hot-toast'

export default function ReminderDetail({ reminder, onEdit, onDelete, onRetract, onReply, canEdit = false, canDelete = false, canRetract = false, onClose, ownMessageIcon }) {
  const { sentShares } = useReminders()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const shares = useMemo(() =>
    !reminder.isShared
      ? sentShares.filter(s => s.originalReminderId === reminder.id)
      : [],
    [sentShares, reminder.id, reminder.isShared]
  )
  const handleDelete = () => setConfirmOpen(true)
  const iconId = isValidMessageIcon(reminder.messageIcon || (reminder.isShared ? '' : ownMessageIcon))
  const messageTime = formatDateTime(reminder.createdAt || reminder.updatedAt)

  const handleDeleteConfirm = async () => {
    setConfirmOpen(false)
    onDelete()
  }

  const handleRetractConfirm = () => {
    setConfirmOpen(false)
    onRetract?.()
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20, position: 'relative' }}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-label="Cerrar mensaje"
        title="Cerrar"
        onClick={onClose}
        style={{
          position: 'absolute',
          top: -10,
          right: -8,
          width: 34,
          height: 34,
          padding: 0,
          borderRadius: '50%',
          fontSize: '1.25rem',
          lineHeight: 1
        }}
      >
        ×
      </button>
      {/* Color + title */}
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
        <div style={{
          width: 52, height: 52, borderRadius: 14,
          background: reminder.isShared ? 'var(--teal)' : 'var(--violet)',
          color: '#fff', flexShrink: 0,
          display: 'flex', alignItems: 'center', justifyContent: 'center'
        }}>
          <MessageIconGlyph iconId={iconId} size={26} />
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <h2 style={{ fontSize: '1.15rem', marginBottom: 4 }}>{reminder.title}</h2>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            {reminder.isShared && <span className="badge badge-shared">Recibido</span>}
            {messageTime && (
              <span className="reminder-time">{messageTime}</span>
            )}
          </div>
        </div>
      </div>

      {/* Description */}
      {reminder.description && (
        <div style={{ background: 'var(--bg-card)', borderRadius: 'var(--radius-md)', padding: '12px 14px' }}>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', lineHeight: 1.6 }}>
            {reminder.description}
          </p>
        </div>
      )}


      {/* Shared info (received) */}
      {reminder.isShared && (
        <div style={{ background: 'rgba(247,37,133,0.08)', border: '1px solid rgba(247,37,133,0.2)', borderRadius: 'var(--radius-md)', padding: '12px 14px' }}>
          <p style={{ fontSize: '0.875rem', color: 'var(--pink)' }}>
            📨 Enviado por <strong>{reminder.sharedFromName || 'un contacto'}</strong>
          </p>
        </div>
      )}

      {/* Shared info (sent) */}
      {shares.length > 0 && (
        <div className="card" style={{ padding: '12px 14px', marginTop: '-8px' }}>
          <div className="form-label" style={{ marginBottom: 10 }}>Historial de envíos</div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {shares.map(s => (
              <div key={s.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.875rem' }}>
                <span style={{ color: 'var(--text-secondary)' }}>{s.toUserName || 'Usuario'}</span>
                <span style={{ 
                  fontWeight: 600,
                  fontSize: '0.8rem',
                  padding: '2px 8px',
                  borderRadius: '12px',
                  background: s.status === 'accepted' ? 'rgba(6,214,160,0.1)' : 
                              s.status === 'rejected' ? 'rgba(239,68,68,0.1)' : 'rgba(255,255,255,0.05)',
                  color: s.status === 'accepted' ? 'var(--teal)' : 
                         s.status === 'rejected' ? 'var(--red)' : 'var(--text-muted)' 
                }}>
                  {s.status === 'accepted' ? '✓ Aceptado' : 
                   s.status === 'rejected' ? '✗ Rechazado' : '⏳ Pendiente'}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Actions */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <div style={{ display: 'flex', gap: 8 }}>
          {canEdit && (
            <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={onEdit}>
              <EditIcon /> Editar
            </button>
          )}
          {onReply && (
            <button className="btn btn-secondary btn-sm" style={{ flex: 1 }} onClick={onReply}>
              Responder
            </button>
          )}
        </div>
        {canDelete && (
          <button className="btn btn-danger btn-sm" style={{ flex: 1 }} onClick={handleDelete}>
            <DeleteIcon /> Eliminar
          </button>
        )}
      </div>

      <Modal open={confirmOpen} onClose={() => setConfirmOpen(false)} title="Eliminar mensaje">
        <p style={{ marginBottom: 20, color: 'var(--text-secondary)', fontSize: '0.9375rem' }}>
          ¿Estás seguro de que quieres eliminar "<strong>{reminder.title}</strong>"?
          {reminder.groupId && ' Solo se quitará de tu cuenta: el resto del grupo conservará su copia.'}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-secondary" style={{ flex: 1 }} onClick={() => setConfirmOpen(false)}>
            Cancelar
          </button>
          <button className="btn btn-danger" style={{ flex: 1 }} onClick={handleDeleteConfirm}>
            Eliminar
          </button>
        </div>
        {canRetract && onRetract && (
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: '1px solid var(--border-glass)' }}>
            <div className="form-label" style={{ marginBottom: 6 }}>Como autor del mensaje</div>
            <p style={{ marginBottom: 12, color: 'var(--text-secondary)', fontSize: '0.875rem', lineHeight: 1.6 }}>
              También puedes retirarlo para todo el grupo: se eliminará tu mensaje
              original y las copias del resto de miembros. Esta acción no se puede
              deshacer.
            </p>
            <button className="btn btn-danger btn-sm" style={{ width: '100%' }} onClick={handleRetractConfirm}>
              Retirar mensaje para todos
            </button>
          </div>
        )}
      </Modal>
    </div>
  )
}
