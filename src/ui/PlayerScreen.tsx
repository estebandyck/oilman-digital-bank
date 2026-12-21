import { useState } from 'react'
import { remainingTimerMs, wellCounts } from '../game/engine'
import { formatClock, formatMoney, formatTime } from '../game/format'
import type { PlayerView } from '../game/privacy'
import { AuctionPanel, DrillPanel } from './TableActions'

interface Props {
  view: PlayerView
  now: number
  notice: string | null
  onAction: (type: string, payload?: Record<string, unknown>) => void
}

export function PlayerScreen({ view, now, notice, onAction }: Props) {
  const [modal, setModal] = useState<'auction' | 'drill' | null>(null)
  const money = (value: number) => formatMoney(value, view.table.currencySymbol)
  const mine = view.self
  const myTurn = view.table.currentCompanyId === mine.id && view.table.status === 'playing'
  const canAct = myTurn && !view.table.bankerOnlyActions
  const myBidTurn = Boolean(view.table.auction && view.table.auction.activeBidderId === mine.id && !view.table.bankerOnlyActions)
  const wells = wellCounts(mine)
  const remaining = remainingTimerMs(view.table.timer, now)
  const projected = mine.salary * view.table.netWorthMultiplier + mine.cash
  const canBorrow =
    !mine.loan.taken &&
    mine.dryAttempts >= view.table.loanDryAttemptsMin &&
    mine.salary < view.table.loanSalaryBelow &&
    mine.cash < view.table.loanCashBelow

  if (view.finalRanking) {
    const winners = view.finalRanking.filter((row) => row.rank === 1)
    return (
      <div className="page">
        <section className="end-card" data-testid="player-end">
          <div className="winner-banner">
            <div className="brand-kicker">Final ranking</div>
            <h1>
              {winners.length > 1
                ? `${winners.map((row) => row.company.name).join(' and ')} tie for the field`
                : `${winners[0]?.company.name} wins the field`}
            </h1>
          </div>
          <div className="rank-cards" style={{ display: 'grid' }}>
            {view.finalRanking.map((row) => (
              <article className="rank-card" key={row.company.id}>
                <strong style={{ color: row.company.color }}>{row.company.name}</strong>
                <div className="stats">
                  <div className="stat"><div className="label">Salary</div><div className="stat-value">{money(row.company.salary)}</div></div>
                  <div className="stat"><div className="label">Salary × {view.table.netWorthMultiplier}</div><div className="stat-value">{money(row.salaryTimes)}</div></div>
                  <div className="stat"><div className="label">Cash</div><div className="stat-value">{money(row.company.cash)}</div></div>
                  <div className="stat"><div className="label">Projected net worth</div><div className="stat-value">{money(row.netWorth)}</div></div>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    )
  }

  return (
    <>
      <div className="page player-page">
        <div className="turn-banner">
          <div>
            <div className="turn-meta">Room {view.code} · Round {view.table.round}</div>
            <div className="turn-who">{view.table.currentCompanyName}</div>
            <div className="turn-meta">
              {myTurn ? 'Your turn.' : `Waiting for ${view.table.currentCompanyName}.`}
              {view.table.bankerOnlyActions ? ' The banker is running every action.' : ''}
            </div>
          </div>
          <div className="clock">
            {view.table.timer.mode === 'timer' ? formatClock(remaining) : 'Manual end'}
          </div>
        </div>
        {notice ? <div className="alert">{notice}</div> : null}
        {view.table.auction ? (
          <div className="alert">
            Auction open for a {view.table.auction.holes}-hole lease.
            {view.table.auction.highBidderId
              ? ` High bid ${money(view.table.auction.currentBid)}.`
              : ' No bid yet.'}
            {myBidTurn ? ' Your bid.' : ''}
          </div>
        ) : null}

        <article className="company-card active" style={{ ['--company' as string]: mine.color }} data-testid="own-bank">
          <div className="card-head">
            <div>
              <h3 className="card-name">{mine.name}</h3>
              <span className="badge">Your bank</span>
            </div>
          </div>
          <div className="cash-line money">{money(mine.cash)}</div>
          <div className="stats">
            <div className="stat"><div className="label">Salary</div><div className="stat-value">{money(mine.salary)}</div></div>
            <div className="stat"><div className="label">Salary × {view.table.netWorthMultiplier}</div><div className="stat-value">{money(mine.salary * view.table.netWorthMultiplier)}</div></div>
            <div className="stat"><div className="label">Projected net worth</div><div className="stat-value">{money(projected)}</div></div>
          </div>
          <div className="lease-list">
            Leases: {mine.leases.length === 0 ? 'none' : mine.leases.map((lease) => `${lease.holes}h/${lease.drills} drilled`).join(' · ')}
          </div>
          <div className="well-line">
            Land wet {wells.land.L1.wet}/{wells.land.L2.wet}/{wells.land.L3.wet} · dry {wells.land.L1.dry}/{wells.land.L2.dry}/{wells.land.L3.dry}
            <br />
            Offshore wet {wells.offshore.L1.wet}/{wells.offshore.L2.wet}/{wells.offshore.L3.wet} · dry {wells.offshore.L1.dry}/{wells.offshore.L2.dry}/{wells.offshore.L3.dry}
          </div>
          <div className="dry-line">Dry attempts: {mine.dryAttempts}</div>
          <div className="loan-line">
            {mine.loan.status === 'none' ? 'No loan' : `${mine.loan.status} · ${money(mine.loan.repaid)} / ${money(mine.loan.totalDue)}`}
          </div>
        </article>

        <h2>Table</h2>
        <div className="saved-list">
          {view.table.seating.map((company) => (
            <div className="saved-item" key={company.id}>
              <strong style={{ color: company.color }}>{company.name}</strong>
              <span className="muted">
                {company.isCurrent ? 'On turn' : 'Waiting'}
                {company.isBanker ? ' · Banker' : ''}
              </span>
            </div>
          ))}
        </div>

        <h2>Your transactions</h2>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>Time</th><th>Action</th><th className="num">Amount</th><th>Note</th></tr>
            </thead>
            <tbody>
              {view.ownTransactions.length === 0 ? (
                <tr><td colSpan={4} className="muted">No transactions yet.</td></tr>
              ) : (
                [...view.ownTransactions].reverse().map((tx) => (
                  <tr key={tx.id}>
                    <td>{formatTime(tx.timestamp)}</td>
                    <td>{tx.action}</td>
                    <td className="num">{money(tx.amount)}</td>
                    <td>{tx.note}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {canAct || myBidTurn ? (
        <div className="dock">
          <div className="dock-inner">
            <div className="dock-row">
              {canAct ? (
                <>
                  <button type="button" className="btn btn-primary" data-testid="player-collect" disabled={view.table.phase !== 'salary'} onClick={() => onAction('collectSalary')}>
                    Collect Salary
                  </button>
                  <button type="button" className="btn" data-testid="player-auction" disabled={view.table.phase !== 'action'} onClick={() => setModal('auction')}>
                    Auction / Buy Lease
                  </button>
                  <button type="button" className="btn" data-testid="player-drill" disabled={view.table.phase !== 'action' || Boolean(view.table.auction)} onClick={() => setModal('drill')}>
                    Drill
                  </button>
                  <button type="button" className="btn" data-testid="player-pass" disabled={view.table.phase !== 'action' || Boolean(view.table.auction)} onClick={() => onAction('pass')}>
                    Pass
                  </button>
                  <button type="button" className="btn" data-testid="player-loan" disabled={!canBorrow} onClick={() => onAction('loan', { companyId: mine.id })}>
                    Destitute Loan
                  </button>
                </>
              ) : null}
              {myBidTurn ? (
                <button type="button" className="btn btn-primary" data-testid="player-bid" onClick={() => setModal('auction')}>
                  Bid or pass
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {modal === 'auction' ? (
        <AuctionPanel
          table={view.table}
          viewerCompanyId={mine.id}
          canRecord={canAct}
          onAction={onAction}
          onClose={() => setModal(null)}
        />
      ) : null}
      {modal === 'drill' ? (
        <DrillPanel
          table={view.table}
          viewerCompanyId={mine.id}
          cashOnHand={mine.cash}
          onAction={onAction}
          onClose={() => setModal(null)}
        />
      ) : null}
    </>
  )
}
