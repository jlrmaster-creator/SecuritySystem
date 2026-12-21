import { useState } from 'react'
import Modal from '../shared/Modal'
import ReminderDetail from './ReminderDetail'
import { MessageIconGlyph } from '../shared/Icons'
import { isValidMessageIcon } from '../../utils/messageIcons'
import { formatDateTime, formatMessageTime } from '../../utils/dateUtils'

export default function ReminderCard({ reminder, onEdit, onDelete, onRetract, onReply, onOpen, threadColor, threadBackground, isOwn, canDelete, isRead, showReadStatus = false, ownMessageIcon }) {
  const [detailOpen, setDetailOpen] = useState(false)
  const [confirmAction, setConfirmAction] = useState(null)
  // Retirar para todos es exclusivo del autor de un mensaje de grupo.
  const canRetract = isOwn && Boolean(reminder.groupId) && Boolean(onRetract)

  const askConfirm = (action) => {
    setDetailOpen(false)
    setConfirmAction(action)
  }
  const closeConfirm = () => setConfirmAction(null)
  const handleDeleteConfirm = async () => {
    closeConfirm()
    await onDelete?.(reminder)
  }
  const handleRetractConfirm = async () => {
    closeConfirm()
    await onRetract?.(reminder)
  }
  // Los mensajes antiguos no guardaban icono: los propios usan el del perfil
  // actual y los recibidos muestran el icono por defecto.
  const iconId = isValidMessageIcon(reminder.messageIcon || (isOwn ? ownMessageIcon : ''))
  // createdAt es el momento real del envío; updatedAt cambia al editar.
  const timeSource = reminder.createdAt || reminder.updatedAt
  const timeLabel = formatMessageTime(timeSource)
  const hasFooter = Boolean(onReply) || (isOwn && Boolean(reminder.groupId)) || Boolean(timeLabel)

  return (
    <>
      <div
        className="card clickable reminder-card anim-slide-up"
        onClick={() => { onOpen?.(); setDetailOpen(true) }}
        style={{ paddingLeft: '12px', background: threadBackground || undefined }}
      >
        {/* Accent bar */}
        <div className="reminder-card-accent" style={{ background: threadColor || 'var(--violet)' }} />

        <div className="reminder-card-inner reminder-card-body">
          <span
            className={`reminder-avatar ${isOwn ? 'is-own' : 'is-other'}`}
            title={isOwn ? 'Mensaje tuyo' : `Mensaje de ${reminder.sharedFromName || 'otra persona'}`}
            aria-label={isOwn ? 'Mensaje tuyo' : `Mensaje de ${reminder.sharedFromName || 'otra persona'}`}
          >
            <MessageIconGlyph iconId={iconId} size={15} />
          </span>

          <div className="reminder-card-content">
            {reminder.isShared && (
              <div className="received-badge" style={{ marginBottom: 4 }}>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2L2 7l10 5 10-5-10-5zM2 17l10 5 10-5M2 12l10 5 10-5"/></svg>
                De {reminder.sharedFromName || 'un contacto'}
              </div>
            )}
            <div className="reminder-title">{reminder.title}</div>
            {reminder.description && (
              <div className="reminder-desc">{reminder.description}</div>
            )}
            {hasFooter && (
              <div className="reminder-footer">
                <div className="reminder-status">
                  {timeLabel && (
                    <span className="reminder-time" title={formatDateTime(timeSource)}>{timeLabel}</span>
                  )}
                  {isOwn && (reminder.groupId || showReadStatus) && (
                    <span className={`badge ${isRead ? 'reminder-badge-read' : 'reminder-badge-sent'}`}>
                      {isRead ? 'Leído' : 'Enviado'}
                    </span>
                  )}
                </div>
                {onReply && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm reminder-reply"
                    onClick={(event) => { event.stopPropagation(); onReply(reminder) }}
                  >
                    Responder
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal open={detailOpen} onClose={() => setDetailOpen(false)}>
        <ReminderDetail
          reminder={reminder}
          onEdit={isOwn ? () => { setDetailOpen(false); onEdit(reminder) } : null}
          onDelete={canDelete ? () => askConfirm('delete') : null}
          onRetract={canRetract ? () => askConfirm('retract') : null}
          onReply={onReply ? () => { setDetailOpen(false); onReply(reminder) } : null}
          canEdit={isOwn}
          canDelete={canDelete}
          canRetract={canRetract}
          onClose={() => setDetailOpen(false)}
          ownMessageIcon={ownMessageIcon}
        />
      </Modal>

      <Modal
        open={Boolean(confirmAction)}
        onClose={closeConfirm}
        title={confirmAction === 'retract' ? 'Retirar mensaje' : 'Eliminar mensaje'}
      >
        {confirmAction === 'retract' ? (
          <>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', lineHeight: 1.6 }}>
              ¿Retirar "<strong>{reminder.title}</strong>" para todos los miembros del grupo?
              Se borrará tu original y todas las copias. Esta acción no se puede deshacer.
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary" style={{ flex: 1 }} onClick={closeConfirm}>Cancelar</button>
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={handleRetractConfirm}>Retirar para todos</button>
            </div>
          </>
        ) : (
          <>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.9375rem', lineHeight: 1.6 }}>
              ¿Eliminar "<strong>{reminder.title}</strong>"?
              {reminder.groupId && ' Solo se quitará de tu cuenta: el resto del grupo conservará su copia.'}
            </p>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="btn btn-secondary" style={{ flex: 1 }} onClick={closeConfirm}>Cancelar</button>
              <button className="btn btn-danger" style={{ flex: 1 }} onClick={handleDeleteConfirm}>Eliminar solo para mí</button>
            </div>
            {canRetract && (
              <button className="btn btn-danger btn-sm" style={{ width: '100%', marginTop: 4 }} onClick={handleRetractConfirm}>
                Retirar mensaje para todos
              </button>
            )}
          </>
        )}
      </Modal>
    </>
  )
}
