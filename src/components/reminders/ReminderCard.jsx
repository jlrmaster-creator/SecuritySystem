import { useState } from 'react'
import Modal from '../shared/Modal'
import ReminderDetail from './ReminderDetail'
import { MessageIconGlyph } from '../shared/Icons'
import { isValidMessageIcon } from '../../utils/messageIcons'
import { formatDateTime, formatMessageTime } from '../../utils/dateUtils'

export default function ReminderCard({ reminder, onEdit, onDelete, onRetract, onReply, onOpen, threadColor, threadBackground, isOwn, canDelete, isRead, showReadStatus = false, ownMessageIcon }) {
  const [detailOpen, setDetailOpen] = useState(false)
  // Retirar para todos es exclusivo del autor de un mensaje de grupo.
  const canRetract = isOwn && Boolean(reminder.groupId) && Boolean(onRetract)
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
          onDelete={canDelete ? () => { setDetailOpen(false); onDelete(reminder) } : null}
          onRetract={canRetract ? () => { setDetailOpen(false); onRetract(reminder) } : null}
          onReply={onReply ? () => { setDetailOpen(false); onReply(reminder) } : null}
          canEdit={isOwn}
          canDelete={canDelete}
          canRetract={canRetract}
          onClose={() => setDetailOpen(false)}
          ownMessageIcon={ownMessageIcon}
        />
      </Modal>
    </>
  )
}
