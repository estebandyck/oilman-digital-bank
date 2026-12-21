import type { ViewerSnapshot } from '../game/privacy'
import type { EndMode, Settings, SetupCompany } from '../game/types'

export interface LobbyCompany {
  id: string
  name: string
  color: string
  isBanker: boolean
  claimed: boolean
}

export interface Lobby {
  code: string
  name: string
  status: string
  companies: LobbyCompany[]
}

async function parse(response: Response) {
  const body = await response.json()
  if (!response.ok) {
    throw new Error(body.error ?? 'The bank could not complete that request.')
  }
  return body
}

export async function createRoom(input: {
  companies: SetupCompany[]
  settings: Settings
  endMode: EndMode
  durationMinutes: number
  roundLimit: number | null
  gameName: string
}) {
  return parse(
    await fetch('/api/rooms', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
    }),
  ) as Promise<{ code: string; hostToken: string; snapshot: ViewerSnapshot }>
}

export async function loadLobby(code: string): Promise<Lobby> {
  return parse(await fetch(`/api/rooms/${code}/lobby`)) as Promise<Lobby>
}

export async function claimCompany(code: string, companyId: string, pin: string, sessionToken?: string) {
  return parse(
    await fetch(`/api/rooms/${code}/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ companyId, pin, sessionToken }),
    }),
  ) as Promise<{ sessionToken: string; snapshot: ViewerSnapshot }>
}

export async function loadSnapshot(code: string, token: string): Promise<ViewerSnapshot> {
  return parse(await fetch(`/api/rooms/${code}/snapshot?token=${encodeURIComponent(token)}`)) as Promise<ViewerSnapshot>
}

export async function postAction(
  code: string,
  token: string,
  type: string,
  payload: Record<string, unknown> = {},
) {
  return parse(
    await fetch(`/api/rooms/${code}/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, type, payload }),
    }),
  ) as Promise<{ warning: string | null; snapshot: ViewerSnapshot }>
}

export async function setHideBalances(code: string, token: string, hideOtherBalances: boolean) {
  return parse(
    await fetch(`/api/rooms/${code}/hide-balances`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, hideOtherBalances }),
    }),
  ) as Promise<ViewerSnapshot>
}

export function subscribeRoom(
  code: string,
  token: string,
  onSnapshot: (snapshot: ViewerSnapshot) => void,
  onFallback: () => void,
): () => void {
  const source = new EventSource(`/api/rooms/${code}/events?token=${encodeURIComponent(token)}`)
  source.onmessage = (event) => {
    onSnapshot(JSON.parse(event.data) as ViewerSnapshot)
  }
  source.onerror = () => {
    onFallback()
  }
  const poll = window.setInterval(() => {
    if (source.readyState !== EventSource.OPEN) onFallback()
  }, 2500)
  return () => {
    source.close()
    window.clearInterval(poll)
  }
}

export function roomSessionKey(code: string) {
  return `oilman.room.${code.toUpperCase()}`
}

export function hostSessionKey(code: string) {
  return `oilman.host.${code.toUpperCase()}`
}
