import { useState } from 'react'
import { formatClock, formatMoney } from '../game/format'
import { remainingTimerMs } from '../game/engine'
import type { HostView } from '../game/privacy'
import { AuctionPanel, DrillPanel } from './TableActions'

interface Props {
  view: HostView
  now: number
  notice: string | null
  onAction: (type: string, payload?: Record<string, unknown>) => void
  onInvite: () => void
  onToggleHide: () => void
  onEnd: () => void
}

export function HostHiddenScreen({ view, now, notice, onAction, onInvite, onToggleHide, onEnd }: Props) {
  const [modal, setModal] = useState<'auction' | 'drill' | 'adjust' | null>(null)
  const [adjustCompanyId, setAdjustCompanyId] = useState(view.table.currentCompanyId)
  const [cashDelta, setCashDelta] = useState(0)
  const [salaryDelta, setSalaryDelta] = useState(0)
  const money = (value: number) => formatMoney(value, view.table.currencySymbol)
  const remaining = remainingTimerMs(view.table.timer, now)
  const bankerTurn = view.table.currentCompanyId === view.viewerCompanyId
  const bankerBidTurn = view.table.auction?.activeBidderId === view.viewerCompanyId
  const canBorrow = bankerTurn
    ? !view.self.loan.taken &&
      view.self.dryAttempts >= view.table.loanDryAttemptsMin &&
      view.self.salary < view.table.loanSalaryBelow &&
      view.self.cash < view.table.loanCashBelow
    : true

  return (
    <>
      <div className="page player-page">
        <div className="turn-banner">
          <div>
            <div className="turn-meta">Room {view.code} · Round {view.table.round} · Balances hidden</div>
            <div className="turn-who">{view.table.currentCompanyName}</div>
            <div className="turn-meta">You can still run the table. Other companies’ cash, salary, and loans stay off this screen.</div>
          </div>
          <div className="clock">{view.table.timer.mode === 'timer' ? formatClock(remaining) : 'Manual end'}</div>
          <div className="chip-row">
            <button type="button" className="btn btn-small" onClick={onInvite}>Invite</button>
            <button type="button" className="btn btn-small" data-testid="toggle-hide" onClick={onToggleHide}>Banker Dashboard</button>
            <button type="button" className="btn btn-small btn-danger" onClick={onEnd}>End Game</button>
          </div>
        </div>
        {notice ? <div className="alert">{notice}</div> : null}
        {view.table.auction ? (
          <div className="alert">
            Auction open for a {view.table.auction.holes}-hole lease.
            {view.table.auction.highBidderId ? ` High bid ${money(view.table.auction.currentBid)}.` : ' No bid yet.'}
          </div>
        ) : null}
        <article className="company-card active" style={{ ['--company' as string]: view.self.color }}>
          <h3 className="card-name">{view.self.name} · your company</h3>
          <div className="cash-line money">{money(view.self.cash)}</div>
          <div className="stats">
            <div className="stat"><div className="label">Salary</div><div className="stat-value">{money(view.self.salary)}</div></div>
            <div className="stat"><div className="label">Salary × {view.table.netWorthMultiplier}</div><div className="stat-value">{money(view.self.salary * view.table.netWorthMultiplier)}</div></div>
            <div className="stat"><div className="label">Projected net worth</div><div className="stat-value">{money(view.self.salary * view.table.netWorthMultiplier + view.self.cash)}</div></div>
          </div>
        </article>
        <div className="saved-list">
          {view.table.seating.map((company) => (
            <div className="saved-item" key={company.id}>
              <strong style={{ color: company.color }}>{company.name}</strong>
              <span className="muted">
                {company.isCurrent ? 'On turn' : 'Waiting'}
                {company.leases.length ? ` · ${company.leases.map((lease) => `${lease.holes}h`).join(', ')}` : ''}
              </span>
            </div>
          ))}
        </div>
      </div>
      <div className="dock">
        <div className="dock-inner">
          <div className="dock-row">
            <button type="button" className="btn btn-primary" disabled={view.table.phase !== 'salary'} onClick={() => onAction('collectSalary')}>Collect Salary</button>
            <button type="button" className="btn" disabled={view.table.phase !== 'action'} onClick={() => setModal('auction')}>Auction / Buy Lease</button>
            <button type="button" className="btn" disabled={view.table.phase !== 'action' || Boolean(view.table.auction)} onClick={() => setModal('drill')}>Drill</button>
            <button type="button" className="btn" disabled={view.table.phase !== 'action' || Boolean(view.table.auction)} onClick={() => onAction('pass')}>Pass</button>
            <button type="button" className="btn" disabled={!canBorrow} onClick={() => onAction('loan', { companyId: view.table.currentCompanyId })}>Destitute Loan</button>
            <button type="button" className="btn" onClick={() => setModal('adjust')}>Manual Adjustment</button>
            <button type="button" className="btn" onClick={() => onAction('undoLast')}>Undo Last</button>
            {view.table.auction?.highBidderId ? (
              <button type="button" className="btn btn-danger" onClick={() => onAction('overbid', { companyId: view.table.auction?.highBidderId })}>
                Call overbid
              </button>
            ) : null}
            {bankerBidTurn ? (
              <button type="button" className="btn btn-primary" onClick={() => setModal('auction')}>Bid or pass</button>
            ) : null}
          </div>
        </div>
      </div>

      {modal === 'auction' ? (
        <AuctionPanel
          table={view.table}
          viewerCompanyId={view.viewerCompanyId}
          canRecord
          onAction={onAction}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal === 'drill' ? (
        <DrillPanel
          table={view.table}
          viewerCompanyId={view.table.currentCompanyId}
          cashOnHand={bankerTurn ? view.self.cash : undefined}
          onAction={onAction}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal === 'adjust' ? (
        <div className="modal-backdrop" onClick={() => setModal(null)}>
          <div className="modal" onClick={(event) => event.stopPropagation()}>
            <h2>Manual adjustment</h2>
            <p className="muted">Enter the change only. Current balances stay hidden.</p>
            <label className="field">
              <span>Company</span>
              <select value={adjustCompanyId} onChange={(event) => setAdjustCompanyId(event.target.value)}>
                {view.table.seating.map((company) => (
                  <option key={company.id} value={company.id}>{company.name}</option>
                ))}
              </select>
            </label>
            <label className="field">
              <span>Cash change</span>
              <input type="number" value={cashDelta} onChange={(event) => setCashDelta(Number(event.target.value))} />
            </label>
            <label className="field">
              <span>Salary change</span>
              <input type="number" value={salaryDelta} onChange={(event) => setSalaryDelta(Number(event.target.value))} />
            </label>
            <div className="setup-actions" style={{ marginTop: 16 }}>
              <button type="button" className="btn" onClick={() => setModal(null)}>Cancel</button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  onAction('manualAdjust', {
                    companyId: adjustCompanyId,
                    cashDelta,
                    salaryDelta,
                    note: 'Banker adjustment',
                  })
                  setModal(null)
                }}
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  )
}
