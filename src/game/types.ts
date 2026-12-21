export type DrillDepth = 'L1' | 'L2' | 'L3' | 'DIRECT3' | 'FULL'
export type Terrain = 'land' | 'offshore'
export type StruckLevel = 1 | 2 | 3
export type DeepeningRule = 'full' | 'difference'
export type TieBreak = 'shared' | 'higherCash' | 'higherSalary'
export type EndMode = 'timer' | 'manual'
export type TurnPhase = 'salary' | 'action'
export type LoanStatus = 'none' | 'active' | 'repaying' | 'repaid'
export type GameStatus = 'playing' | 'ended'

export interface DrillRow {
  cost: number
  salaryIncrease: number | null
}

export interface DrillTable {
  land: Record<DrillDepth, DrillRow>
  offshore: Record<DrillDepth, DrillRow>
}

export interface Settings {
  startingCash: number
  startingSalary: number
  drill: DrillTable
  minBidPerHole: number
  smallLeaseMaxHoles: number
  largeLeaseMinBid: number
  loanAmount: number
  loanRepaymentPerTurn: number
  loanTotalRepayment: number
  loanDryAttemptsMin: number
  loanSalaryBelow: number
  loanCashBelow: number
  loanRepaymentSalaryMin: number
  netWorthMultiplier: number
  collectSalaryFirstRound: boolean
  deepeningCostRule: DeepeningRule
  allowNegativeCash: boolean
  allowPlayerTransfers: boolean
  enforceThreeLeaseWarning: boolean
  blockInsufficientFunds: boolean
  currencySymbol: string
  tieBreak: TieBreak
  bankerOnlyActions: boolean
}

export interface LeaseRecord {
  id: string
  holes: number
  drills: number
  roundBought: number
}

export interface WellRecord {
  id: string
  terrain: Terrain
  depth: DrillDepth
  outcome: 'wet' | 'dry'
  struckLevel?: StruckLevel
  leaseId?: string
  drilledById: string
  ownerId: string
}

export interface LoanState {
  taken: boolean
  repaid: number
  totalDue: number
  status: LoanStatus
}

export interface Company {
  id: string
  name: string
  color: string
  cash: number
  salary: number
  leases: LeaseRecord[]
  wells: WellRecord[]
  dryAttempts: number
  loan: LoanState
}

export interface TimerState {
  mode: EndMode
  durationMs: number
  remainingMs: number
  running: boolean
  lastStartedAt: number | null
}

export interface AuctionState {
  drawerId: string
  holes: number
  minBid: number
  currentBid: number
  highBidderId: string | null
  passedIds: string[]
  activeBidderId: string
}

export interface TxRecord {
  id: string
  timestamp: number
  round: number
  companyId: string
  companyName: string
  action: string
  amount: number
  cashBefore: number
  cashAfter: number
  salaryBefore: number
  salaryAfter: number
  note: string
  eventId: string
}

interface EventBase {
  id: string
  ts: number
}

export type GameEvent =
  | (EventBase & { type: 'COLLECT_SALARY'; companyId: string; amount: number })
  | (EventBase & { type: 'REPAY_LOAN'; companyId: string; amount: number })
  | (EventBase & {
      type: 'BUY_LEASE'
      drawerId: string
      winnerId: string
      holes: number
      bid: number
      leaseId: string
    })
  | (EventBase & { type: 'OVERBID'; companyId: string; forfeited: number })
  | (EventBase & {
      type: 'DRILL'
      drillerId: string
      ownerId: string
      terrain: Terrain
      depth: DrillDepth
      cost: number
      outcome: 'wet' | 'dry'
      struckLevel?: StruckLevel
      salaryIncrease: number
      leaseId?: string
      wellId: string
      deepeningFrom?: DrillDepth
    })
  | (EventBase & { type: 'PASS'; companyId: string })
  | (EventBase & {
      type: 'LOAN'
      companyId: string
      amount: number
      totalDue: number
    })
  | (EventBase & {
      type: 'TRANSFER'
      fromId: string
      toId: string
      amount: number
      note: string
    })
  | (EventBase & {
      type: 'ADJUST'
      companyId: string
      cashDelta: number
      salaryDelta: number
      dryAttemptsDelta: number
      note: string
    })
  | (EventBase & { type: 'END_GAME'; reason: string })
  | (EventBase & { type: 'UPDATE_SETTINGS'; settings: Settings })
  | (EventBase & {
      type: 'RENAME_COMPANY'
      companyId: string
      name: string
      color: string
    })

export interface GameState {
  id: string
  createdAt: number
  name: string
  companies: Company[]
  initialCompanies: Company[]
  initialSettings: Settings
  bankerId: string
  seating: string[]
  currentIndex: number
  round: number
  phase: TurnPhase
  salaryCollected: boolean
  settings: Settings
  timer: TimerState
  roundLimit: number | null
  events: GameEvent[]
  transactions: TxRecord[]
  auction: AuctionState | null
  status: GameStatus
  endedReason: string | null
}

export interface SetupCompany {
  name: string
  color: string
  isBanker: boolean
}

export interface SetupInput {
  companies: SetupCompany[]
  settings: Settings
  endMode: EndMode
  durationMinutes: number
  roundLimit: number | null
  gameName: string
}

export interface RankedCompany {
  company: Company
  rank: number
  salaryTimes: number
  netWorth: number
  tied: boolean
}

export interface ActionResult {
  ok: boolean
  error?: string
  warning?: string
  state?: GameState
}
