import { useMemo, useState } from 'react'
import { DRILL_DEPTHS } from '../game/defaults'
import {
  auctionBid,
  auctionIsComplete,
  auctionPass,
  buyLease,
  collectSalary,
  currentCompany,
  drillCostFor,
  drillWell,
  endGame,
  leaseDrillWarning,
  loanEligible,
  manualAdjust,
  safeMinBid,
  overbidPenalty,
  passTurn,
  pauseTimer,
  projectedNetWorth,
  rankCompanies,
  remainingTimerMs,
  renameCompany,
  repaymentDue,
  resumeTimer,
  salaryTimes,
  startAuction,
  takeDestituteLoan,
  transferCash,
  wellCounts,
} from '../game/engine'
import { formatClock, formatMoney } from '../game/format'
import type {
  ActionResult,
  Company,
  DrillDepth,
  GameState,
  StruckLevel,
  Terrain,
} from '../game/types'

type Modal =
  | null
  | 'auction'
  | 'drill'
  | 'adjust'
  | 'transfer'
  | 'overbid'
  | 'rename'

interface Props {
  game: GameState
  now: number
  notice: string | null
  onChange: (result: ActionResult) => void
  onGame: (game: GameState) => void
  onOpenLog: () => void
  onOpenSettings: () => void
  onSave: () => void
  roomCode?: string
  hideOtherBalances?: boolean
  onToggleHide?: () => void
  onInvite?: () => void
  remoteAction?: (type: string, payload?: Record<string, unknown>) => void
}

export function PlayScreen({
  game,
  now,
  notice,
  onChange,
  onGame,
  onOpenLog,
  onOpenSettings,
  onSave,
  roomCode,
  hideOtherBalances = false,
  onToggleHide,
  onInvite,
  remoteAction,
}: Props) {

  function run(result: ActionResult, type: string, payload: Record<string, unknown> = {}) {
    if (remoteAction) {
      if (!result.ok) {
        onChange(result)
        return
      }
      remoteAction(type, payload)
      return
    }
    onChange(result)
  }
  const [modal, setModal] = useState<Modal>(null)
  const actor = currentCompany(game)
  const ranked = useMemo(() => rankCompanies(game.companies, game.settings), [game])
  const rankById = Object.fromEntries(ranked.map((row) => [row.company.id, row.rank]))
  const remaining = remainingTimerMs(game.timer, now)
  const symbol = game.settings.currencySymbol
  const eligible = game.companies.filter((company) => loanEligible(company, game.settings))
  const repaySoon = game.companies.filter((company) => repaymentDue(company, game.settings))

  function money(value: number) {
    return formatMoney(value, symbol)
  }

  return (
    <>
      <div className="page">
        <div className="turn-banner">
          <div>
            <div className="turn-meta">
              Round {game.round}
              {game.roundLimit ? ` of ${game.roundLimit}` : ''} · {game.name}
              {roomCode ? ` · Room ${roomCode}` : ''}
            </div>
            <div className="turn-who" style={{ color: actor.color }}>
              {actor.name}
              {actor.id === game.bankerId ? ' · Banker' : ''}
            </div>
            <div className="turn-meta">
              {game.phase === 'salary' ? 'Collect salary, then take one action.' : 'Choose auction, drill, or pass.'}
              {' '}Play goes left from the banker.
            </div>
          </div>
          <div>
            {game.timer.mode === 'timer' ? (
              <>
                <div className="clock">{formatClock(remaining)}</div>
                <button
                  type="button"
                  className="btn btn-small"
                  onClick={() =>
                    onGame({
                      ...game,
                      timer: game.timer.running ? pauseTimer(game.timer, now) : resumeTimer(game.timer, now),
                    })
                  }
                >
                  {game.timer.running ? 'Pause' : 'Resume'}
                </button>
              </>
            ) : (
              <div className="muted">Manual end</div>
            )}
          </div>
          <div className="chip-row">
            <button type="button" className="btn btn-small" onClick={onOpenLog}>Log</button>
            <button type="button" className="btn btn-small" onClick={onOpenSettings}>Settings</button>
            <button type="button" className="btn btn-small" onClick={onSave}>Save</button>
            {onInvite ? (
              <button type="button" className="btn btn-small" data-testid="open-invite" onClick={onInvite}>
                Invite
              </button>
            ) : null}
            {onToggleHide ? (
              <button type="button" className="btn btn-small" data-testid="toggle-hide" onClick={onToggleHide}>
                {hideOtherBalances ? 'Banker Dashboard' : 'Hide Other Balances'}
              </button>
            ) : null}
            <button
              type="button"
              className="btn btn-small btn-danger"
              onClick={() => {
                if (window.confirm('End the game and rank every company?')) {
                  run(endGame(game, 'Ended by the banker.'), 'endGame', { reason: 'Ended by the banker.' })
                }
              }}
            >
              End Game
            </button>
          </div>
        </div>

        {notice ? <div className="alert">{notice}</div> : null}
        {game.timer.mode === 'timer' && remaining <= 5 * 60_000 && remaining > 0 ? (
          <div className="alert">Five minutes or less remain. Finish the current turn, then rank the companies.</div>
        ) : null}
        {eligible.length > 0 ? (
          <div className="alert good">
            Destitute loan available: {eligible.map((company) => company.name).join(', ')}.
          </div>
        ) : null}
        {repaySoon.length > 0 ? (
          <div className="alert">
            Loan repayment is due when salary is collected: {repaySoon.map((company) => company.name).join(', ')}.
          </div>
        ) : null}

        <div className="company-grid">
          {game.seating.map((id) => {
            const company = game.companies.find((item) => item.id === id)!
            if (hideOtherBalances && company.id !== game.bankerId) {
              return (
                <article
                  key={company.id}
                  className={`company-card ${company.id === actor.id ? 'active' : ''}`}
                  style={{ ['--company' as string]: company.color }}
                >
                  <div className="card-head">
                    <div>
                      <h3 className="card-name">{company.name}</h3>
                      <div className="chip-row">
                        {company.id === actor.id ? <span className="badge">On turn</span> : null}
                        <span className="badge">Balances hidden</span>
                      </div>
                    </div>
                  </div>
                  <p className="muted" style={{ padding: '12px 8px' }}>
                    This company’s cash, salary, and loan stay private while Hide Other Balances is on.
                  </p>
                </article>
              )
            }
            return (
              <CompanyCard
                key={company.id}
                company={company}
                game={game}
                rank={rankById[company.id]}
                active={company.id === actor.id}
                money={money}
                onRename={() => setModal('rename')}
              />
            )
          })}
        </div>
      </div>

      <div className="dock">
        <div className="dock-inner">
          <div className="dock-row">
            <button
              type="button"
              className="btn btn-primary"
              data-testid="collect-salary"
              disabled={game.phase !== 'salary'}
              onClick={() => run(collectSalary(game, actor.id), 'collectSalary')}
            >
              Collect Salary
            </button>
            <button
              type="button"
              className="btn"
              data-testid="open-auction"
              disabled={game.phase !== 'action'}
              onClick={() => setModal('auction')}
            >
              Auction / Buy Lease
            </button>
            <button
              type="button"
              className="btn"
              data-testid="open-drill"
              disabled={game.phase !== 'action'}
              onClick={() => setModal('drill')}
            >
              Drill
            </button>
            <button
              type="button"
              className="btn"
              data-testid="pass-turn"
              disabled={game.phase !== 'action'}
              onClick={() => run(passTurn(game, actor.id), 'pass')}
            >
              Pass
            </button>
          </div>
          <div className="dock-row">
            <button
              type="button"
              className={`btn ${loanEligible(actor, game.settings) ? 'btn-good' : ''}`}
              data-testid="take-loan"
              disabled={!loanEligible(actor, game.settings)}
              onClick={() => run(takeDestituteLoan(game, actor.id), 'loan', { companyId: actor.id })}
            >
              Destitute Loan
            </button>
            <button type="button" className="btn" onClick={() => setModal('overbid')}>
              Overbid Penalty
            </button>
            <button type="button" className="btn" data-testid="open-adjust" onClick={() => setModal('adjust')}>
              Manual Adjustment
            </button>
            {game.settings.allowPlayerTransfers ? (
              <button type="button" className="btn" onClick={() => setModal('transfer')}>
                Player Transfer
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {modal === 'auction' ? (
        <AuctionModal
          game={game}
          remoteAction={remoteAction}
          onClose={() => setModal(null)}
          onChange={(result) => {
            onChange(result)
            if (result.ok && !result.state?.auction) setModal(null)
          }}
        />
      ) : null}
      {modal === 'drill' ? (
        <DrillModal game={game} remoteAction={remoteAction} onClose={() => setModal(null)} onChange={(result) => { onChange(result); if (result.ok) setModal(null) }} />
      ) : null}
      {modal === 'adjust' ? (
        <AdjustModal game={game} remoteAction={remoteAction} onClose={() => setModal(null)} onChange={(result) => { onChange(result); if (result.ok) setModal(null) }} />
      ) : null}
      {modal === 'transfer' ? (
        <TransferModal game={game} remoteAction={remoteAction} onClose={() => setModal(null)} onChange={(result) => { onChange(result); if (result.ok) setModal(null) }} />
      ) : null}
      {modal === 'overbid' ? (
        <OverbidModal game={game} remoteAction={remoteAction} onClose={() => setModal(null)} onChange={(result) => { onChange(result); if (result.ok) setModal(null) }} />
      ) : null}
      {modal === 'rename' ? (
        <RenameModal game={game} remoteAction={remoteAction} onClose={() => setModal(null)} onChange={(result) => { onChange(result); if (result.ok) setModal(null) }} />
      ) : null}
    </>
  )
}

function CompanyCard({
  company,
  game,
  rank,
  active,
  money,
  onRename,
}: {
  company: Company
  game: GameState
  rank: number
  active: boolean
  money: (value: number) => string
  onRename: () => void
}) {
  const wells = wellCounts(company)
  const loanLabel =
    company.loan.status === 'none'
      ? 'No loan'
      : company.loan.status === 'repaid'
        ? 'Loan repaid'
        : `${company.loan.status === 'repaying' ? 'In repayment' : 'Loan active'} · ${money(company.loan.repaid)} / ${money(company.loan.totalDue)}`

  return (
    <article
      className={`company-card ${active ? 'active' : ''}`}
      style={{ ['--company' as string]: company.color }}
    >
      <div className="card-head">
        <div>
          <h3 className="card-name">{company.name}</h3>
          <div className="chip-row">
            {company.id === game.bankerId ? <span className="badge">Banker</span> : null}
            {active ? <span className="badge">On turn</span> : null}
            <span className="badge">Rank {rank}</span>
          </div>
        </div>
        {active ? (
          <button type="button" className="btn btn-small btn-ghost" onClick={onRename}>
            Edit
          </button>
        ) : null}
      </div>
      <div className="cash-line money">{money(company.cash)}</div>
      <div className="stats">
        <div className="stat">
          <div className="label">Salary</div>
          <div className="stat-value">{money(company.salary)}</div>
        </div>
        <div className="stat">
          <div className="label">Salary × {game.settings.netWorthMultiplier}</div>
          <div className="stat-value">{money(salaryTimes(company, game.settings))}</div>
        </div>
        <div className="stat">
          <div className="label">Net worth</div>
          <div className="stat-value">{money(projectedNetWorth(company, game.settings))}</div>
        </div>
      </div>
      <div className="lease-list">
        Leases:{' '}
        {company.leases.length === 0
          ? 'none'
          : company.leases.map((lease) => `${lease.holes}h/${lease.drills} drilled`).join(' · ')}
      </div>
      <div className="well-line">
        Land wet {wells.land.L1.wet}/{wells.land.L2.wet}/{wells.land.L3.wet} · dry {wells.land.L1.dry}/{wells.land.L2.dry}/{wells.land.L3.dry}
        <br />
        Offshore wet {wells.offshore.L1.wet}/{wells.offshore.L2.wet}/{wells.offshore.L3.wet} · dry {wells.offshore.L1.dry}/{wells.offshore.L2.dry}/{wells.offshore.L3.dry}
      </div>
      <div className="dry-line">
        Dry attempts: {company.dryAttempts} / {game.settings.loanDryAttemptsMin}
      </div>
      <div className="loan-line">
        {loanLabel}
      </div>
    </article>
  )
}

function AuctionModal({
  game,
  onClose,
  onChange,
  remoteAction,
}: {
  game: GameState
  onClose: () => void
  onChange: (result: ActionResult) => void
  remoteAction?: (type: string, payload?: Record<string, unknown>) => void
}) {
  function commit(result: ActionResult, type: string, payload: Record<string, unknown> = {}) {
    if (remoteAction) {
      if (!result.ok) {
        onChange(result)
        return
      }
      remoteAction(type, payload)
      onClose()
      return
    }
    onChange(result)
  }
  const actor = currentCompany(game)
  const [holesText, setHolesText] = useState(game.round === 1 ? '9' : '4')
  const holes = Number(holesText)
  const [winnerId, setWinnerId] = useState(actor.id)
  const [bid, setBid] = useState(safeMinBid(game.round === 1 ? 9 : 4, game.settings) ?? 15_000)
  const [helper, setHelper] = useState(false)
  const [liveBid, setLiveBid] = useState(0)
  const minBid = safeMinBid(holes, game.settings)
  const winner = game.companies.find((company) => company.id === winnerId)
  const warning = winner ? leaseDrillWarning(winner, game.settings) : null
  const auction = game.auction
  const activeBidder = auction
    ? game.companies.find((company) => company.id === auction.activeBidderId)
    : null

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Auction / buy lease</h2>
        <p className="muted">
          {actor.name} drew the lease.{' '}
          {minBid == null
            ? 'Enter a hole count from 1 to 9 to see the minimum bid.'
            : `Minimum bid is ${formatMoney(minBid, game.settings.currencySymbol)}.`}
          {game.round === 1 ? ' First-round leases must have 9 holes.' : ''}
        </p>
        <div className="grid-2">
          <label className="field">
            <span>Hole count</span>
            <input
              type="number"
              min={1}
              max={9}
              value={holesText}
              disabled={game.round === 1}
              onChange={(event) => {
                const nextText = event.target.value
                setHolesText(nextText)
                const next = Number(nextText)
                const nextMin = safeMinBid(next, game.settings)
                setBid(nextMin ?? 0)
              }}
            />
          </label>
          <label className="field">
            <span>Winning bid</span>
            <input type="number" value={bid} onChange={(event) => setBid(Number(event.target.value))} />
          </label>
        </div>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Winning company</span>
          <select value={winnerId} onChange={(event) => setWinnerId(event.target.value)}>
            {game.companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.name} · {formatMoney(company.cash, game.settings.currencySymbol)}
              </option>
            ))}
          </select>
        </label>
        {minBid == null ? <div className="alert bad">A lease must have 1 to 9 holes.</div> : null}
        {warning ? <div className="alert">{warning}</div> : null}
        {winner && bid > winner.cash ? (
          <div className="alert bad">{winner.name} does not have enough cash for this bid.</div>
        ) : null}

        <div className="toggle">
          <span>Use auction helper</span>
          <input type="checkbox" checked={helper} onChange={(event) => setHelper(event.target.checked)} />
        </div>

        {helper ? (
          <div className="panel" style={{ marginTop: 8 }}>
            {!auction ? (
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  const result = startAuction(game, holes)
                  if (remoteAction) {
                    if (!result.ok) onChange(result)
                    else remoteAction('startAuction', { holes })
                    return
                  }
                  onChange(result)
                }}
              >
                Open bidding · left of {actor.name} opens
              </button>
            ) : (
              <>
                <p>
                  High bid:{' '}
                  {auction.highBidderId
                    ? `${formatMoney(auction.currentBid, game.settings.currencySymbol)} by ${game.companies.find((c) => c.id === auction.highBidderId)?.name}`
                    : 'none yet'}
                </p>
                <p className="muted">
                  Passed: {auction.passedIds.map((id) => game.companies.find((c) => c.id === id)?.name).join(', ') || 'nobody'}
                </p>
                {auctionIsComplete(game) ? (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={!auction.highBidderId}
                    onClick={() => {
                      if (!auction.highBidderId) return
                      commit(
                        buyLease(game, auction.highBidderId, auction.holes, auction.currentBid, auction.drawerId),
                        'buyLease',
                        { winnerId: auction.highBidderId, holes: auction.holes, bid: auction.currentBid },
                      )
                    }}
                  >
                    Award lease
                  </button>
                ) : (
                  <>
                    <p>
                      Now bidding: <strong>{activeBidder?.name}</strong>
                    </p>
                    <label className="field">
                      <span>Bid amount</span>
                      <input
                        type="number"
                        value={liveBid || Math.max(auction.minBid, auction.currentBid + 1000)}
                        onChange={(event) => setLiveBid(Number(event.target.value))}
                      />
                    </label>
                    <div className="chip-row" style={{ marginTop: 8 }}>
                      <button
                        type="button"
                        className="btn btn-primary"
                        onClick={() => {
                          const amount = liveBid || Math.max(auction.minBid, auction.currentBid + 1000)
                          const result = auctionBid(game, auction.activeBidderId, amount)
                          if (remoteAction) {
                            if (!result.ok) onChange(result)
                            else remoteAction('auctionBid', { companyId: auction.activeBidderId, amount })
                            return
                          }
                          onChange(result)
                        }}
                      >
                        Place bid
                      </button>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => {
                          const result = auctionPass(game, auction.activeBidderId)
                          if (remoteAction) {
                            if (!result.ok) onChange(result)
                            else remoteAction('auctionPass', { companyId: auction.activeBidderId })
                            return
                          }
                          onChange(result)
                        }}
                      >
                        Pass
                      </button>
                      {activeBidder && liveBid > activeBidder.cash ? (
                        <button
                          type="button"
                          className="btn btn-danger"
                          onClick={() => commit(overbidPenalty(game, activeBidder.id), 'overbid', { companyId: activeBidder.id })}
                        >
                          Call overbid
                        </button>
                      ) : null}
                    </div>
                  </>
                )}
              </>
            )}
          </div>
        ) : null}

        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="confirm-lease"
            disabled={minBid == null}
            onClick={() => {
              commit(buyLease(game, winnerId, holes, bid, actor.id), 'buyLease', { winnerId, holes, bid })
            }}
          >
            Record winning bid
          </button>
        </div>
      </div>
    </div>
  )
}

function DrillModal({
  game,
  onClose,
  onChange,
  remoteAction,
}: {
  game: GameState
  onClose: () => void
  onChange: (result: ActionResult) => void
  remoteAction?: (type: string, payload?: Record<string, unknown>) => void
}) {
  const actor = currentCompany(game)
  const [terrain, setTerrain] = useState<Terrain>('land')
  const [depth, setDepth] = useState<DrillDepth>('L1')
  const [outcome, setOutcome] = useState<'wet' | 'dry'>('wet')
  const [struckLevel, setStruckLevel] = useState<StruckLevel>(1)
  const [ownerId, setOwnerId] = useState(actor.id)
  const [leaseId, setLeaseId] = useState(actor.leases[0]?.id ?? '')
  const [deepening, setDeepening] = useState(false)
  const owner = game.companies.find((company) => company.id === ownerId) ?? actor
  const deepeningFrom = deepening ? (depth === 'L3' ? 'L2' : 'L1') : undefined
  const cost = drillCostFor(terrain, depth, game.settings, deepeningFrom)
  const needsLevel = outcome === 'wet'

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Drill</h2>
        <p className="muted">
          {actor.name} pays {formatMoney(cost, game.settings.currencySymbol)}. Cash on hand:{' '}
          {formatMoney(actor.cash, game.settings.currencySymbol)}.
        </p>
        <div className="choice-grid">
          <button type="button" className={`choice ${terrain === 'land' ? 'selected' : ''}`} onClick={() => setTerrain('land')}>Land</button>
          <button type="button" className={`choice ${terrain === 'offshore' ? 'selected' : ''}`} onClick={() => setTerrain('offshore')}>Offshore</button>
        </div>
        <div className="choice-grid" style={{ marginTop: 8 }}>
          {DRILL_DEPTHS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`choice ${depth === item.id ? 'selected' : ''}`}
              onClick={() => {
                setDepth(item.id)
                if (item.id === 'L1') setStruckLevel(1)
                if (item.id === 'L2') setStruckLevel(2)
                if (item.id === 'L3') setStruckLevel(3)
              }}
            >
              {item.label}
              <div className="muted">{formatMoney(game.settings.drill[terrain][item.id].cost, game.settings.currencySymbol)}</div>
            </button>
          ))}
        </div>
        <div className="choice-grid" style={{ marginTop: 8 }}>
          <button type="button" className={`choice ${outcome === 'wet' ? 'selected' : ''}`} onClick={() => setOutcome('wet')}>Oil struck</button>
          <button type="button" className={`choice ${outcome === 'dry' ? 'selected' : ''}`} onClick={() => setOutcome('dry')}>Dry</button>
        </div>
        {needsLevel ? (
          <div className="choice-grid" style={{ marginTop: 8 }}>
            {([1, 2, 3] as StruckLevel[]).map((level) => (
              <button
                key={level}
                type="button"
                className={`choice ${struckLevel === level ? 'selected' : ''}`}
                onClick={() => setStruckLevel(level)}
              >
                Struck level {level}
              </button>
            ))}
          </div>
        ) : null}
        <label className="field" style={{ marginTop: 10 }}>
          <span>Lease owner</span>
          <select
            value={ownerId}
            onChange={(event) => {
              setOwnerId(event.target.value)
              const nextOwner = game.companies.find((company) => company.id === event.target.value)
              setLeaseId(nextOwner?.leases[0]?.id ?? '')
            }}
          >
            {game.companies.map((company) => (
              <option key={company.id} value={company.id}>
                {company.id === actor.id ? `${company.name} (own lease)` : `${company.name} (another company's lease)`}
              </option>
            ))}
          </select>
        </label>
        {owner.leases.length > 0 ? (
          <label className="field" style={{ marginTop: 10 }}>
            <span>Lease drilled</span>
            <select value={leaseId} onChange={(event) => setLeaseId(event.target.value)}>
              {owner.leases.map((lease) => (
                <option key={lease.id} value={lease.id}>
                  {lease.holes}-hole lease · {lease.drills} drilled
                </option>
              ))}
            </select>
          </label>
        ) : null}
        {(depth === 'L2' || depth === 'L3') ? (
          <div className="toggle">
            <span>Deepening a previously dry hole ({game.settings.deepeningCostRule} cost)</span>
            <input type="checkbox" checked={deepening} onChange={(event) => setDeepening(event.target.checked)} />
          </div>
        ) : null}
        {cost > actor.cash ? (
          <div className="alert bad">This drill costs more cash than {actor.name} has on hand.</div>
        ) : null}
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="confirm-drill"
            onClick={() =>
              (() => {
                const payload = {
                  ownerId,
                  terrain,
                  depth,
                  outcome,
                  struckLevel: outcome === 'wet' ? struckLevel : undefined,
                  leaseId: leaseId || undefined,
                  deepeningFrom: deepeningFrom as DrillDepth | undefined,
                }
                const result = drillWell(game, { drillerId: actor.id, ...payload })
                if (remoteAction) {
                  if (!result.ok) onChange(result)
                  else {
                    remoteAction('drill', payload)
                    onClose()
                  }
                  return
                }
                onChange(result)
              })()
            }
          >
            Record drill
          </button>
        </div>
      </div>
    </div>
  )
}

function AdjustModal({
  game,
  onClose,
  onChange,
  remoteAction,
}: {
  game: GameState
  onClose: () => void
  onChange: (result: ActionResult) => void
  remoteAction?: (type: string, payload?: Record<string, unknown>) => void
}) {
  const [companyId, setCompanyId] = useState(currentCompany(game).id)
  const [cashDelta, setCashDelta] = useState(0)
  const [salaryDelta, setSalaryDelta] = useState(0)
  const [dryDelta, setDryDelta] = useState(0)
  const [note, setNote] = useState('')
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Manual adjustment</h2>
        <label className="field">
          <span>Company</span>
          <select value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
            {game.companies.map((company) => (
              <option key={company.id} value={company.id}>{company.name}</option>
            ))}
          </select>
        </label>
        <div className="grid-2" style={{ marginTop: 10 }}>
          <label className="field">
            <span>Cash change</span>
            <input type="number" value={cashDelta} onChange={(event) => setCashDelta(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>Salary change</span>
            <input type="number" value={salaryDelta} onChange={(event) => setSalaryDelta(Number(event.target.value))} />
          </label>
          <label className="field">
            <span>Dry-attempt change</span>
            <input type="number" value={dryDelta} onChange={(event) => setDryDelta(Number(event.target.value))} />
          </label>
        </div>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Required note</span>
          <textarea value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="confirm-adjust"
            onClick={() => {
              const result = manualAdjust(game, companyId, cashDelta, salaryDelta, note, dryDelta)
              if (remoteAction) {
                if (!result.ok) onChange(result)
                else {
                  remoteAction('manualAdjust', { companyId, cashDelta, salaryDelta, note, dryAttemptsDelta: dryDelta })
                  onClose()
                }
                return
              }
              onChange(result)
            }}
          >
            Apply adjustment
          </button>
        </div>
      </div>
    </div>
  )
}

function TransferModal({
  game,
  onClose,
  onChange,
  remoteAction,
}: {
  game: GameState
  onClose: () => void
  onChange: (result: ActionResult) => void
  remoteAction?: (type: string, payload?: Record<string, unknown>) => void
}) {
  const [fromId, setFromId] = useState(game.companies[0].id)
  const [toId, setToId] = useState(game.companies[1].id)
  const [amount, setAmount] = useState(1000)
  const [note, setNote] = useState('')
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Player transfer</h2>
        <div className="grid-2">
          <label className="field">
            <span>From</span>
            <select value={fromId} onChange={(event) => setFromId(event.target.value)}>
              {game.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span>To</span>
            <select value={toId} onChange={(event) => setToId(event.target.value)}>
              {game.companies.map((company) => <option key={company.id} value={company.id}>{company.name}</option>)}
            </select>
          </label>
        </div>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Amount</span>
          <input type="number" value={amount} onChange={(event) => setAmount(Number(event.target.value))} />
        </label>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Note</span>
          <input value={note} onChange={(event) => setNote(event.target.value)} />
        </label>
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => {
            const result = transferCash(game, fromId, toId, amount, note)
            if (remoteAction) {
              if (!result.ok) onChange(result)
              else {
                remoteAction('transfer', { fromId, toId, amount, note })
                onClose()
              }
              return
            }
            onChange(result)
          }}>
            Transfer
          </button>
        </div>
      </div>
    </div>
  )
}

function OverbidModal({
  game,
  onClose,
  onChange,
  remoteAction,
}: {
  game: GameState
  onClose: () => void
  onChange: (result: ActionResult) => void
  remoteAction?: (type: string, payload?: Record<string, unknown>) => void
}) {
  const [companyId, setCompanyId] = useState(currentCompany(game).id)
  const company = game.companies.find((item) => item.id === companyId)!
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Overbid penalty</h2>
        <p className="muted">
          If a company is called on a bid above its cash, it forfeits all cash to the bank.
        </p>
        <label className="field">
          <span>Company</span>
          <select value={companyId} onChange={(event) => setCompanyId(event.target.value)}>
            {game.companies.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select>
        </label>
        <p>Cash forfeited: {formatMoney(company.cash, game.settings.currencySymbol)}</p>
        <div className="setup-actions">
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-danger" onClick={() => {
            const result = overbidPenalty(game, companyId)
            if (remoteAction) {
              if (!result.ok) onChange(result)
              else {
                remoteAction('overbid', { companyId })
                onClose()
              }
              return
            }
            onChange(result)
          }}>
            Forfeit all cash
          </button>
        </div>
      </div>
    </div>
  )
}

function RenameModal({
  game,
  onClose,
  onChange,
  remoteAction,
}: {
  game: GameState
  onClose: () => void
  onChange: (result: ActionResult) => void
  remoteAction?: (type: string, payload?: Record<string, unknown>) => void
}) {
  const actor = currentCompany(game)
  const [name, setName] = useState(actor.name)
  const [color, setColor] = useState(actor.color)
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Edit company</h2>
        <label className="field">
          <span>Name</span>
          <input value={name} onChange={(event) => setName(event.target.value)} />
        </label>
        <label className="field" style={{ marginTop: 10 }}>
          <span>Color</span>
          <input value={color} onChange={(event) => setColor(event.target.value)} />
        </label>
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={() => {
            const result = renameCompany(game, actor.id, name, color)
            if (remoteAction) {
              if (!result.ok) onChange(result)
              else {
                remoteAction('renameCompany', { companyId: actor.id, name, color })
                onClose()
              }
              return
            }
            onChange(result)
          }}>
            Save
          </button>
        </div>
      </div>
    </div>
  )
}
