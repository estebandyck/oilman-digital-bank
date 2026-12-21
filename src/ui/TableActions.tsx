import { useMemo, useState } from 'react'
import { DRILL_DEPTHS } from '../game/defaults'
import type { PublicCompany, PublicRules, PublicTable } from '../game/privacy'
import type { DrillDepth, StruckLevel, Terrain } from '../game/types'
import { formatMoney } from '../game/format'

function minBidForPublicHoles(holes: number, rules: PublicRules): number | null {
  if (!Number.isInteger(holes) || holes < 1 || holes > 9) return null
  if (holes <= rules.smallLeaseMaxHoles) return rules.minBidPerHole * holes
  return rules.largeLeaseMinBid
}

function publicDrillCost(
  terrain: Terrain,
  depth: DrillDepth,
  rules: PublicRules,
  deepeningFrom?: DrillDepth,
): number {
  const listed = rules.drill[terrain][depth].cost
  if (!deepeningFrom || rules.deepeningCostRule === 'full') return listed
  return listed - rules.drill[terrain][deepeningFrom].cost
}

export function AuctionPanel({
  table,
  viewerCompanyId,
  canRecord,
  onAction,
  onClose,
}: {
  table: PublicTable
  viewerCompanyId: string
  canRecord: boolean
  onAction: (type: string, payload?: Record<string, unknown>) => void
  onClose: () => void
}) {
  const auction = table.auction
  const [holes, setHoles] = useState(table.round === 1 ? 9 : 4)
  const minBid = minBidForPublicHoles(holes, table.rules)
  const [bid, setBid] = useState(minBid ?? 15_000)
  const [winnerId, setWinnerId] = useState(auction?.highBidderId ?? viewerCompanyId)
  const [liveBid, setLiveBid] = useState(0)
  const money = (value: number) => formatMoney(value, table.currencySymbol)
  const myBidTurn = auction?.activeBidderId === viewerCompanyId
  const highName = table.seating.find((company) => company.id === auction?.highBidderId)?.name
  const activeName = table.seating.find((company) => company.id === auction?.activeBidderId)?.name

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Auction / Buy Lease</h2>
        {!auction ? (
          <>
            <p className="muted">Open a live auction, or record the winning bid after the table finishes bidding.</p>
            <label className="field">
              <span>Holes</span>
              <input
                type="number"
                min={1}
                max={9}
                value={holes}
                onChange={(event) => {
                  const next = Number(event.target.value)
                  setHoles(next)
                  const floor = minBidForPublicHoles(next, table.rules)
                  if (floor != null) setBid(floor)
                }}
              />
            </label>
            <div className="muted">Minimum bid: {minBid == null ? 'Enter 1 to 9 holes.' : money(minBid)}</div>
            {table.round === 1 && holes !== 9 ? <div className="alert bad">First-round leases must be 9 holes.</div> : null}
            <div className="setup-actions" style={{ marginTop: 12 }}>
              <button
                type="button"
                className="btn"
                data-testid="start-auction"
                disabled={minBid == null || (table.round === 1 && holes !== 9)}
                onClick={() => onAction('startAuction', { holes })}
              >
                Start live auction
              </button>
            </div>
            {canRecord ? (
              <>
                <label className="field" style={{ marginTop: 12 }}>
                  <span>Winning company</span>
                  <select value={winnerId} onChange={(event) => setWinnerId(event.target.value)}>
                    {table.seating.map((company) => (
                      <option key={company.id} value={company.id}>{company.name}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Winning bid</span>
                  <input type="number" value={bid} onChange={(event) => setBid(Number(event.target.value))} />
                </label>
                <div className="setup-actions" style={{ marginTop: 12 }}>
                  <button
                    type="button"
                    className="btn btn-primary"
                    data-testid="confirm-lease"
                    disabled={minBid == null || bid < minBid || (table.round === 1 && holes !== 9)}
                    onClick={() => onAction('buyLease', { winnerId, holes, bid })}
                  >
                    Record winning bid
                  </button>
                </div>
              </>
            ) : null}
          </>
        ) : (
          <>
            <p>
              {auction.holes}-hole lease · minimum {money(auction.minBid)}
              <br />
              High bid: {auction.highBidderId ? `${money(auction.currentBid)} by ${highName}` : 'none yet'}
              <br />
              Now bidding: {activeName}
            </p>
            {myBidTurn ? (
              <div className="dock-row">
                <label className="field">
                  <span>Your bid</span>
                  <input
                    type="number"
                    value={liveBid || Math.max(auction.minBid, auction.currentBid + 1000)}
                    onChange={(event) => setLiveBid(Number(event.target.value))}
                  />
                </label>
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="place-bid"
                  onClick={() => onAction('auctionBid', {
                    companyId: viewerCompanyId,
                    amount: liveBid || Math.max(auction.minBid, auction.currentBid + 1000),
                  })}
                >
                  Bid
                </button>
                <button
                  type="button"
                  className="btn"
                  data-testid="auction-pass"
                  onClick={() => onAction('auctionPass', { companyId: viewerCompanyId })}
                >
                  Pass bid
                </button>
              </div>
            ) : (
              <p className="muted">Waiting for {activeName} to bid or pass.</p>
            )}
            {canRecord && auction.highBidderId ? (
              <div className="setup-actions" style={{ marginTop: 12 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="confirm-lease"
                  onClick={() => onAction('buyLease', {
                    winnerId: auction.highBidderId,
                    holes: auction.holes,
                    bid: auction.currentBid,
                  })}
                >
                  Award lease
                </button>
              </div>
            ) : null}
          </>
        )}
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  )
}

export function DrillPanel({
  table,
  viewerCompanyId,
  cashOnHand,
  onAction,
  onClose,
}: {
  table: PublicTable
  viewerCompanyId: string
  cashOnHand?: number
  onAction: (type: string, payload?: Record<string, unknown>) => void
  onClose: () => void
}) {
  const [terrain, setTerrain] = useState<Terrain>('land')
  const [depth, setDepth] = useState<DrillDepth>('L1')
  const [outcome, setOutcome] = useState<'wet' | 'dry'>('wet')
  const [struckLevel, setStruckLevel] = useState<StruckLevel>(1)
  const [ownerId, setOwnerId] = useState(viewerCompanyId)
  const owner = table.seating.find((company) => company.id === ownerId) ?? table.seating[0]
  const [leaseId, setLeaseId] = useState(owner?.leases[0]?.id ?? '')
  const [deepening, setDeepening] = useState(false)
  const deepeningFrom = deepening ? (depth === 'L3' ? 'L2' : 'L1') : undefined
  const cost = publicDrillCost(terrain, depth, table.rules, deepeningFrom)
  const money = (value: number) => formatMoney(value, table.currencySymbol)
  const owners = useMemo(() => table.seating, [table.seating])

  function chooseOwner(nextId: string) {
    setOwnerId(nextId)
    const nextOwner = table.seating.find((company) => company.id === nextId)
    setLeaseId(nextOwner?.leases[0]?.id ?? '')
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()}>
        <h2>Drill</h2>
        <p className="muted">
          This drill costs {money(cost)}.
          {cashOnHand == null ? '' : ` Cash on hand: ${money(cashOnHand)}.`}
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
              <div className="muted">{money(table.rules.drill[terrain][item.id].cost)}</div>
            </button>
          ))}
        </div>
        <div className="choice-grid" style={{ marginTop: 8 }}>
          <button type="button" className={`choice ${outcome === 'wet' ? 'selected' : ''}`} onClick={() => setOutcome('wet')}>Oil struck</button>
          <button type="button" className={`choice ${outcome === 'dry' ? 'selected' : ''}`} onClick={() => setOutcome('dry')}>Dry</button>
        </div>
        {outcome === 'wet' ? (
          <div className="choice-grid" style={{ marginTop: 8 }}>
            {([1, 2, 3] as StruckLevel[]).map((level) => (
              <button key={level} type="button" className={`choice ${struckLevel === level ? 'selected' : ''}`} onClick={() => setStruckLevel(level)}>
                Struck level {level}
              </button>
            ))}
          </div>
        ) : null}
        <label className="field" style={{ marginTop: 10 }}>
          <span>Lease owner</span>
          <select value={ownerId} onChange={(event) => chooseOwner(event.target.value)}>
            {owners.map((company: PublicCompany) => (
              <option key={company.id} value={company.id}>
                {company.id === viewerCompanyId ? `${company.name} (own lease)` : `${company.name} (another company's lease)`}
              </option>
            ))}
          </select>
        </label>
        {owner && owner.leases.length > 0 ? (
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
        ) : (
          <div className="alert bad">That company has no lease on the public table yet.</div>
        )}
        {depth === 'L2' || depth === 'L3' ? (
          <div className="toggle">
            <span>Deepening a previously dry hole</span>
            <input type="checkbox" checked={deepening} onChange={(event) => setDeepening(event.target.checked)} />
          </div>
        ) : null}
        {cashOnHand != null && cost > cashOnHand ? <div className="alert bad">This drill costs more cash than the cash on hand.</div> : null}
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onClose}>Cancel</button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="confirm-drill"
            disabled={!leaseId}
            onClick={() => {
              onAction('drill', {
                ownerId,
                terrain,
                depth,
                outcome,
                struckLevel: outcome === 'wet' ? struckLevel : undefined,
                leaseId: leaseId || undefined,
                deepeningFrom,
              })
              onClose()
            }}
          >
            Record drill
          </button>
        </div>
      </div>
    </div>
  )
}
