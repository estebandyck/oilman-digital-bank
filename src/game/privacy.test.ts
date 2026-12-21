import { describe, expect, it } from 'vitest'
import { OFFICIAL_SETTINGS } from './defaults'
import { buyLease, createGame } from './engine'
import { hostView, payloadLeaksPrivateBalances, playerView } from './privacy'
import type { GameState } from './types'

function startedGame(): GameState {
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
    gameName: 'Privacy table',
  })
}

describe('room privacy filter', () => {
  it('never sends another player cash, salary, or net worth before the game ends', () => {
    let game = startedGame()
    const banker = game.bankerId
    const bought = buyLease(game, banker, 9, 15_000)
    expect(bought.ok).toBe(true)
    game = bought.state!

    game = {
      ...game,
      companies: game.companies.map((company, index) =>
        index === 0
          ? { ...company, cash: 81_234, salary: 5_432 }
          : index === 1
            ? { ...company, cash: 87_321, salary: 12_345 }
            : { ...company, cash: 66_210, salary: 9_876 },
      ),
    }

    const viewer = game.companies[1]
    const view = playerView('OIL123', 4, game, viewer.id, new Set([viewer.id]))
    const leaks = payloadLeaksPrivateBalances(view, game, viewer.id)
    expect(leaks).toEqual([])

    const json = JSON.stringify(view)
    expect(json).toContain('87321')
    expect(json).toContain('12345')
    expect(json).not.toContain('66210')
    expect(json).not.toContain('9876')
    expect(json).not.toContain('81234')
    expect(json).not.toContain('5432')
    expect(view.self.cash).toBe(87_321)
    expect(view.table.seating.every((company) => !('cash' in company) && !('salary' in company))).toBe(true)
    expect(view.table.seating[0]?.leases[0]?.holes).toBe(9)
    expect(view.finalRanking).toBeNull()
    expect(view.ownTransactions.every((tx) => tx.companyId === viewer.id)).toBe(true)
  })

  it('reveals the full ranking only after the game ends', () => {
    const game = { ...startedGame(), status: 'ended' as const, endedReason: 'Ended by the banker.' }
    const viewer = game.companies[1]
    const view = playerView('OIL123', 5, game, viewer.id, new Set())
    expect(view.finalRanking).toHaveLength(3)
    expect(view.finalRanking?.[0].netWorth).toBeGreaterThan(0)
  })

  it('lets the banker hide other balances without leaking them', () => {
    const game = startedGame()
    const hidden = hostView('OIL123', 1, game, true, new Set())
    expect(hidden.game).toBeNull()
    expect(payloadLeaksPrivateBalances(hidden, game, game.bankerId)).toEqual([])
    const open = hostView('OIL123', 1, game, false, new Set())
    expect(open.game?.companies).toHaveLength(3)
  })
})
