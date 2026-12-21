import { describe, expect, it } from 'vitest'
import { OFFICIAL_SETTINGS } from './defaults'
import {
  buyLease,
  collectSalary,
  createGame,
  drillWell,
  loanEligible,
  minBidForHoles,
  overbidPenalty,
  passTurn,
  projectedNetWorth,
  rankCompanies,
  takeDestituteLoan,
  undoLast,
} from './engine'
import type { GameState, SetupInput } from './types'

function setup(overrides: Partial<SetupInput> = {}): GameState {
  return createGame({
    companies: [
      { name: 'Athabasca Oil', color: '#d4b15a', isBanker: true },
      { name: 'Beaufort Drilling', color: '#3aa89a', isBanker: false },
      { name: 'Cardium Ltd.', color: '#d15b4a', isBanker: false },
    ],
    settings: structuredClone(OFFICIAL_SETTINGS),
    endMode: 'manual',
    durationMinutes: 90,
    roundLimit: null,
    gameName: 'Test table',
    ...overrides,
  })
}

function currentId(state: GameState): string {
  return state.seating[state.currentIndex]
}

describe('Oilman bank rules', () => {
  it('starts each company with official cash and salary, banker first', () => {
    const game = setup()
    expect(game.companies).toHaveLength(3)
    expect(game.companies.every((company) => company.cash === 100_000)).toBe(true)
    expect(game.companies.every((company) => company.salary === 5_000)).toBe(true)
    expect(currentId(game)).toBe(game.bankerId)
    expect(game.phase).toBe('action')
    expect(game.round).toBe(1)
  })

  it('calculates minimum bids from the official table', () => {
    expect(minBidForHoles(1, OFFICIAL_SETTINGS)).toBe(3_000)
    expect(minBidForHoles(5, OFFICIAL_SETTINGS)).toBe(15_000)
    expect(minBidForHoles(6, OFFICIAL_SETTINGS)).toBe(15_000)
    expect(minBidForHoles(9, OFFICIAL_SETTINGS)).toBe(15_000)
  })

  it('skips first-round salary by default and pays it from round 2', () => {
    let game = setup()
    const first = currentId(game)
    const bought = buyLease(game, first, 9, 15_000)
    expect(bought.ok).toBe(true)
    game = bought.state!
    expect(game.companies.find((company) => company.id === first)?.cash).toBe(85_000)

    game = buyLease(game, currentId(game), 9, 15_000).state!
    game = buyLease(game, currentId(game), 9, 15_000).state!
    expect(game.round).toBe(2)
    expect(game.phase).toBe('salary')

    const actor = currentId(game)
    const before = game.companies.find((company) => company.id === actor)!
    const paid = collectSalary(game, actor)
    expect(paid.ok).toBe(true)
    game = paid.state!
    const after = game.companies.find((company) => company.id === actor)!
    expect(after.cash).toBe(before.cash + before.salary)
    expect(game.phase).toBe('action')
  })

  it('pays first-round salary when the setting is on', () => {
    const game = setup({
      settings: { ...structuredClone(OFFICIAL_SETTINGS), collectSalaryFirstRound: true },
    })
    expect(game.phase).toBe('salary')
  })

  it('blocks a bid below the minimum and a bid above cash', () => {
    const game = setup()
    const actor = currentId(game)
    expect(buyLease(game, actor, 4, 11_000).ok).toBe(false)
    expect(buyLease(game, actor, 9, 150_000).ok).toBe(false)
  })

  it('requires 9-hole leases in the first round', () => {
    const game = setup()
    const actor = currentId(game)
    expect(buyLease(game, actor, 5, 15_000).ok).toBe(false)
    expect(buyLease(game, actor, 9, 15_000).ok).toBe(true)
  })

  it('raises salary on a land level-1 strike and counts a dry attempt', () => {
    let game = setup()
    const actor = currentId(game)
    game = buyLease(game, actor, 9, 15_000).state!
    // finish round 1 for the other companies
    game = buyLease(game, currentId(game), 9, 15_000).state!
    game = buyLease(game, currentId(game), 9, 15_000).state!
    game = collectSalary(game, currentId(game)).state!

    const drillerId = currentId(game)
    const wet = drillWell(game, {
      drillerId,
      ownerId: drillerId,
      terrain: 'land',
      depth: 'L1',
      outcome: 'wet',
      struckLevel: 1,
    })
    expect(wet.ok).toBe(true)
    game = wet.state!
    const afterWet = game.companies.find((company) => company.id === drillerId)!
    expect(afterWet.salary).toBe(7_000)
    expect(afterWet.wells).toHaveLength(1)

    game = collectSalary(game, currentId(game)).state!
    const dryId = currentId(game)
    const dry = drillWell(game, {
      drillerId: dryId,
      ownerId: dryId,
      terrain: 'offshore',
      depth: 'L1',
      outcome: 'dry',
    })
    expect(dry.ok).toBe(true)
    const afterDry = dry.state!.companies.find((company) => company.id === dryId)!
    expect(afterDry.dryAttempts).toBe(1)
    expect(afterDry.salary).toBe(5_000)
  })

  it('gives the salary increase to the lease owner when another company drills the hole', () => {
    let game = setup()
    const ownerId = currentId(game)
    game = buyLease(game, ownerId, 9, 15_000).state!
    game = passTurn(game, currentId(game)).state!
    game = passTurn(game, currentId(game)).state!
    game = collectSalary(game, currentId(game)).state!
    game = passTurn(game, currentId(game)).state!
    game = collectSalary(game, currentId(game)).state!

    const drillerId = currentId(game)
    const result = drillWell(game, {
      drillerId,
      ownerId,
      terrain: 'land',
      depth: 'L2',
      outcome: 'wet',
      struckLevel: 2,
    })
    expect(result.ok).toBe(true)
    const owner = result.state!.companies.find((company) => company.id === ownerId)!
    const driller = result.state!.companies.find((company) => company.id === drillerId)!
    expect(owner.salary).toBe(10_000)
    expect(driller.salary).toBe(5_000)
    expect(driller.cash).toBe(100_000 + 5_000 - 15_000)
  })

  it('uses the struck-level increase for a full-depth gusher', () => {
    const game = setup()
    const id = currentId(game)
    const result = drillWell(game, {
      drillerId: id,
      ownerId: id,
      terrain: 'land',
      depth: 'FULL',
      outcome: 'wet',
      struckLevel: 2,
    })
    expect(result.ok).toBe(true)
    const company = result.state!.companies.find((item) => item.id === id)!
    expect(company.cash).toBe(25_000)
    expect(company.salary).toBe(10_000)
  })

  it('enables the destitute loan only when every threshold is met', () => {
    let game = setup()
    const id = currentId(game)
    expect(takeDestituteLoan(game, id).ok).toBe(false)

    game = {
      ...game,
      companies: game.companies.map((company) =>
        company.id === id
          ? { ...company, dryAttempts: 12, salary: 5_000, cash: 10_000 }
          : company,
      ),
    }
    expect(loanEligible(game.companies[0], game.settings)).toBe(true)
    const loan = takeDestituteLoan(game, id)
    expect(loan.ok).toBe(true)
    const after = loan.state!.companies.find((company) => company.id === id)!
    expect(after.cash).toBe(110_000)
    expect(after.loan.taken).toBe(true)
    expect(after.loan.totalDue).toBe(150_000)
    expect(takeDestituteLoan(loan.state!, id).ok).toBe(false)
  })

  it('auto-deducts loan repayment when salary is collected at $30,000 or more', () => {
    let game = setup({
      settings: { ...structuredClone(OFFICIAL_SETTINGS), collectSalaryFirstRound: true },
    })
    const id = currentId(game)
    game = {
      ...game,
      companies: game.companies.map((company) =>
        company.id === id
          ? {
              ...company,
              salary: 30_000,
              cash: 20_000,
              loan: { taken: true, repaid: 0, totalDue: 150_000, status: 'repaying' },
            }
          : company,
      ),
    }
    const paid = collectSalary(game, id)
    expect(paid.ok).toBe(true)
    const after = paid.state!.companies.find((company) => company.id === id)!
    expect(after.cash).toBe(20_000 + 30_000 - 10_000)
    expect(after.loan.repaid).toBe(10_000)
  })

  it('forfeits all cash on an overbid penalty', () => {
    const game = setup()
    const id = currentId(game)
    const result = overbidPenalty(game, id)
    expect(result.ok).toBe(true)
    expect(result.state!.companies.find((company) => company.id === id)?.cash).toBe(0)
  })

  it('recalculates state when the last transaction is undone', () => {
    let game = setup()
    const id = currentId(game)
    game = buyLease(game, id, 9, 27_000).state!
    expect(game.companies.find((company) => company.id === id)?.cash).toBe(73_000)
    const undone = undoLast(game)
    expect(undone.ok).toBe(true)
    const restored = undone.state!.companies.find((company) => company.id === id)!
    expect(restored.cash).toBe(100_000)
    expect(restored.leases).toHaveLength(0)
    expect(undone.state!.currentIndex).toBe(0)
  })

  it('ranks by projected net worth using salary times ten plus cash', () => {
    const game = setup()
    const companies = game.companies.map((company, index) => ({
      ...company,
      salary: 5_000 + index * 2_000,
      cash: 80_000 - index * 5_000,
    }))
    expect(projectedNetWorth(companies[0], game.settings)).toBe(5_000 * 10 + 80_000)
    const ranked = rankCompanies(companies, game.settings)
    expect(ranked[0].netWorth).toBeGreaterThanOrEqual(ranked[1].netWorth)
    expect(ranked[0].rank).toBe(1)
  })
})
