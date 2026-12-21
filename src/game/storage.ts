import type { GameState, Settings } from './types'
import { cloneSettings, OFFICIAL_SETTINGS } from './defaults'

const ACTIVE_KEY = 'oilman.activeGame'
const SAVED_KEY = 'oilman.savedGames'
const DEFAULTS_KEY = 'oilman.defaultSettings'

export interface SavedGameMeta {
  id: string
  name: string
  savedAt: number
  round: number
  status: GameState['status']
  companyNames: string[]
}

interface SavedGameRecord extends SavedGameMeta {
  state: GameState
}

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    if (!raw) return null
    return JSON.parse(raw) as T
  } catch {
    return null
  }
}

export function loadActiveGame(): GameState | null {
  return readJson<GameState>(ACTIVE_KEY)
}

export function saveActiveGame(state: GameState | null): void {
  if (!state) {
    localStorage.removeItem(ACTIVE_KEY)
    return
  }
  localStorage.setItem(ACTIVE_KEY, JSON.stringify(state))
}

export function loadDefaultSettings(): Settings {
  const stored = readJson<Settings>(DEFAULTS_KEY)
  return stored ? { ...cloneSettings(OFFICIAL_SETTINGS), ...stored, drill: stored.drill ?? OFFICIAL_SETTINGS.drill } : cloneSettings(OFFICIAL_SETTINGS)
}

export function saveDefaultSettings(settings: Settings): void {
  localStorage.setItem(DEFAULTS_KEY, JSON.stringify(settings))
}

export function listSavedGames(): SavedGameMeta[] {
  const records = readJson<SavedGameRecord[]>(SAVED_KEY) ?? []
  return records
    .map(({ state: _state, ...meta }) => meta)
    .sort((a, b) => b.savedAt - a.savedAt)
}

export function saveNamedGame(state: GameState): void {
  const records = readJson<SavedGameRecord[]>(SAVED_KEY) ?? []
  const meta: SavedGameRecord = {
    id: state.id,
    name: state.name,
    savedAt: Date.now(),
    round: state.round,
    status: state.status,
    companyNames: state.companies.map((company) => company.name),
    state,
  }
  const next = [meta, ...records.filter((record) => record.id !== state.id)]
  localStorage.setItem(SAVED_KEY, JSON.stringify(next))
}

export function loadNamedGame(id: string): GameState | null {
  const records = readJson<SavedGameRecord[]>(SAVED_KEY) ?? []
  return records.find((record) => record.id === id)?.state ?? null
}

export function deleteNamedGame(id: string): void {
  const records = readJson<SavedGameRecord[]>(SAVED_KEY) ?? []
  localStorage.setItem(
    SAVED_KEY,
    JSON.stringify(records.filter((record) => record.id !== id)),
  )
}
