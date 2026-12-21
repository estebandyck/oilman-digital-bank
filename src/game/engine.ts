import { cloneSettings, OFFICIAL_SETTINGS } from './defaults'
import { newId } from './format'
import type {
  ActionResult,
  AuctionState,
  Company,
  DrillDepth,
  GameEvent,
  GameState,
  LeaseRecord,
  RankedCompany,
  Settings,
  SetupInput,
  StruckLevel,
  Terrain,
  TimerState,
  TxRecord,
  WellRecord,
} from './types'

export function minBidForHoles(holes: number, settings: Settings): number {
  if (!Number.isFinite(holes) || holes < 1 || holes > 9) {
    throw new Error('Lease hole count must be between 1 and 9.')
  }
  if (holes <= settings.smallLeaseMaxHoles) {
    return settings.minBidPerHole * holes
  }
  return settings.largeLeaseMinBid
}

export function safeMinBid(holes: number, settings: Settings): number | null {
  if (!Number.isInteger(holes) || holes < 1 || holes > 9) return null
  return minBidForHoles(holes, settings)
}

export function levelFromDepth(depth: DrillDepth): StruckLevel | null {
  if (depth === 'L1') return 1
  if (depth === 'L2') return 2
  if (depth === 'L3') return 3
  return null
}

export function depthFromLevel(level: StruckLevel): DrillDepth {
  if (level === 1) return 'L1'
  if (level === 2) return 'L2'
  return 'L3'
}

export function salaryIncreaseFor(
  terrain: Terrain,
  struckLevel: StruckLevel,
  settings: Settings,
): number {
  return settings.drill[terrain][depthFromLevel(struckLevel)].salaryIncrease ?? 0
}

export function listedDrillCost(
  terrain: Terrain,
  depth: DrillDepth,
  settings: Settings,
): number {
  return settings.drill[terrain][depth].cost
}

export function drillCostFor(
  terrain: Terrain,
  depth: DrillDepth,
  settings: Settings,
  deepeningFrom?: DrillDepth,
): number {
  const listed = listedDrillCost(terrain, depth, settings)
  if (
    settings.deepeningCostRule === 'difference' &&
    deepeningFrom &&
    (depth === 'L2' || depth === 'L3')
  ) {
    const prior = listedDrillCost(terrain, deepeningFrom, settings)
    return Math.max(0, listed - prior)
  }
  return listed
}

export function salaryTimes(company: Company, settings: Settings): number {
  return company.salary * settings.netWorthMultiplier
}

export function projectedNetWorth(company: Company, settings: Settings): number {
  return salaryTimes(company, settings) + company.cash
}

export function loanEligible(company: Company, settings: Settings): boolean {
  return (
    !company.loan.taken &&
    company.dryAttempts >= settings.loanDryAttemptsMin &&
    company.salary < settings.loanSalaryBelow &&
    company.cash < settings.loanCashBelow
  )
}

export function repaymentDue(company: Company, settings: Settings): boolean {
  return (
    company.loan.taken &&
    company.loan.status !== 'repaid' &&
    company.loan.repaid < company.loan.totalDue &&
    company.salary >= settings.loanRepaymentSalaryMin
  )
}

export function remainingLoan(company: Company): number {
  if (!company.loan.taken) return 0
  return Math.max(0, company.loan.totalDue - company.loan.repaid)
}

export function wellCounts(company: Company) {
  const empty = () => ({ wet: 0, dry: 0 })
  const counts = {
    land: { L1: empty(), L2: empty(), L3: empty() },
    offshore: { L1: empty(), L2: empty(), L3: empty() },
  }
  for (const well of company.wells) {
    const level = well.outcome === 'wet' ? well.struckLevel : levelFromDepth(well.depth) ?? 3
    const key = level === 1 ? 'L1' : level === 2 ? 'L2' : 'L3'
    counts[well.terrain][key][well.outcome] += 1
  }
  return counts
}

export function leaseDrillWarning(company: Company, settings: Settings): string | null {
  if (!settings.enforceThreeLeaseWarning) return null
  if (company.leases.length < 3) return null
  if (company.leases.length === 3) {
    const undrilled = company.leases.filter((lease) => lease.drills < 1)
    if (undrilled.length > 0) {
      return `${company.name} owns 3 leases and must drill one hole in each lease before bidding again.`
    }
    return null
  }
  const latest = company.leases[company.leases.length - 1]
  if (latest && latest.drills < 1) {
    return `${company.name} must drill the newest lease before buying another.`
  }
  return null
}

export function rankCompanies(companies: Company[], settings: Settings): RankedCompany[] {
  const scored = companies.map((company) => ({
    company,
    salaryTimes: salaryTimes(company, settings),
    netWorth: projectedNetWorth(company, settings),
  }))

  scored.sort((a, b) => {
    if (b.netWorth !== a.netWorth) return b.netWorth - a.netWorth
    if (settings.tieBreak === 'higherCash' && b.company.cash !== a.company.cash) {
      return b.company.cash - a.company.cash
    }
    if (settings.tieBreak === 'higherSalary' && b.company.salary !== a.company.salary) {
      return b.company.salary - a.company.salary
    }
    return a.company.name.localeCompare(b.company.name)
  })

  const ranked: RankedCompany[] = []
  for (let i = 0; i < scored.length; i += 1) {
    const current = scored[i]
    const previous = ranked[i - 1]
    const tiedWithPrevious =
      previous !== undefined &&
      previous.netWorth === current.netWorth &&
      (settings.tieBreak === 'shared' ||
        (settings.tieBreak === 'higherCash' &&
          previous.company.cash === current.company.cash) ||
        (settings.tieBreak === 'higherSalary' &&
          previous.company.salary === current.company.salary))
    ranked.push({
      company: current.company,
      salaryTimes: current.salaryTimes,
      netWorth: current.netWorth,
      rank: tiedWithPrevious ? previous.rank : i + 1,
      tied: false,
    })
  }

  for (const row of ranked) {
    row.tied = ranked.filter((other) => other.rank === row.rank).length > 1
  }
  return ranked
}

export function currentCompany(state: GameState): Company {
  const id = state.seating[state.currentIndex]
  const company = state.companies.find((item) => item.id === id)
  if (!company) throw new Error('Current company is missing.')
  return company
}

export function companyById(state: GameState, id: string): Company {
  const company = state.companies.find((item) => item.id === id)
  if (!company) throw new Error('Company not found.')
  return company
}

export function salaryRequiredThisRound(state: GameState): boolean {
  if (state.round === 1 && !state.settings.collectSalaryFirstRound) return false
  return true
}

export function remainingTimerMs(timer: TimerState, now = Date.now()): number {
  if (timer.mode !== 'timer') return timer.remainingMs
  if (!timer.running || timer.lastStartedAt == null) return Math.max(0, timer.remainingMs)
  return Math.max(0, timer.remainingMs - (now - timer.lastStartedAt))
}

function emptyLoan(): Company['loan'] {
  return { taken: false, repaid: 0, totalDue: 0, status: 'none' }
}

function makeCompany(
  name: string,
  color: string,
  settings: Settings,
): Company {
  return {
    id: newId(),
    name: name.trim() || 'Unnamed Company',
    color,
    cash: settings.startingCash,
    salary: settings.startingSalary,
    leases: [],
    wells: [],
    dryAttempts: 0,
    loan: emptyLoan(),
  }
}

function seatingFromBanker(companies: Company[], bankerId: string): string[] {
  const index = companies.findIndex((company) => company.id === bankerId)
  if (index < 0) return companies.map((company) => company.id)
  return [...companies.slice(index), ...companies.slice(0, index)].map((company) => company.id)
}

function beginTurn(state: GameState): GameState {
  const needSalary = salaryRequiredThisRound(state)
  return {
    ...state,
    phase: needSalary ? 'salary' : 'action',
    salaryCollected: !needSalary,
    auction: null,
  }
}

function advanceTurn(state: GameState): GameState {
  const nextIndex = (state.currentIndex + 1) % state.seating.length
  let round = state.round
  if (nextIndex === 0) round += 1
  if (state.roundLimit != null && round > state.roundLimit) {
    return {
      ...state,
      status: 'ended',
      endedReason: `Round limit of ${state.roundLimit} reached.`,
      auction: null,
      timer: pauseTimer(state.timer),
    }
  }
  return beginTurn({
    ...state,
    currentIndex: nextIndex,
    round,
    auction: null,
  })
}

export function pauseTimer(timer: TimerState, now = Date.now()): TimerState {
  if (timer.mode !== 'timer' || !timer.running) {
    return { ...timer, remainingMs: remainingTimerMs(timer, now), running: false, lastStartedAt: null }
  }
  return {
    ...timer,
    remainingMs: remainingTimerMs(timer, now),
    running: false,
    lastStartedAt: null,
  }
}

export function resumeTimer(timer: TimerState, now = Date.now()): TimerState {
  if (timer.mode !== 'timer' || timer.remainingMs <= 0) return timer
  return { ...timer, running: true, lastStartedAt: now }
}

function cloneCompany(company: Company): Company {
  return structuredClone(company)
}

function replaceCompany(state: GameState, next: Company): GameState {
  return {
    ...state,
    companies: state.companies.map((company) => (company.id === next.id ? next : company)),
  }
}

function canSpend(company: Company, amount: number, settings: Settings): string | null {
  if (amount <= company.cash) return null
  if (settings.allowNegativeCash || !settings.blockInsufficientFunds) return null
  return `${company.name} has ${company.cash.toLocaleString('en-US')} cash and cannot cover ${amount.toLocaleString('en-US')}.`
}

function txFrom(
  state: GameState,
  event: GameEvent,
  company: Company,
  action: string,
  amount: number,
  before: Company,
  note: string,
): TxRecord {
  return {
    id: newId(),
    timestamp: event.ts,
    round: state.round,
    companyId: company.id,
    companyName: company.name,
    action,
    amount,
    cashBefore: before.cash,
    cashAfter: company.cash,
    salaryBefore: before.salary,
    salaryAfter: company.salary,
    note,
    eventId: event.id,
  }
}

function withTx(state: GameState, records: TxRecord[]): GameState {
  return { ...state, transactions: [...state.transactions, ...records] }
}

function loanStatusAfter(company: Company, settings: Settings): Company['loan']['status'] {
  if (!company.loan.taken) return 'none'
  if (company.loan.repaid >= company.loan.totalDue) return 'repaid'
  if (company.salary >= settings.loanRepaymentSalaryMin) return 'repaying'
  return 'active'
}

export function createGame(input: SetupInput): GameState {
  if (input.companies.length < 2) {
    throw new Error('The Oilman Game needs at least 2 companies.')
  }
  const settings = cloneSettings(input.settings)
  const companies = input.companies.map((company) =>
    makeCompany(company.name, company.color, settings),
  )
  const bankerIndex = Math.max(
    0,
    input.companies.findIndex((company) => company.isBanker),
  )
  const bankerId = companies[bankerIndex]?.id ?? companies[0].id
  const durationMs = Math.max(1, input.durationMinutes) * 60_000
  const timer: TimerState = {
    mode: input.endMode,
    durationMs,
    remainingMs: durationMs,
    running: input.endMode === 'timer',
    lastStartedAt: input.endMode === 'timer' ? Date.now() : null,
  }

  const base: GameState = {
    id: newId(),
    createdAt: Date.now(),
    name: input.gameName.trim() || 'Oilman Game',
    companies,
    initialCompanies: companies.map(cloneCompany),
    initialSettings: cloneSettings(settings),
    bankerId,
    seating: seatingFromBanker(companies, bankerId),
    currentIndex: 0,
    round: 1,
    phase: 'action',
    salaryCollected: true,
    settings,
    timer,
    roundLimit: input.roundLimit,
    events: [],
    transactions: [],
    auction: null,
    status: 'playing',
    endedReason: null,
  }
  return beginTurn(base)
}

function applyCollectSalary(state: GameState, event: Extract<GameEvent, { type: 'COLLECT_SALARY' }>): GameState {
  const before = companyById(state, event.companyId)
  const next = cloneCompany(before)
  next.cash += event.amount
  next.loan.status = loanStatusAfter(next, state.settings)
  let updated = replaceCompany(state, next)
  updated = withTx(
    updated,
    [
      txFrom(
        state,
        event,
        next,
        'Collect salary',
        event.amount,
        before,
        `Salary paid at ${before.salary.toLocaleString('en-US')}`,
      ),
    ],
  )
  return { ...updated, phase: 'action', salaryCollected: true }
}

function applyRepay(state: GameState, event: Extract<GameEvent, { type: 'REPAY_LOAN' }>): GameState {
  const before = companyById(state, event.companyId)
  const next = cloneCompany(before)
  next.cash -= event.amount
  next.loan.repaid += event.amount
  next.loan.status = loanStatusAfter(next, state.settings)
  const updated = replaceCompany(state, next)
  return withTx(updated, [
    txFrom(
      state,
      event,
      next,
      'Loan repayment',
      -event.amount,
      before,
      `Repaid ${next.loan.repaid.toLocaleString('en-US')} of ${next.loan.totalDue.toLocaleString('en-US')}`,
    ),
  ])
}

function applyBuyLease(state: GameState, event: Extract<GameEvent, { type: 'BUY_LEASE' }>): GameState {
  const before = companyById(state, event.winnerId)
  const next = cloneCompany(before)
  next.cash -= event.bid
  const lease: LeaseRecord = {
    id: event.leaseId,
    holes: event.holes,
    drills: 0,
    roundBought: state.round,
  }
  next.leases = [...next.leases, lease]
  let updated = replaceCompany(state, next)
  const drawer = companyById(state, event.drawerId)
  updated = withTx(updated, [
    txFrom(
      state,
      event,
      next,
      'Buy lease',
      -event.bid,
      before,
      `${event.holes}-hole lease drawn by ${drawer.name}`,
    ),
  ])
  return advanceTurn(updated)
}

function applyOverbid(state: GameState, event: Extract<GameEvent, { type: 'OVERBID' }>): GameState {
  const before = companyById(state, event.companyId)
  const next = cloneCompany(before)
  next.cash = 0
  const updated = replaceCompany(state, next)
  return withTx(updated, [
    txFrom(
      state,
      event,
      next,
      'Overbid penalty',
      -event.forfeited,
      before,
      'All cash forfeited to the bank',
    ),
  ])
}

function applyDrill(state: GameState, event: Extract<GameEvent, { type: 'DRILL' }>): GameState {
  const drillerBefore = companyById(state, event.drillerId)
  const ownerBefore = companyById(state, event.ownerId)
  const driller = cloneCompany(drillerBefore)
  const owner = event.ownerId === event.drillerId ? driller : cloneCompany(ownerBefore)

  driller.cash -= event.cost
  if (event.outcome === 'dry') {
    driller.dryAttempts += 1
  } else {
    owner.salary += event.salaryIncrease
    owner.loan.status = loanStatusAfter(owner, state.settings)
  }

  const well: WellRecord = {
    id: event.wellId,
    terrain: event.terrain,
    depth: event.depth,
    outcome: event.outcome,
    struckLevel: event.struckLevel,
    leaseId: event.leaseId,
    drilledById: event.drillerId,
    ownerId: event.ownerId,
  }
  owner.wells = [...owner.wells, well]
  if (event.leaseId) {
    owner.leases = owner.leases.map((lease) =>
      lease.id === event.leaseId ? { ...lease, drills: lease.drills + 1 } : lease,
    )
  }

  let updated = replaceCompany(state, driller)
  if (owner.id !== driller.id) updated = replaceCompany(updated, owner)

  const records: TxRecord[] = [
    txFrom(
      state,
      event,
      driller,
      event.outcome === 'wet' ? 'Drill · oil struck' : 'Drill · dry',
      -event.cost,
      drillerBefore,
      `${event.terrain} ${event.depth}${event.ownerId !== event.drillerId ? ` on ${ownerBefore.name}'s lease` : ''}`,
    ),
  ]
  if (event.outcome === 'wet' && event.ownerId !== event.drillerId) {
    records.push(
      txFrom(
        state,
        event,
        owner,
        'Salary increase · leased hole',
        event.salaryIncrease,
        ownerBefore,
        `Oil struck by ${drillerBefore.name}`,
      ),
    )
  } else if (event.outcome === 'wet') {
    records[0] = {
      ...records[0],
      salaryAfter: driller.salary,
      note: `${records[0].note}; salary +${event.salaryIncrease.toLocaleString('en-US')}`,
    }
  }

  updated = withTx(updated, records)
  return advanceTurn(updated)
}

function applyPass(state: GameState, event: Extract<GameEvent, { type: 'PASS' }>): GameState {
  const company = companyById(state, event.companyId)
  const updated = withTx(state, [
    txFrom(
      state,
      event,
      company,
      'Pass',
      0,
      company,
      state.round === 1 && !state.settings.collectSalaryFirstRound
        ? 'Passed in the first round'
        : 'Salary only this turn',
    ),
  ])
  return advanceTurn(updated)
}

function applyLoan(state: GameState, event: Extract<GameEvent, { type: 'LOAN' }>): GameState {
  const before = companyById(state, event.companyId)
  const next = cloneCompany(before)
  next.cash += event.amount
  next.loan = {
    taken: true,
    repaid: 0,
    totalDue: event.totalDue,
    status: next.salary >= state.settings.loanRepaymentSalaryMin ? 'repaying' : 'active',
  }
  const updated = replaceCompany(state, next)
  return withTx(updated, [
    txFrom(
      state,
      event,
      next,
      'Destitute loan',
      event.amount,
      before,
      `Repay ${event.totalDue.toLocaleString('en-US')} once salary reaches the trigger`,
    ),
  ])
}

function applyTransfer(state: GameState, event: Extract<GameEvent, { type: 'TRANSFER' }>): GameState {
  const fromBefore = companyById(state, event.fromId)
  const toBefore = companyById(state, event.toId)
  const from = cloneCompany(fromBefore)
  const to = cloneCompany(toBefore)
  from.cash -= event.amount
  to.cash += event.amount
  let updated = replaceCompany(state, from)
  updated = replaceCompany(updated, to)
  return withTx(updated, [
    txFrom(state, event, from, 'Transfer out', -event.amount, fromBefore, event.note),
    txFrom(state, event, to, 'Transfer in', event.amount, toBefore, event.note),
  ])
}

function applyAdjust(state: GameState, event: Extract<GameEvent, { type: 'ADJUST' }>): GameState {
  const before = companyById(state, event.companyId)
  const next = cloneCompany(before)
  next.cash += event.cashDelta
  next.salary += event.salaryDelta
  next.dryAttempts = Math.max(0, next.dryAttempts + event.dryAttemptsDelta)
  next.loan.status = loanStatusAfter(next, state.settings)
  const updated = replaceCompany(state, next)
  return withTx(updated, [
    txFrom(
      state,
      event,
      next,
      'Manual adjustment',
      event.cashDelta,
      before,
      event.dryAttemptsDelta
        ? `${event.note} · dry attempts ${event.dryAttemptsDelta > 0 ? '+' : ''}${event.dryAttemptsDelta}`
        : event.note,
    ),
  ])
}

export function applyEvent(state: GameState, event: GameEvent): GameState {
  const withEvent = { ...state, events: [...state.events, event] }
  switch (event.type) {
    case 'COLLECT_SALARY':
      return applyCollectSalary(withEvent, event)
    case 'REPAY_LOAN':
      return applyRepay(withEvent, event)
    case 'BUY_LEASE':
      return applyBuyLease(withEvent, event)
    case 'OVERBID':
      return applyOverbid(withEvent, event)
    case 'DRILL':
      return applyDrill(withEvent, event)
    case 'PASS':
      return applyPass(withEvent, event)
    case 'LOAN':
      return applyLoan(withEvent, event)
    case 'TRANSFER':
      return applyTransfer(withEvent, event)
    case 'ADJUST':
      return applyAdjust(withEvent, event)
    case 'END_GAME':
      return {
        ...withEvent,
        status: 'ended',
        endedReason: event.reason,
        auction: null,
        timer: pauseTimer(withEvent.timer, event.ts),
        transactions: [
          ...withEvent.transactions,
          {
            id: newId(),
            timestamp: event.ts,
            round: withEvent.round,
            companyId: currentCompany(withEvent).id,
            companyName: currentCompany(withEvent).name,
            action: 'End game',
            amount: 0,
            cashBefore: currentCompany(withEvent).cash,
            cashAfter: currentCompany(withEvent).cash,
            salaryBefore: currentCompany(withEvent).salary,
            salaryAfter: currentCompany(withEvent).salary,
            note: event.reason,
            eventId: event.id,
          },
        ],
      }
    case 'UPDATE_SETTINGS':
      return { ...withEvent, settings: cloneSettings(event.settings) }
    case 'RENAME_COMPANY':
      return {
        ...withEvent,
        companies: withEvent.companies.map((company) =>
          company.id === event.companyId
            ? { ...company, name: event.name, color: event.color }
            : company,
        ),
        initialCompanies: withEvent.initialCompanies.map((company) =>
          company.id === event.companyId
            ? { ...company, name: event.name, color: event.color }
            : company,
        ),
      }
    default:
      return withEvent
  }
}

export function replayGame(base: GameState): GameState {
  const freshCompanies = base.initialCompanies.map(cloneCompany)
  let state: GameState = beginTurn({
    ...base,
    companies: freshCompanies,
    events: [],
    transactions: [],
    currentIndex: 0,
    round: 1,
    auction: null,
    status: 'playing',
    endedReason: null,
    settings: cloneSettings(base.initialSettings),
  })

  for (const event of base.events) {
    state = applyEvent(state, event)
  }

  return {
    ...state,
    timer: base.timer,
    auction: null,
    name: base.name,
    initialSettings: cloneSettings(base.initialSettings),
  }
}

function playingGuard(state: GameState): string | null {
  if (state.status !== 'playing') return 'The game has already ended.'
  return null
}

function turnGuard(state: GameState, companyId: string): string | null {
  const ended = playingGuard(state)
  if (ended) return ended
  if (currentCompany(state).id !== companyId) {
    return `It is ${currentCompany(state).name}'s turn.`
  }
  return null
}

export function collectSalary(state: GameState, companyId: string): ActionResult {
  const guard = turnGuard(state, companyId)
  if (guard) return { ok: false, error: guard }
  if (state.phase !== 'salary' || state.salaryCollected) {
    return { ok: false, error: 'Salary has already been collected this turn.' }
  }
  const company = companyById(state, companyId)
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'COLLECT_SALARY',
    companyId,
    amount: company.salary,
  }
  let next = applyEvent(state, event)
  let warning: string | undefined
  const afterSalary = companyById(next, companyId)
  if (repaymentDue(afterSalary, next.settings)) {
    const due = Math.min(next.settings.loanRepaymentPerTurn, remainingLoan(afterSalary))
    const spendError = canSpend(afterSalary, due, next.settings)
    if (spendError && !next.settings.allowNegativeCash) {
      warning = `${afterSalary.name} owes a ${due.toLocaleString('en-US')} loan repayment but does not have enough cash.`
    } else {
      const repay: GameEvent = {
        id: newId(),
        ts: Date.now(),
        type: 'REPAY_LOAN',
        companyId,
        amount: due,
      }
      next = applyEvent(next, repay)
      warning = `${afterSalary.name} repaid ${due.toLocaleString('en-US')} on the destitute loan.`
    }
  }
  return { ok: true, state: next, warning }
}

export function repayLoanNow(state: GameState, companyId: string): ActionResult {
  const ended = playingGuard(state)
  if (ended) return { ok: false, error: ended }
  const company = companyById(state, companyId)
  if (!repaymentDue(company, state.settings)) {
    return { ok: false, error: 'No loan repayment is due.' }
  }
  const due = Math.min(state.settings.loanRepaymentPerTurn, remainingLoan(company))
  const spendError = canSpend(company, due, state.settings)
  if (spendError) return { ok: false, error: spendError }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'REPAY_LOAN',
    companyId,
    amount: due,
  }
  return { ok: true, state: applyEvent(state, event) }
}

export function startAuction(state: GameState, holes: number): ActionResult {
  const actor = currentCompany(state)
  const guard = turnGuard(state, actor.id)
  if (guard) return { ok: false, error: guard }
  if (state.phase !== 'action') return { ok: false, error: 'Collect salary before putting a lease up for auction.' }
  if (holes < 1 || holes > 9) return { ok: false, error: 'A lease must have 1 to 9 holes.' }
  if (state.round === 1 && holes !== 9) {
    return { ok: false, error: 'First-round leases must have 9 holes.' }
  }
  const minBid = minBidForHoles(holes, state.settings)
  const leftIndex = (state.currentIndex + 1) % state.seating.length
  const auction: AuctionState = {
    drawerId: actor.id,
    holes,
    minBid,
    currentBid: 0,
    highBidderId: null,
    passedIds: [],
    activeBidderId: state.seating[leftIndex],
  }
  return { ok: true, state: { ...state, auction } }
}

export function auctionBid(state: GameState, companyId: string, amount: number): ActionResult {
  if (!state.auction) return { ok: false, error: 'No auction is open.' }
  if (state.auction.passedIds.includes(companyId)) {
    return { ok: false, error: 'A company that passed cannot re-enter this auction.' }
  }
  if (state.auction.activeBidderId !== companyId) {
    return { ok: false, error: 'It is not this company\'s turn to bid.' }
  }
  const floor = Math.max(state.auction.minBid, state.auction.currentBid + 1)
  if (amount < state.auction.minBid) {
    return { ok: false, error: `Opening bid must be at least ${state.auction.minBid.toLocaleString('en-US')}.` }
  }
  if (state.auction.currentBid > 0 && amount <= state.auction.currentBid) {
    return { ok: false, error: 'A new bid must beat the current high bid.' }
  }
  if (amount < floor && state.auction.currentBid === 0 && amount < state.auction.minBid) {
    return { ok: false, error: `Minimum bid is ${state.auction.minBid.toLocaleString('en-US')}.` }
  }
  const bidder = companyById(state, companyId)
  const warningParts: string[] = []
  const leaseWarn = leaseDrillWarning(bidder, state.settings)
  if (leaseWarn) warningParts.push(leaseWarn)
  if (amount > bidder.cash) {
    warningParts.push(`${bidder.name} bid more than cash on hand. If called, all cash is forfeited.`)
  }
  const bidState: GameState = {
    ...state,
    auction: {
      ...state.auction,
      currentBid: amount,
      highBidderId: companyId,
    },
  }
  return {
    ok: true,
    warning: warningParts.join(' ') || undefined,
    state: advanceAuctionTurn(bidState),
  }
}

export function auctionPass(state: GameState, companyId: string): ActionResult {
  if (!state.auction) return { ok: false, error: 'No auction is open.' }
  if (state.auction.activeBidderId !== companyId) {
    return { ok: false, error: 'It is not this company\'s turn to bid.' }
  }
  if (state.auction.passedIds.includes(companyId)) {
    return { ok: false, error: 'This company already passed.' }
  }
  const passedIds = [...state.auction.passedIds, companyId]
  return {
    ok: true,
    state: advanceAuctionTurn({
      ...state,
      auction: { ...state.auction, passedIds },
    }),
  }
}

export function advanceAuctionTurn(state: GameState): GameState {
  if (!state.auction) return state
  const auction = state.auction
  const stillIn = state.seating.filter((id) => !auction.passedIds.includes(id))
  if (auction.highBidderId && stillIn.length <= 1) {
    return state
  }
  if (!auction.highBidderId && stillIn.length === 0) {
    return state
  }
  let index = state.seating.indexOf(auction.activeBidderId)
  for (let step = 0; step < state.seating.length; step += 1) {
    index = (index + 1) % state.seating.length
    const candidate = state.seating[index]
    if (auction.passedIds.includes(candidate)) continue
    if (auction.highBidderId && candidate === auction.highBidderId && stillIn.length === 1) {
      return state
    }
    return { ...state, auction: { ...auction, activeBidderId: candidate } }
  }
  return state
}

export function buyLease(
  state: GameState,
  winnerId: string,
  holes: number,
  bid: number,
  drawerId = currentCompany(state).id,
): ActionResult {
  const ended = playingGuard(state)
  if (ended) return { ok: false, error: ended }
  if (state.phase !== 'action') {
    return { ok: false, error: 'Collect salary before recording a lease purchase.' }
  }
  if (currentCompany(state).id !== drawerId) {
    return { ok: false, error: `It is ${currentCompany(state).name}'s turn to act.` }
  }
  if (holes < 1 || holes > 9) return { ok: false, error: 'A lease must have 1 to 9 holes.' }
  if (state.round === 1 && holes !== 9) {
    return { ok: false, error: 'First-round leases must have 9 holes.' }
  }
  const minBid = minBidForHoles(holes, state.settings)
  if (bid < minBid) {
    return { ok: false, error: `Minimum bid for a ${holes}-hole lease is ${minBid.toLocaleString('en-US')}.` }
  }
  const winner = companyById(state, winnerId)
  const spendError = canSpend(winner, bid, state.settings)
  if (spendError) return { ok: false, error: spendError }
  const warnings: string[] = []
  const leaseWarn = leaseDrillWarning(winner, state.settings)
  if (leaseWarn) warnings.push(leaseWarn)
  if (bid > winner.cash) {
    warnings.push(`${winner.name} paid more than cash on hand.`)
  }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'BUY_LEASE',
    drawerId,
    winnerId,
    holes,
    bid,
    leaseId: newId(),
  }
  return { ok: true, state: applyEvent({ ...state, auction: null }, event), warning: warnings.join(' ') || undefined }
}

export function overbidPenalty(state: GameState, companyId: string): ActionResult {
  const ended = playingGuard(state)
  if (ended) return { ok: false, error: ended }
  const company = companyById(state, companyId)
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'OVERBID',
    companyId,
    forfeited: company.cash,
  }
  return { ok: true, state: applyEvent(state, event) }
}

export interface DrillInput {
  drillerId: string
  ownerId: string
  terrain: Terrain
  depth: DrillDepth
  outcome: 'wet' | 'dry'
  struckLevel?: StruckLevel
  leaseId?: string
  deepeningFrom?: DrillDepth
}

export function drillWell(state: GameState, input: DrillInput): ActionResult {
  const guard = turnGuard(state, input.drillerId)
  if (guard) return { ok: false, error: guard }
  if (state.phase !== 'action') return { ok: false, error: 'Collect salary before drilling.' }
  if (input.outcome === 'wet' && !input.struckLevel) {
    return { ok: false, error: 'Choose the level where oil was struck.' }
  }
  if (
    (input.depth === 'DIRECT3' || input.depth === 'FULL') &&
    input.outcome === 'wet' &&
    !input.struckLevel
  ) {
    return { ok: false, error: 'Direct-to-3rd and Full Depth strikes need the level where oil was found.' }
  }
  const struckLevel =
    input.outcome === 'wet'
      ? input.struckLevel ?? levelFromDepth(input.depth) ?? 3
      : undefined
  const cost = drillCostFor(input.terrain, input.depth, state.settings, input.deepeningFrom)
  const driller = companyById(state, input.drillerId)
  const spendError = canSpend(driller, cost, state.settings)
  if (spendError) return { ok: false, error: spendError }
  const owner = companyById(state, input.ownerId)
  if (input.leaseId && !owner.leases.some((lease) => lease.id === input.leaseId)) {
    return { ok: false, error: 'That lease does not belong to the selected owner.' }
  }
  const increase =
    input.outcome === 'wet' && struckLevel
      ? salaryIncreaseFor(input.terrain, struckLevel, state.settings)
      : 0
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'DRILL',
    drillerId: input.drillerId,
    ownerId: input.ownerId,
    terrain: input.terrain,
    depth: input.depth,
    cost,
    outcome: input.outcome,
    struckLevel,
    salaryIncrease: increase,
    leaseId: input.leaseId,
    wellId: newId(),
    deepeningFrom: input.deepeningFrom,
  }
  const warning =
    cost > driller.cash ? `${driller.name} drilled with less cash than the posted cost.` : undefined
  return { ok: true, state: applyEvent(state, event), warning }
}

export function passTurn(state: GameState, companyId: string): ActionResult {
  const guard = turnGuard(state, companyId)
  if (guard) return { ok: false, error: guard }
  if (state.phase !== 'action') return { ok: false, error: 'Collect salary before passing.' }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'PASS',
    companyId,
  }
  const warning =
    state.round === 1
      ? 'In the first round each company must draw a 9-hole lease under the official rules.'
      : undefined
  return { ok: true, state: applyEvent(state, event), warning }
}

export function takeDestituteLoan(state: GameState, companyId: string): ActionResult {
  const ended = playingGuard(state)
  if (ended) return { ok: false, error: ended }
  const company = companyById(state, companyId)
  if (!loanEligible(company, state.settings)) {
    return {
      ok: false,
      error: `Destitute loan requires ${state.settings.loanDryAttemptsMin} dry attempts, salary below ${state.settings.loanSalaryBelow.toLocaleString('en-US')}, cash below ${state.settings.loanCashBelow.toLocaleString('en-US')}, and no earlier loan.`,
    }
  }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'LOAN',
    companyId,
    amount: state.settings.loanAmount,
    totalDue: state.settings.loanTotalRepayment,
  }
  return { ok: true, state: applyEvent(state, event) }
}

export function transferCash(
  state: GameState,
  fromId: string,
  toId: string,
  amount: number,
  note: string,
): ActionResult {
  const ended = playingGuard(state)
  if (ended) return { ok: false, error: ended }
  if (!state.settings.allowPlayerTransfers) {
    return { ok: false, error: 'Player-to-player transfers are turned off in Settings.' }
  }
  if (fromId === toId) return { ok: false, error: 'Choose two different companies.' }
  if (amount <= 0) return { ok: false, error: 'Transfer amount must be greater than zero.' }
  const from = companyById(state, fromId)
  const spendError = canSpend(from, amount, state.settings)
  if (spendError) return { ok: false, error: spendError }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'TRANSFER',
    fromId,
    toId,
    amount,
    note: note.trim() || 'Player transfer',
  }
  return { ok: true, state: applyEvent(state, event) }
}

export function manualAdjust(
  state: GameState,
  companyId: string,
  cashDelta: number,
  salaryDelta: number,
  note: string,
  dryAttemptsDelta = 0,
): ActionResult {
  const ended = playingGuard(state)
  if (ended) return { ok: false, error: ended }
  if (!note.trim()) return { ok: false, error: 'A note is required for a manual adjustment.' }
  if (cashDelta === 0 && salaryDelta === 0 && dryAttemptsDelta === 0) {
    return { ok: false, error: 'Enter a cash, salary, or dry-attempt change.' }
  }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'ADJUST',
    companyId,
    cashDelta,
    salaryDelta,
    dryAttemptsDelta,
    note: note.trim(),
  }
  return { ok: true, state: applyEvent(state, event) }
}

export function updateSettings(state: GameState, settings: Settings): ActionResult {
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'UPDATE_SETTINGS',
    settings: cloneSettings(settings),
  }
  return { ok: true, state: applyEvent(state, event) }
}

export function renameCompany(
  state: GameState,
  companyId: string,
  name: string,
  color: string,
): ActionResult {
  if (!name.trim()) return { ok: false, error: 'Company name cannot be empty.' }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'RENAME_COMPANY',
    companyId,
    name: name.trim(),
    color,
  }
  return { ok: true, state: applyEvent(state, event) }
}

export function endGame(state: GameState, reason: string): ActionResult {
  if (state.status === 'ended') return { ok: false, error: 'The game has already ended.' }
  const event: GameEvent = {
    id: newId(),
    ts: Date.now(),
    type: 'END_GAME',
    reason,
  }
  return { ok: true, state: applyEvent(state, event) }
}

export function undoLast(state: GameState): ActionResult {
  if (state.events.length === 0) return { ok: false, error: 'There is nothing to undo.' }
  const events = state.events.slice(0, -1)
  const rebuilt = replayGame({ ...state, events, auction: null })
  return { ok: true, state: rebuilt }
}

export function undoEvent(state: GameState, eventId: string): ActionResult {
  const index = state.events.findIndex((event) => event.id === eventId)
  if (index < 0) return { ok: false, error: 'That transaction is no longer in the log.' }
  const events = state.events.filter((event) => event.id !== eventId)
  const rebuilt = replayGame({ ...state, events, auction: null })
  return { ok: true, state: rebuilt }
}

export function maybeEndOnTimer(state: GameState, now = Date.now()): GameState {
  if (state.status !== 'playing' || state.timer.mode !== 'timer') return state
  if (remainingTimerMs(state.timer, now) > 0) return state
  const ended = endGame(
    { ...state, timer: { ...pauseTimer(state.timer, now), remainingMs: 0 } },
    "Time's up.",
  )
  return ended.state ?? state
}

export function officialSettings(): Settings {
  return cloneSettings(OFFICIAL_SETTINGS)
}

export function exportLogCsv(state: GameState): string {
  const header = [
    'timestamp',
    'round',
    'company',
    'action',
    'amount',
    'cash_before',
    'cash_after',
    'salary_before',
    'salary_after',
    'note',
  ]
  const rows = state.transactions.map((tx) =>
    [
      new Date(tx.timestamp).toISOString(),
      tx.round,
      tx.companyName,
      tx.action,
      tx.amount,
      tx.cashBefore,
      tx.cashAfter,
      tx.salaryBefore,
      tx.salaryAfter,
      tx.note,
    ]
      .map((value) => {
        const text = String(value)
        return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
      })
      .join(','),
  )
  return [header.join(','), ...rows].join('\n')
}

export function nextAuctionBidderId(state: GameState): string | null {
  if (!state.auction) return null
  return state.auction.activeBidderId
}

export function auctionIsComplete(state: GameState): boolean {
  if (!state.auction) return false
  const stillIn = state.seating.filter((id) => !state.auction!.passedIds.includes(id))
  if (state.auction.highBidderId && stillIn.length <= 1) return true
  if (!state.auction.highBidderId && stillIn.length === 0) return true
  return false
}
