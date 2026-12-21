import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { OFFICIAL_SETTINGS } from '../src/game/defaults.ts'
import { payloadLeaksPrivateBalances } from '../src/game/privacy.ts'
import type { GameState } from '../src/game/types.ts'
import { createApp } from './app.ts'

const servers: Array<{ close: () => void }> = []

afterEach(() => {
  while (servers.length) servers.pop()?.close()
})

async function startServer() {
  const dataDir = mkdtempSync(join(tmpdir(), 'oilman-rooms-'))
  const { app, store } = createApp({ dataDir })
  const server = app.listen(0, '127.0.0.1')
  await new Promise<void>((resolve) => server.once('listening', () => resolve()))
  servers.push(server)
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('No port')
  return { base: `http://127.0.0.1:${address.port}`, store }
}

async function json(url: string, init?: RequestInit) {
  const response = await fetch(url, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  })
  const body = (await response.json()) as Record<string, any>
  return { status: response.status, body }
}

describe('room API privacy', () => {
  it('never returns another player cash, salary, or net worth on snapshot or SSE', async () => {
    const { base, store } = await startServer()
    const created = await json(`${base}/api/rooms`, {
      method: 'POST',
      body: JSON.stringify({
        companies: [
          { name: 'Athabasca Oil', color: '#d4b15a', isBanker: true },
          { name: 'Beaufort Drilling', color: '#3aa89a', isBanker: false },
        ],
        settings: OFFICIAL_SETTINGS,
        endMode: 'manual',
        durationMinutes: 60,
        roundLimit: null,
        gameName: 'API privacy',
      }),
    })
    expect(created.status).toBe(200)
    const code = created.body.code as string
    const hostToken = created.body.hostToken as string
    const room = store.get(code)!
    const player = room.game.companies[1]
    room.game = {
      ...room.game,
      companies: room.game.companies.map((company) =>
        company.id === player.id ? { ...company, cash: 54_321, salary: 11_111 } : company,
      ),
    }
    store.save(room)

    const banker = room.game.companies[0]
    const claimedBanker = await json(`${base}/api/rooms/${code}/claim`, {
      method: 'POST',
      body: JSON.stringify({ companyId: banker.id, pin: '1111' }),
    })
    const claimedPlayer = await json(`${base}/api/rooms/${code}/claim`, {
      method: 'POST',
      body: JSON.stringify({ companyId: player.id, pin: '2222' }),
    })
    expect(claimedBanker.status).toBe(200)
    expect(claimedPlayer.status).toBe(200)

    const bankerSnap = await json(`${base}/api/rooms/${code}/snapshot?token=${claimedBanker.body.sessionToken}`)
    const playerSnap = await json(`${base}/api/rooms/${code}/snapshot?token=${claimedPlayer.body.sessionToken}`)
    expect(bankerSnap.status).toBe(200)
    expect(playerSnap.status).toBe(200)

    const live = store.get(code)!.game as GameState
    expect(payloadLeaksPrivateBalances(bankerSnap.body, live, banker.id)).toEqual([])
    expect(payloadLeaksPrivateBalances(playerSnap.body, live, player.id)).toEqual([])

    const bankerJson = JSON.stringify(bankerSnap.body)
    const playerJson = JSON.stringify(playerSnap.body)
    expect(bankerJson).not.toContain('54321')
    expect(bankerJson).not.toContain('11111')
    expect(playerJson).not.toContain(String(live.companies[0].cash))
    expect(playerSnap.body.self.cash).toBe(54_321)
    expect(playerSnap.body.finalRanking).toBeNull()

    const sse = await fetch(`${base}/api/rooms/${code}/events?token=${claimedBanker.body.sessionToken}`)
    const reader = sse.body!.getReader()
    const chunk = await reader.read()
    const text = new TextDecoder().decode(chunk.value)
    await reader.cancel()
    expect(text).toContain('data:')
    expect(text).not.toContain('54321')
    expect(text).not.toContain('11111')
    const payload = JSON.parse(text.split('data: ')[1].trim())
    expect(payloadLeaksPrivateBalances(payload, live, banker.id)).toEqual([])

    const hidden = await json(`${base}/api/rooms/${code}/hide-balances`, {
      method: 'POST',
      body: JSON.stringify({ token: hostToken, hideOtherBalances: true }),
    })
    expect(hidden.status).toBe(200)
    expect(hidden.body.game).toBeNull()
    expect(JSON.stringify(hidden.body)).not.toContain('54321')
    expect(JSON.stringify(hidden.body)).not.toContain('11111')
    expect(payloadLeaksPrivateBalances(hidden.body, live, banker.id)).toEqual([])

    const ended = await json(`${base}/api/rooms/${code}/action`, {
      method: 'POST',
      body: JSON.stringify({ token: hostToken, type: 'endGame', payload: { reason: 'Ended by the banker.' } }),
    })
    expect(ended.status).toBe(200)
    const revealed = await json(`${base}/api/rooms/${code}/snapshot?token=${claimedBanker.body.sessionToken}`)
    expect(revealed.body.finalRanking).toHaveLength(2)
    expect(revealed.body.finalRanking.some((row: { company: { cash: number } }) => row.company.cash === 54_321)).toBe(true)
  })

  it('rejects a second phone that does not know the company PIN', async () => {
    const { base, store } = await startServer()
    const created = await json(`${base}/api/rooms`, {
      method: 'POST',
      body: JSON.stringify({
        companies: [
          { name: 'Athabasca Oil', color: '#d4b15a', isBanker: true },
          { name: 'Beaufort Drilling', color: '#3aa89a', isBanker: false },
        ],
        settings: OFFICIAL_SETTINGS,
        endMode: 'manual',
        durationMinutes: 60,
        gameName: 'PIN table',
      }),
    })
    const code = created.body.code as string
    const companyId = store.get(code)!.game.companies[1].id
    const first = await json(`${base}/api/rooms/${code}/claim`, {
      method: 'POST',
      body: JSON.stringify({ companyId, pin: '2468' }),
    })
    expect(first.status).toBe(200)
    const stolen = await json(`${base}/api/rooms/${code}/claim`, {
      method: 'POST',
      body: JSON.stringify({ companyId, pin: '0000' }),
    })
    expect(stolen.status).toBe(403)
  })
})
