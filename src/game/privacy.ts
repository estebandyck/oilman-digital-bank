import { rankCompanies } from './engine'
import type { Company, DrillTable, GameState, LeaseRecord, RankedCompany, TxRecord } from './types'

export interface PublicLease {
  id: string
  holes: number
  drills: number
}

export interface PublicCompany {
  id: string
  name: string
  color: string
  isBanker: boolean
  isCurrent: boolean
  claimed: boolean
  leases: PublicLease[]
}

export interface PublicRules {
  drill: DrillTable
  minBidPerHole: number
  smallLeaseMaxHoles: number
  largeLeaseMinBid: number
  deepeningCostRule: GameState['settings']['deepeningCostRule']
}

export interface PublicTable {
  name: string
  round: number
  roundLimit: number | null
  phase: GameState['phase']
  currentCompanyId: string
  currentCompanyName: string
  bankerId: string
  status: GameState['status']
  endedReason: string | null
  timer: GameState['timer']
  auction: GameState['auction']
  seating: PublicCompany[]
  currencySymbol: string
  netWorthMultiplier: number
  bankerOnlyActions: boolean
  loanDryAttemptsMin: number
  loanSalaryBelow: number
  loanCashBelow: number
  rules: PublicRules
}

function publicLeases(leases: LeaseRecord[]): PublicLease[] {
  return leases.map((lease) => ({ id: lease.id, holes: lease.holes, drills: lease.drills }))
}

export interface PlayerView {
  role: 'player'
  code: string
  revision: number
  viewerCompanyId: string
  table: PublicTable
  self: Company
  ownTransactions: TxRecord[]
  finalRanking: RankedCompany[] | null
}

export interface HostView {
  role: 'host'
  code: string
  revision: number
  hideOtherBalances: boolean
  viewerCompanyId: string
  table: PublicTable
  self: Company
  game: GameState | null
  ownTransactions: TxRecord[]
  finalRanking: RankedCompany[] | null
}

export type ViewerSnapshot = PlayerView | HostView

export function publicCompany(
  company: Company,
  game: GameState,
  claimed: boolean,
): PublicCompany {
  const currentId = game.seating[game.currentIndex]
  return {
    id: company.id,
    name: company.name,
    color: company.color,
    isBanker: company.id === game.bankerId,
    isCurrent: company.id === currentId,
    claimed,
    leases: publicLeases(company.leases),
  }
}

export function publicTable(
  game: GameState,
  claimedIds: Set<string>,
): PublicTable {
  const current = game.companies.find((company) => company.id === game.seating[game.currentIndex])
  return {
    name: game.name,
    round: game.round,
    roundLimit: game.roundLimit,
    phase: game.phase,
    currentCompanyId: current?.id ?? game.bankerId,
    currentCompanyName: current?.name ?? 'Banker',
    bankerId: game.bankerId,
    status: game.status,
    endedReason: game.endedReason,
    timer: game.timer,
    auction: game.auction,
    seating: game.seating.map((id) => {
      const company = game.companies.find((item) => item.id === id)!
      return publicCompany(company, game, claimedIds.has(id))
    }),
    currencySymbol: game.settings.currencySymbol,
    netWorthMultiplier: game.settings.netWorthMultiplier,
    bankerOnlyActions: Boolean(game.settings.bankerOnlyActions),
    loanDryAttemptsMin: game.settings.loanDryAttemptsMin,
    loanSalaryBelow: game.settings.loanSalaryBelow,
    loanCashBelow: game.settings.loanCashBelow,
    rules: {
      drill: structuredClone(game.settings.drill),
      minBidPerHole: game.settings.minBidPerHole,
      smallLeaseMaxHoles: game.settings.smallLeaseMaxHoles,
      largeLeaseMinBid: game.settings.largeLeaseMinBid,
      deepeningCostRule: game.settings.deepeningCostRule,
    },
  }
}

export function ownTransactions(game: GameState, companyId: string): TxRecord[] {
  return game.transactions.filter((tx) => tx.companyId === companyId)
}

export function playerView(
  code: string,
  revision: number,
  game: GameState,
  companyId: string,
  claimedIds: Set<string>,
): PlayerView {
  const self = game.companies.find((company) => company.id === companyId)
  if (!self) throw new Error('Company not found.')
  const ended = game.status === 'ended'
  return {
    role: 'player',
    code,
    revision,
    viewerCompanyId: companyId,
    table: publicTable(game, claimedIds),
    self: structuredClone(self),
    ownTransactions: ownTransactions(game, companyId),
    finalRanking: ended ? rankCompanies(game.companies, game.settings) : null,
  }
}

export function hostView(
  code: string,
  revision: number,
  game: GameState,
  hideOtherBalances: boolean,
  claimedIds: Set<string>,
): HostView {
  const self = game.companies.find((company) => company.id === game.bankerId)!
  const ended = game.status === 'ended'
  const revealAll = ended || !hideOtherBalances
  return {
    role: 'host',
    code,
    revision,
    hideOtherBalances,
    viewerCompanyId: game.bankerId,
    table: publicTable(game, claimedIds),
    self: structuredClone(self),
    game: revealAll ? structuredClone(game) : null,
    ownTransactions: revealAll ? game.transactions : ownTransactions(game, game.bankerId),
    finalRanking: ended ? rankCompanies(game.companies, game.settings) : null,
  }
}

export function payloadLeaksPrivateBalances(
  payload: unknown,
  game: GameState,
  viewerCompanyId: string | null,
): string[] {
  if (game.status === 'ended') return []
  const leaks: string[] = []

  const visit = (value: unknown, path: string) => {
    if (!value || typeof value !== 'object') return
    if (Array.isArray(value)) {
      value.forEach((item, index) => visit(item, `${path}[${index}]`))
      return
    }
    const record = value as Record<string, unknown>
    const id = typeof record.id === 'string' ? record.id : null
    const looksLikeCompany =
      id != null &&
      game.companies.some((company) => company.id === id) &&
      ('cash' in record || 'salary' in record || 'loan' in record || 'dryAttempts' in record)
    if (looksLikeCompany && id !== viewerCompanyId) {
      leaks.push(`${path} exposes private bank fields for ${id}`)
    }
    if (
      typeof record.companyId === 'string' &&
      record.companyId !== viewerCompanyId &&
      ('cashBefore' in record || 'cashAfter' in record || 'salaryBefore' in record || 'amount' in record)
    ) {
      leaks.push(`${path} exposes another company's transaction`)
    }
    for (const [key, child] of Object.entries(record)) {
      visit(child, path ? `${path}.${key}` : key)
    }
  }

  visit(payload, '')
  return leaks
}
