import { QrCode } from './QrCode'

interface CompanyLink {
  id: string
  name: string
  color: string
}

interface Props {
  code: string
  companies: CompanyLink[]
  onClose: () => void
}

export function InviteModal({ code, companies, onClose }: Props) {
  const origin = window.location.origin
  const roomUrl = `${origin}/?join=${code}`

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()} style={{ width: 'min(760px, 100%)' }}>
        <h2>Invite the table</h2>
        <p className="muted">
          Players scan the room QR or open the link, pick their company, and lock it with a 4-digit PIN.
          Each phone then sees only that company’s bank.
        </p>
        <div className="invite-grid">
          <QrCode value={roomUrl} label={`QR code to join room ${code}`} />
          <div>
            <div className="label">Room code</div>
            <div className="clock" data-testid="room-code">{code}</div>
            <label className="field" style={{ marginTop: 10 }}>
              <span>Join link</span>
              <input readOnly value={roomUrl} data-testid="join-link" />
            </label>
            <button
              type="button"
              className="btn btn-small"
              style={{ marginTop: 8 }}
              onClick={() => navigator.clipboard?.writeText(roomUrl)}
            >
              Copy link
            </button>
          </div>
        </div>
        <h3>Direct company links</h3>
        <div className="saved-list">
          {companies.map((company) => {
            const url = `${origin}/?join=${code}&company=${company.id}`
            return (
              <div className="saved-item" key={company.id}>
                <div>
                  <strong style={{ color: company.color }}>{company.name}</strong>
                  <div className="muted">{url}</div>
                </div>
                <QrCode value={url} label={`QR code for ${company.name}`} />
              </div>
            )
          })}
        </div>
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn btn-primary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  )
}
