import type { DrillDepth, Settings, Terrain } from './types'

export const COMPANY_COLORS = [
  '#d4b15a',
  '#3aa89a',
  '#d15b4a',
  '#4f9a5c',
  '#4d84c4',
  '#d4843a',
  '#9a72c4',
  '#c4b08a',
  '#e08a72',
  '#5a9aaa',
  '#b8c45a',
  '#c47aa0',
]

export const DEFAULT_COMPANY_NAMES = [
  'Athabasca Oil',
  'Beaufort Drilling',
  'Cardium Ltd.',
  'Derrick & Co.',
  'East Coast Energy',
  'Frontier Petroleum',
  'Granite Basin',
  'Hudson Bay Oil',
]

export const DRILL_DEPTHS: { id: DrillDepth; label: string }[] = [
  { id: 'L1', label: '1st Level' },
  { id: 'L2', label: '2nd Level' },
  { id: 'L3', label: '3rd Level' },
  { id: 'DIRECT3', label: '1st Direct to 3rd' },
  { id: 'FULL', label: 'Full Depth' },
]

export const TERRAINS: { id: Terrain; label: string }[] = [
  { id: 'land', label: 'Land' },
  { id: 'offshore', label: 'Offshore' },
]

export const OFFICIAL_SETTINGS: Settings = {
  startingCash: 100_000,
  startingSalary: 5_000,
  drill: {
    land: {
      L1: { cost: 5_000, salaryIncrease: 2_000 },
      L2: { cost: 15_000, salaryIncrease: 5_000 },
      L3: { cost: 30_000, salaryIncrease: 10_000 },
      DIRECT3: { cost: 50_000, salaryIncrease: null },
      FULL: { cost: 75_000, salaryIncrease: null },
    },
    offshore: {
      L1: { cost: 15_000, salaryIncrease: 5_000 },
      L2: { cost: 30_000, salaryIncrease: 10_000 },
      L3: { cost: 45_000, salaryIncrease: 15_000 },
      DIRECT3: { cost: 85_000, salaryIncrease: null },
      FULL: { cost: 125_000, salaryIncrease: null },
    },
  },
  minBidPerHole: 3_000,
  smallLeaseMaxHoles: 5,
  largeLeaseMinBid: 15_000,
  loanAmount: 100_000,
  loanRepaymentPerTurn: 10_000,
  loanTotalRepayment: 150_000,
  loanDryAttemptsMin: 12,
  loanSalaryBelow: 10_000,
  loanCashBelow: 15_000,
  loanRepaymentSalaryMin: 30_000,
  netWorthMultiplier: 10,
  collectSalaryFirstRound: false,
  deepeningCostRule: 'full',
  allowNegativeCash: false,
  allowPlayerTransfers: false,
  enforceThreeLeaseWarning: true,
  blockInsufficientFunds: true,
  currencySymbol: '$',
  tieBreak: 'shared',
  bankerOnlyActions: false,
}

export function cloneSettings(settings: Settings): Settings {
  return structuredClone(settings)
}

export function suggestedMinutes(companyCount: number): number {
  if (companyCount <= 2) return 60
  if (companyCount === 3) return 90
  if (companyCount === 4) return 120
  return 150
}

export function timerPresets(companyCount: number): { label: string; minutes: number }[] {
  const suggested = suggestedMinutes(companyCount)
  const base = [
    { label: '60 min · 2 players', minutes: 60 },
    { label: '90 min · 3 players', minutes: 90 },
    { label: '120 min · 4 players', minutes: 120 },
    { label: '150 min · 4 players', minutes: 150 },
  ]
  if (!base.some((preset) => preset.minutes === suggested)) {
    base.push({ label: `${suggested} min · suggested`, minutes: suggested })
  }
  return base
}
