import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import express, { type Request, type Response } from 'express'
import { cloneSettings, OFFICIAL_SETTINGS } from '../src/game/defaults.ts'
import {
  auctionBid,
  auctionPass,
  buyLease,
  collectSalary,
  createGame,
  drillWell,
  endGame,
  manualAdjust,
  maybeEndOnTimer,
  overbidPenalty,
  passTurn,
  pauseTimer,
  renameCompany,
  resumeTimer,
  startAuction,
  takeDestituteLoan,
  transferCash,
  undoEvent,
  undoLast,
  updateSettings,
} from '../src/game/engine.ts'
import { hostView, playerView } from '../src/game/privacy.ts'
import type { ActionResult, DrillDepth, GameState, Settings, SetupInput, StruckLevel, Terrain } from '../src/game/types.ts'
import { RoomStore, type RoomRecord } from './store.ts'

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

type Listener = (payload: unknown) => void

export interface AppOptions {
  dataDir: string
  staticDir?: string
}

function hashPin(code: string, companyId: string, pin: string): string {
  return createHash('sha256').update(`${code}:${companyId}:${pin}`).digest('hex')
}

function makeCode(store: RoomStore): string {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    let code = ''
    const bytes = randomBytes(6)
    for (const byte of bytes) code += CODE_ALPHABET[byte % CODE_ALPHABET.length]
    if (!store.get(code)) return code
  }
  throw new Error('Could not allocate a room code.')
}

function claimedIds(room: RoomRecord): Set<string> {
  return new Set(room.claims.map((claim) => claim.companyId))
}

function bump(room: RoomRecord): RoomRecord {
  room.revision += 1
  room.game = maybeEndOnTimer(room.game)
  return room
}

export function createApp(options: AppOptions) {
  const store = new RoomStore(options.dataDir)
  const listeners = new Map<string, Set<Listener>>()
  const app = express()
  app.use(express.json({ limit: '1mb' }))

  function emit(room: RoomRecord) {
    const group = listeners.get(room.code)
    if (!group) return
    for (const listener of group) listener({ revision: room.revision })
  }

  function persist(room: RoomRecord) {
    bump(room)
    store.save(room)
    emit(room)
  }

  function roomOr404(code: string, res: Response): RoomRecord | null {
    const room = store.get(code)
    if (!room) {
      res.status(404).json({ error: 'Room not found.' })
      return null
    }
    const ended = maybeEndOnTimer(room.game)
    if (ended !== room.game) {
      room.game = ended
      persist(room)
    }
    return room
  }

  function auth(room: RoomRecord, token: string | undefined) {
    if (!token) return null
    if (token === room.hostToken) return { role: 'host' as const, companyId: room.game.bankerId }
    const claim = room.claims.find((item) => item.sessionToken === token)
    if (!claim) return null
    return { role: 'player' as const, companyId: claim.companyId }
  }

  function snapshotFor(room: RoomRecord, role: 'host' | 'player', companyId: string) {
    if (role === 'host') {
      return hostView(room.code, room.revision, room.game, room.hideOtherBalances, claimedIds(room))
    }
    return playerView(room.code, room.revision, room.game, companyId, claimedIds(room))
  }

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true })
  })

  app.post('/api/rooms', (req, res) => {
    try {
      const body = req.body as Partial<SetupInput> & { settings?: Settings }
      const settings = cloneSettings(body.settings ?? OFFICIAL_SETTINGS)
      const game = createGame({
        companies: body.companies ?? [],
        settings,
        endMode: body.endMode ?? 'manual',
        durationMinutes: body.durationMinutes ?? 90,
        roundLimit: body.roundLimit ?? null,
        gameName: body.gameName ?? 'Oilman Game',
      })
      const room: RoomRecord = {
        code: makeCode(store),
        hostToken: randomUUID(),
        createdAt: Date.now(),
        revision: 1,
        hideOtherBalances: false,
        game,
        claims: [],
      }
      store.save(room)
      res.json({
        code: room.code,
        hostToken: room.hostToken,
        snapshot: snapshotFor(room, 'host', game.bankerId),
      })
    } catch (error) {
      res.status(400).json({ error: error instanceof Error ? error.message : 'Could not create the room.' })
    }
  })

  app.get('/api/rooms/:code/lobby', (req, res) => {
    const room = roomOr404(req.params.code, res)
    if (!room) return
    res.json({
      code: room.code,
      name: room.game.name,
      status: room.game.status,
      companies: room.game.seating.map((id) => {
        const company = room.game.companies.find((item) => item.id === id)!
        return {
          id: company.id,
          name: company.name,
          color: company.color,
          isBanker: company.id === room.game.bankerId,
          claimed: claimedIds(room).has(company.id),
        }
      }),
    })
  })

  app.post('/api/rooms/:code/claim', (req, res) => {
    const room = roomOr404(req.params.code, res)
    if (!room) return
    const companyId = String(req.body?.companyId ?? '')
    const pin = String(req.body?.pin ?? '')
    const sessionToken = typeof req.body?.sessionToken === 'string' ? req.body.sessionToken : ''
    const company = room.game.companies.find((item) => item.id === companyId)
    if (!company) {
      res.status(400).json({ error: 'Choose a company at this table.' })
      return
    }
    if (!/^\d{4}$/.test(pin) && !sessionToken) {
      res.status(400).json({ error: 'Enter a 4-digit PIN to claim this company.' })
      return
    }
    const existing = room.claims.find((claim) => claim.companyId === companyId)
    if (sessionToken && existing && existing.sessionToken === sessionToken) {
      res.json({
        sessionToken: existing.sessionToken,
        snapshot: snapshotFor(room, 'player', companyId),
      })
      return
    }
    if (!/^\d{4}$/.test(pin)) {
      res.status(400).json({ error: 'Enter a 4-digit PIN to claim this company.' })
      return
    }
    const pinHash = hashPin(room.code, companyId, pin)
    if (existing && existing.pinHash !== pinHash) {
      res.status(403).json({ error: 'That company is already claimed. Enter the same PIN to rejoin.' })
      return
    }
    const nextToken = randomUUID()
    room.claims = [
      ...room.claims.filter((claim) => claim.companyId !== companyId),
      { companyId, pinHash, sessionToken: nextToken },
    ]
    persist(room)
    res.json({
      sessionToken: nextToken,
      snapshot: snapshotFor(room, 'player', companyId),
    })
  })

  app.get('/api/rooms/:code/snapshot', (req, res) => {
    const room = roomOr404(req.params.code, res)
    if (!room) return
    const session = auth(room, String(req.query.token ?? ''))
    if (!session) {
      res.status(401).json({ error: 'Join the room again to see this bank.' })
      return
    }
    res.json(snapshotFor(room, session.role, session.companyId))
  })

  app.get('/api/rooms/:code/events', (req, res) => {
    const room = roomOr404(req.params.code, res)
    if (!room) return
    const session = auth(room, String(req.query.token ?? ''))
    if (!session) {
      res.status(401).json({ error: 'Join the room again to see this bank.' })
      return
    }
    res.setHeader('Content-Type', 'text/event-stream')
    res.setHeader('Cache-Control', 'no-cache')
    res.setHeader('Connection', 'keep-alive')
    res.flushHeaders?.()
    const send = () => {
      const latest = store.get(room.code)
      if (!latest) return
      const current = auth(latest, String(req.query.token ?? ''))
      if (!current) return
      res.write(`data: ${JSON.stringify(snapshotFor(latest, current.role, current.companyId))}\n\n`)
    }
    send()
    const listener: Listener = () => send()
    const group = listeners.get(room.code) ?? new Set<Listener>()
    group.add(listener)
    listeners.set(room.code, group)
    const heartbeat = setInterval(() => res.write(': ping\n\n'), 15000)
    req.on('close', () => {
      clearInterval(heartbeat)
      group.delete(listener)
    })
  })

  app.post('/api/rooms/:code/hide-balances', (req, res) => {
    const room = roomOr404(req.params.code, res)
    if (!room) return
    const session = auth(room, String(req.body?.token ?? ''))
    if (!session || session.role !== 'host') {
      res.status(403).json({ error: 'Only the banker can hide other balances.' })
      return
    }
    room.hideOtherBalances = Boolean(req.body?.hideOtherBalances)
    persist(room)
    res.json(snapshotFor(room, 'host', room.game.bankerId))
  })

  app.post('/api/rooms/:code/action', (req, res) => {
    const room = roomOr404(req.params.code, res)
    if (!room) return
    const session = auth(room, String(req.body?.token ?? ''))
    if (!session) {
      res.status(401).json({ error: 'Join the room again to act.' })
      return
    }
    const type = String(req.body?.type ?? '')
    const payload = (req.body?.payload ?? {}) as Record<string, unknown>
    const hostOnly = new Set([
      'undoLast',
      'undoEvent',
      'updateSettings',
      'manualAdjust',
      'overbid',
      'endGame',
      'pauseTimer',
      'resumeTimer',
      'renameCompany',
      'transfer',
    ])
    if (session.role !== 'host' && hostOnly.has(type)) {
      res.status(403).json({ error: 'Only the banker can do that.' })
      return
    }
    if (session.role !== 'host' && room.game.settings.bankerOnlyActions) {
      res.status(403).json({ error: 'This table is set to banker-only actions.' })
      return
    }

    const currentId = room.game.seating[room.game.currentIndex]
    const playerTurnActions = new Set(['collectSalary', 'startAuction', 'auctionBid', 'auctionPass', 'buyLease', 'drill', 'pass', 'loan'])
    if (session.role === 'player' && playerTurnActions.has(type)) {
      if (type === 'loan') {
        if (session.companyId !== String(payload.companyId ?? session.companyId)) {
          res.status(403).json({ error: 'You can only borrow for your own company.' })
          return
        }
      } else if (type === 'auctionBid' || type === 'auctionPass') {
        if (session.companyId !== String(payload.companyId ?? '')) {
          res.status(403).json({ error: 'You can only bid or pass for your own company.' })
          return
        }
      } else if (session.companyId !== currentId && type !== 'buyLease') {
        res.status(403).json({ error: 'Wait for your turn.' })
        return
      } else if (type === 'buyLease' && session.companyId !== currentId) {
        res.status(403).json({ error: 'Only the company that drew the lease can record the auction result.' })
        return
      }
    }

    const result = applyRoomAction(room.game, type, payload, session)
    if (!result.ok || !result.state) {
      res.status(400).json({ error: result.error ?? 'That action could not be completed.', warning: result.warning })
      return
    }
    room.game = result.state
    persist(room)
    res.json({
      warning: result.warning ?? null,
      snapshot: snapshotFor(room, session.role, session.companyId),
    })
  })

  if (options.staticDir && existsSync(options.staticDir)) {
    app.use(express.static(options.staticDir))
    app.get(/.*/, (req, res, next) => {
      if (req.path.startsWith('/api/')) {
        next()
        return
      }
      res.sendFile(join(options.staticDir!, 'index.html'))
    })
  }

  const timer = setInterval(() => {
    for (const room of store.list()) {
      if (room.game.status !== 'playing' || room.game.timer.mode !== 'timer') continue
      const next = maybeEndOnTimer(room.game)
      if (next !== room.game && next.status === 'ended') {
        room.game = next
        persist(room)
      }
    }
  }, 500)
  timer.unref?.()

  return { app, store }
}

function applyRoomAction(
  game: GameState,
  type: string,
  payload: Record<string, unknown>,
  session: { role: 'host' | 'player'; companyId: string },
): ActionResult {
  const actor = session.role === 'host' ? game.seating[game.currentIndex] : session.companyId
  switch (type) {
    case 'collectSalary':
      return collectSalary(game, actor)
    case 'startAuction':
      return startAuction(game, Number(payload.holes))
    case 'auctionBid':
      return auctionBid(game, String(payload.companyId), Number(payload.amount))
    case 'auctionPass':
      return auctionPass(game, String(payload.companyId))
    case 'buyLease':
      return buyLease(
        game,
        String(payload.winnerId),
        Number(payload.holes),
        Number(payload.bid),
        game.seating[game.currentIndex],
      )
    case 'drill':
      return drillWell(game, {
        drillerId: actor,
        ownerId: String(payload.ownerId ?? actor),
        terrain: payload.terrain as Terrain,
        depth: payload.depth as DrillDepth,
        outcome: payload.outcome as 'wet' | 'dry',
        struckLevel: payload.struckLevel as StruckLevel | undefined,
        leaseId: payload.leaseId ? String(payload.leaseId) : undefined,
        deepeningFrom: payload.deepeningFrom as DrillDepth | undefined,
      })
    case 'pass':
      return passTurn(game, actor)
    case 'loan':
      return takeDestituteLoan(game, session.role === 'host' ? String(payload.companyId ?? actor) : session.companyId)
    case 'overbid':
      return overbidPenalty(game, String(payload.companyId))
    case 'manualAdjust':
      return manualAdjust(
        game,
        String(payload.companyId),
        Number(payload.cashDelta ?? 0),
        Number(payload.salaryDelta ?? 0),
        String(payload.note ?? ''),
        Number(payload.dryAttemptsDelta ?? 0),
      )
    case 'transfer':
      return transferCash(
        game,
        String(payload.fromId),
        String(payload.toId),
        Number(payload.amount),
        String(payload.note ?? ''),
      )
    case 'updateSettings':
      return updateSettings(game, payload.settings as Settings)
    case 'renameCompany':
      return renameCompany(game, String(payload.companyId), String(payload.name), String(payload.color))
    case 'undoLast':
      return undoLast(game)
    case 'undoEvent':
      return undoEvent(game, String(payload.eventId))
    case 'endGame':
      return endGame(game, String(payload.reason ?? 'Ended by the banker.'))
    case 'pauseTimer':
      return { ok: true, state: { ...game, timer: pauseTimer(game.timer) } }
    case 'resumeTimer':
      return { ok: true, state: { ...game, timer: resumeTimer(game.timer) } }
    default:
      return { ok: false, error: 'Unknown bank action.' }
  }
}

export function readToken(req: Request): string {
  return String(req.query.token ?? req.body?.token ?? '')
}
