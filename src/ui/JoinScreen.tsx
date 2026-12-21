import { useEffect, useRef, useState } from 'react'
import { claimCompany, loadLobby, roomSessionKey, type Lobby } from '../net/api'
import type { ViewerSnapshot } from '../game/privacy'

interface Props {
  code: string
  presetCompanyId?: string
  onJoined: (snapshot: ViewerSnapshot, token: string) => void
  onCancel: () => void
}

export function JoinScreen({ code, presetCompanyId, onJoined, onCancel }: Props) {
  const [lobby, setLobby] = useState<Lobby | null>(null)
  const [companyId, setCompanyId] = useState(presetCompanyId ?? '')
  const [pin, setPin] = useState('')
  const [error, setError] = useState<string | null>(null)
  const joined = useRef(onJoined)
  useEffect(() => {
    joined.current = onJoined
  }, [onJoined])

  useEffect(() => {
    loadLobby(code)
      .then((next) => {
        setLobby(next)
        if (!presetCompanyId && next.companies[0]) setCompanyId(next.companies[0].id)
      })
      .catch((err: Error) => setError(err.message))
  }, [code, presetCompanyId])

  useEffect(() => {
    const saved = localStorage.getItem(roomSessionKey(code))
    if (!saved) return
    const parsed = JSON.parse(saved) as { companyId: string; sessionToken: string }
    claimCompany(code, parsed.companyId, '', parsed.sessionToken)
      .then((result) => joined.current(result.snapshot, result.sessionToken))
      .catch(() => {
        setCompanyId(parsed.companyId)
      })
  }, [code])

  return (
    <div className="page">
      <section className="hero-card">
        <h1>Join room {code}</h1>
        <p className="lede">Pick your company and lock it with a 4-digit PIN. Other phones cannot open your bank.</p>
        {error ? <div className="alert bad">{error}</div> : null}
        <div className="saved-list">
          {lobby?.companies.map((company) => (
            <button
              key={company.id}
              type="button"
              className={`mode-card ${companyId === company.id ? 'active' : ''}`}
              onClick={() => setCompanyId(company.id)}
              data-testid={`pick-${company.name}`}
            >
              <strong style={{ color: company.color }}>{company.name}</strong>
              <span className="muted">{company.claimed ? 'Claimed · rejoin with PIN' : 'Open seat'}</span>
            </button>
          ))}
        </div>
        <label className="field" style={{ marginTop: 12, maxWidth: 220 }}>
          <span>4-digit PIN</span>
          <input
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, '').slice(0, 4))}
            data-testid="join-pin"
          />
        </label>
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onCancel}>Back</button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="claim-company"
            onClick={() => {
              claimCompany(code, companyId, pin)
                .then((result) => {
                  localStorage.setItem(
                    roomSessionKey(code),
                    JSON.stringify({ companyId, sessionToken: result.sessionToken }),
                  )
                  onJoined(result.snapshot, result.sessionToken)
                })
                .catch((err: Error) => setError(err.message))
            }}
          >
            Claim company
          </button>
        </div>
      </section>
    </div>
  )
}
