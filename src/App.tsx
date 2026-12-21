import { useEffect, useMemo, useState } from 'react'
import { cloneSettings, OFFICIAL_SETTINGS } from './game/defaults'
import { createGame, maybeEndOnTimer, updateSettings } from './game/engine'
import type { HostView, PlayerView, ViewerSnapshot } from './game/privacy'
import {
  deleteNamedGame,
  listSavedGames,
  loadActiveGame,
  loadDefaultSettings,
  loadNamedGame,
  saveActiveGame,
  saveDefaultSettings,
  saveNamedGame,
} from './game/storage'
import type { ActionResult, EndMode, GameState, Settings, SetupCompany } from './game/types'
import {
  createRoom,
  hostSessionKey,
  loadSnapshot,
  postAction,
  setHideBalances,
  subscribeRoom,
} from './net/api'
import { BrandLockup } from './ui/Brand'
import { EndScreen } from './ui/EndScreen'
import { HostHiddenScreen } from './ui/HostHiddenScreen'
import { InviteModal } from './ui/InviteModal'
import { JoinScreen } from './ui/JoinScreen'
import { LogScreen } from './ui/LogScreen'
import { PlayerScreen } from './ui/PlayerScreen'
import { PlayScreen } from './ui/PlayScreen'
import { SettingsPanel } from './ui/SettingsPanel'
import { SetupScreen } from './ui/SetupScreen'

type View = 'home' | 'setup' | 'join' | 'play' | 'log'
type Mode = 'single' | 'host' | 'player'

function queryJoin() {
  const params = new URLSearchParams(window.location.search)
  return {
    code: params.get('join')?.toUpperCase() ?? '',
    companyId: params.get('company') ?? '',
  }
}

export default function App() {
  const initialJoin = queryJoin()
  const [defaults, setDefaults] = useState<Settings>(() => loadDefaultSettings())
  const [game, setGame] = useState<GameState | null>(() => (initialJoin.code ? null : loadActiveGame()))
  const [view, setView] = useState<View>(() => (initialJoin.code ? 'join' : loadActiveGame() ? 'play' : 'home'))
  const [mode, setMode] = useState<Mode>('single')
  const [setupMode, setSetupMode] = useState<Mode>('single')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [inviteOpen, setInviteOpen] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [savedTick, setSavedTick] = useState(0)
  const [roomCode, setRoomCode] = useState(initialJoin.code)
  const [draftCode, setDraftCode] = useState(initialJoin.code)
  const [token, setToken] = useState('')
  const [snapshot, setSnapshot] = useState<ViewerSnapshot | null>(null)
  const [joinCompanyId, setJoinCompanyId] = useState(initialJoin.companyId)
  const saved = listSavedGames()
  void savedTick

  const hostGame = snapshot?.role === 'host' ? snapshot.game : null
  const liveGame = mode === 'single' ? game : hostGame

  useEffect(() => {
    if (mode === 'single') saveActiveGame(game)
  }, [game, mode])

  useEffect(() => {
    window.scrollTo(0, 0)
  }, [view, game?.id, game?.status, snapshot?.revision])

  useEffect(() => {
    const timer = window.setInterval(() => {
      const stamp = Date.now()
      setNow(stamp)
      if (mode !== 'single') return
      setGame((current) => {
        if (!current || current.status !== 'playing' || current.timer.mode !== 'timer') return current
        const next = maybeEndOnTimer(current, stamp)
        return next.status === 'ended' ? next : current
      })
    }, 250)
    return () => window.clearInterval(timer)
  }, [mode])

  useEffect(() => {
    if (initialJoin.code) return
    const hostCode = localStorage.getItem('oilman.activeHost')
    const hostToken = hostCode ? localStorage.getItem(hostSessionKey(hostCode)) : null
    if (hostCode && hostToken) {
      loadSnapshot(hostCode, hostToken)
        .then((next) => {
          if (next.role !== 'host') return
          setMode('host')
          setRoomCode(hostCode)
          setToken(hostToken)
          setSnapshot(next)
          setView('play')
        })
        .catch(() => undefined)
      return
    }
    const playerCode = localStorage.getItem('oilman.activePlayer')
    const savedPlayer = playerCode ? localStorage.getItem(`oilman.room.${playerCode}`) : null
    if (!playerCode || !savedPlayer) return
    try {
      const parsed = JSON.parse(savedPlayer) as { sessionToken: string }
      loadSnapshot(playerCode, parsed.sessionToken)
        .then((next) => {
          if (next.role !== 'player') return
          setMode('player')
          setRoomCode(playerCode)
          setToken(parsed.sessionToken)
          setSnapshot(next)
          setView('play')
        })
        .catch(() => undefined)
    } catch {
      // Ignore a damaged saved seat and leave the player on the home screen.
    }
  }, [initialJoin.code])

  useEffect(() => {
    if (!roomCode || !token || mode === 'single') return
    const stop = subscribeRoom(
      roomCode,
      token,
      (next) => setSnapshot(next),
      () => {
        loadSnapshot(roomCode, token).then(setSnapshot).catch(() => undefined)
      },
    )
    return stop
  }, [roomCode, token, mode])

  function apply(result: ActionResult) {
    if (!result.ok) {
      setNotice(result.error ?? 'That action could not be completed.')
      return
    }
    if (result.state) setGame(result.state)
    setNotice(result.warning ?? null)
  }

  async function roomAction(type: string, payload: Record<string, unknown> = {}) {
    try {
      const result = await postAction(roomCode, token, type, payload)
      setSnapshot(result.snapshot)
      setNotice(result.warning)
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'That action could not be completed.')
    }
  }

  function startGame(input: {
    companies: SetupCompany[]
    endMode: EndMode
    durationMinutes: number
    roundLimit: number | null
    gameName: string
    collectSalaryFirstRound: boolean
    startingCash: number
    startingSalary: number
  }) {
    const settings = cloneSettings(defaults)
    settings.collectSalaryFirstRound = input.collectSalaryFirstRound
    settings.startingCash = input.startingCash
    settings.startingSalary = input.startingSalary
    if (setupMode === 'host') {
      createRoom({
        companies: input.companies,
        settings,
        endMode: input.endMode,
        durationMinutes: input.durationMinutes,
        roundLimit: input.roundLimit,
        gameName: input.gameName,
      })
        .then((created) => {
          localStorage.setItem(hostSessionKey(created.code), created.hostToken)
          localStorage.setItem('oilman.activeHost', created.code)
          localStorage.removeItem('oilman.activePlayer')
          setMode('host')
          setRoomCode(created.code)
          setToken(created.hostToken)
          setSnapshot(created.snapshot)
          setView('play')
          setInviteOpen(true)
          setNotice(`Room ${created.code} is open. Share the QR code or link.`)
        })
        .catch((error: Error) => setNotice(error.message))
      return
    }
    const next = createGame({
      companies: input.companies,
      settings,
      endMode: input.endMode,
      durationMinutes: input.durationMinutes,
      roundLimit: input.roundLimit,
      gameName: input.gameName,
    })
    setMode('single')
    setGame(next)
    setView('play')
    setNotice('Bank is open. The banker plays first.')
  }

  function newGame() {
    if (mode === 'single' && game && game.status === 'playing' && !window.confirm('Start a new game? The current table will be cleared unless you saved it.')) {
      return
    }
    setGame(null)
    setSnapshot(null)
    setToken('')
    setRoomCode('')
    setDraftCode('')
    setMode('single')
    saveActiveGame(null)
    localStorage.removeItem('oilman.activeHost')
    localStorage.removeItem('oilman.activePlayer')
    window.history.replaceState({}, '', window.location.pathname)
    setView('home')
    setNotice(null)
  }

  const playerView = snapshot?.role === 'player' ? (snapshot as PlayerView) : null
  const hostView = snapshot?.role === 'host' ? (snapshot as HostView) : null
  const showEnd = mode === 'single' && game?.status === 'ended' && view !== 'log'
  const inviteCompanies = useMemo(() => {
    if (hostView?.game) return hostView.game.companies.map((company) => ({ id: company.id, name: company.name, color: company.color }))
    return hostView?.table.seating.map((company) => ({ id: company.id, name: company.name, color: company.color })) ?? []
  }, [hostView])

  return (
    <div className="app-shell">
      <header className="topbar">
        <BrandLockup subtitle={liveGame?.name ?? playerView?.table.name ?? hostView?.table.name ?? 'Canadian oil-drilling board game'} />
        <div className="top-actions">
          <button type="button" className="btn btn-small" onClick={() => setView('home')}>Home</button>
          {mode !== 'player' && (game || hostView) ? (
            <button type="button" className="btn btn-small" onClick={() => setView('play')}>Table</button>
          ) : null}
          {mode !== 'player' ? (
            <button type="button" className="btn btn-small" onClick={() => setSettingsOpen(true)}>Settings</button>
          ) : null}
          {game || snapshot ? (
            <button type="button" className="btn btn-small" onClick={newGame}>New game</button>
          ) : null}
        </div>
      </header>

      {notice && view === 'home' ? <div className="page"><div className="alert bad">{notice}</div></div> : null}

      {view === 'home' ? (
        <div className="page">
          <section className="hero-card">
            <h1>Keep the bank honest.</h1>
            <p className="lede">
              A tabletop bank for The Oilman Game. Play on one device, or host a multi-phone room so each player sees only their own bank.
            </p>
            <div className="mode-grid">
              <button type="button" className="mode-card" data-testid="single-device" onClick={() => { setSetupMode('single'); setView('setup') }}>
                <strong>Single-Device Mode</strong>
                <span className="muted">One phone or tablet runs the whole bank at the table.</span>
              </button>
              <button type="button" className="mode-card" data-testid="host-room" onClick={() => { setSetupMode('host'); setView('setup') }}>
                <strong>Host Multi-Phone Room</strong>
                <span className="muted">Create a room code, QR code, and private player links.</span>
              </button>
              <button type="button" className="mode-card" data-testid="join-room" onClick={() => { setRoomCode(''); setDraftCode(''); setView('join') }}>
                <strong>Join Room</strong>
                <span className="muted">Enter a room code, claim your company, and open your private bank.</span>
              </button>
            </div>
            {mode === 'single' && game ? (
              <div className="setup-actions" style={{ marginTop: 18 }}>
                <button type="button" className="btn btn-primary" onClick={() => setView('play')}>Resume {game.name}</button>
              </div>
            ) : null}
            {saved.length > 0 ? (
              <div className="saved-list">
                <h2>Saved games</h2>
                {saved.map((item) => (
                  <div className="saved-item" key={item.id}>
                    <div>
                      <strong>{item.name}</strong>
                      <div className="muted">Round {item.round} · {item.companyNames.join(', ')}</div>
                    </div>
                    <div className="chip-row">
                      <button type="button" className="btn btn-small" onClick={() => {
                        const loaded = loadNamedGame(item.id)
                        if (loaded) {
                          setMode('single')
                          setGame(loaded)
                          setView('play')
                        }
                      }}>Resume</button>
                      <button type="button" className="btn btn-small" onClick={() => {
                        deleteNamedGame(item.id)
                        setSavedTick((tick) => tick + 1)
                      }}>Delete</button>
                    </div>
                  </div>
                ))}
              </div>
            ) : null}
          </section>
        </div>
      ) : null}

      {view === 'setup' ? (
        <SetupScreen settings={defaults} onCancel={() => setView('home')} onStart={startGame} />
      ) : null}

      {view === 'join' ? (
        roomCode ? (
          <JoinScreen
            code={roomCode}
            presetCompanyId={joinCompanyId}
            onCancel={() => setView('home')}
            onJoined={(next, sessionToken) => {
              setMode('player')
              setToken(sessionToken)
              setSnapshot(next)
              localStorage.setItem('oilman.activePlayer', roomCode)
              localStorage.removeItem('oilman.activeHost')
              window.history.replaceState({}, '', `/?join=${roomCode}`)
              setView('play')
            }}
          />
        ) : (
          <div className="page">
            <section className="hero-card">
              <h1>Join a room</h1>
              <label className="field" style={{ maxWidth: 240 }}>
                <span>Room code</span>
                <input data-testid="room-code-input" value={draftCode} onChange={(event) => setDraftCode(event.target.value.toUpperCase())} />
              </label>
              <div className="setup-actions" style={{ marginTop: 16 }}>
                <button type="button" className="btn" onClick={() => setView('home')}>Back</button>
                <button
                  type="button"
                  className="btn btn-primary"
                  data-testid="open-lobby"
                  disabled={draftCode.trim().length < 4}
                  onClick={() => {
                    setJoinCompanyId('')
                    setRoomCode(draftCode.trim().toUpperCase())
                  }}
                >
                  Continue
                </button>
              </div>
            </section>
          </div>
        )
      ) : null}

      {view === 'play' && mode === 'single' && game && !showEnd ? (
        <PlayScreen
          game={game}
          now={now}
          notice={notice}
          onChange={apply}
          onGame={setGame}
          onOpenLog={() => setView('log')}
          onOpenSettings={() => setSettingsOpen(true)}
          onSave={() => {
            saveNamedGame(game)
            setSavedTick((tick) => tick + 1)
            setNotice('Game saved. You can resume it from the home screen.')
          }}
        />
      ) : null}

      {view === 'play' && mode === 'host' && hostView?.game && hostView.game.status !== 'ended' ? (
        <PlayScreen
          game={hostView.game}
          now={now}
          notice={notice}
          roomCode={roomCode}
          hideOtherBalances={false}
          onInvite={() => setInviteOpen(true)}
          onToggleHide={() => {
            setHideBalances(roomCode, token, true).then(setSnapshot).catch((error: Error) => setNotice(error.message))
          }}
          remoteAction={(type, payload) => void roomAction(type, payload ?? {})}
          onChange={(result) => {
            if (!result.ok) setNotice(result.error ?? 'That action could not be completed.')
          }}
          onGame={(next) => {
            if (next.timer.running !== hostView.game?.timer.running) {
              void roomAction(next.timer.running ? 'resumeTimer' : 'pauseTimer')
            }
          }}
          onOpenLog={() => setView('log')}
          onOpenSettings={() => setSettingsOpen(true)}
          onSave={() => setNotice('Multi-phone rooms stay saved on the bank server.')}
        />
      ) : null}

      {view === 'play' && mode === 'host' && hostView && !hostView.game && hostView.table.status !== 'ended' ? (
        <HostHiddenScreen
          view={hostView}
          now={now}
          notice={notice}
          onInvite={() => setInviteOpen(true)}
          onToggleHide={() => {
            setHideBalances(roomCode, token, false).then(setSnapshot).catch((error: Error) => setNotice(error.message))
          }}
          onEnd={() => {
            if (window.confirm('End the game and rank every company?')) void roomAction('endGame', { reason: 'Ended by the banker.' })
          }}
          onAction={(type, payload) => void roomAction(type, payload)}
        />
      ) : null}

      {view === 'play' && mode === 'host' && hostView?.table.status === 'ended' && (hostView.game || hostView.finalRanking) ? (
        <EndScreen
          game={hostView.game ?? rankingGame(hostView)}
          onReview={() => setView('log')}
          onNewGame={newGame}
        />
      ) : null}

      {view === 'play' && mode === 'player' && playerView ? (
        <PlayerScreen
          view={playerView}
          now={now}
          notice={notice}
          onAction={(type, payload) => void roomAction(type, payload)}
        />
      ) : null}

      {view === 'log' && mode === 'single' && game ? (
        <LogScreen game={game} onBack={() => setView('play')} onChange={apply} />
      ) : null}

      {view === 'log' && mode === 'host' && hostView?.game ? (
        <LogScreen
          game={hostView.game}
          onBack={() => setView('play')}
          onChange={(result) => {
            if (!result.ok) {
              setNotice(result.error ?? 'Nothing to undo.')
              return
            }
            void roomAction('undoLast')
          }}
        />
      ) : null}

      {showEnd && game ? (
        <EndScreen
          game={game}
          onReview={() => setView('log')}
          onNewGame={() => {
            setGame(null)
            saveActiveGame(null)
            setView('setup')
          }}
        />
      ) : null}

      {settingsOpen ? (
        <SettingsPanel
          settings={liveGame?.settings ?? defaults}
          onChange={(settings) => {
            if (mode === 'host') void roomAction('updateSettings', { settings })
            else if (game) apply(updateSettings(game, settings))
            else {
              setDefaults(settings)
              saveDefaultSettings(settings)
            }
          }}
          onReset={() => {
            const official = cloneSettings(OFFICIAL_SETTINGS)
            if (mode === 'host') void roomAction('updateSettings', { settings: official })
            if (game && mode === 'single') apply(updateSettings(game, official))
            setDefaults(official)
            saveDefaultSettings(official)
          }}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      {inviteOpen && roomCode ? (
        <InviteModal code={roomCode} companies={inviteCompanies} onClose={() => setInviteOpen(false)} />
      ) : null}
    </div>
  )
}

function rankingGame(view: HostView): GameState {
  const companies = (view.finalRanking ?? []).map((row) => row.company)
  return {
    id: view.code,
    createdAt: Date.now(),
    name: view.table.name,
    companies,
    initialCompanies: companies,
    initialSettings: OFFICIAL_SETTINGS,
    bankerId: view.table.bankerId,
    seating: companies.map((company) => company.id),
    currentIndex: 0,
    round: view.table.round,
    phase: view.table.phase,
    salaryCollected: true,
    settings: { ...OFFICIAL_SETTINGS, currencySymbol: view.table.currencySymbol, netWorthMultiplier: view.table.netWorthMultiplier },
    timer: view.table.timer,
    roundLimit: view.table.roundLimit,
    events: [],
    transactions: [],
    auction: null,
    status: 'ended',
    endedReason: view.table.endedReason,
  }
}
