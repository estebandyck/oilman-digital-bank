import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { GameState } from '../src/game/types.ts'

export interface SeatClaim {
  companyId: string
  pinHash: string
  sessionToken: string
}

export interface RoomRecord {
  code: string
  hostToken: string
  createdAt: number
  revision: number
  hideOtherBalances: boolean
  game: GameState
  claims: SeatClaim[]
}

export class RoomStore {
  private rooms = new Map<string, RoomRecord>()
  private dir: string

  constructor(dir: string) {
    this.dir = dir
    mkdirSync(dir, { recursive: true })
    for (const file of readdirSync(dir)) {
      if (!file.endsWith('.json')) continue
      try {
        const room = JSON.parse(readFileSync(join(dir, file), 'utf8')) as RoomRecord
        this.rooms.set(room.code, room)
      } catch {
        // Skip a damaged room file and keep the rest of the bank open.
      }
    }
  }

  get(code: string): RoomRecord | undefined {
    return this.rooms.get(code.toUpperCase())
  }

  save(room: RoomRecord): void {
    this.rooms.set(room.code, room)
    writeFileSync(join(this.dir, `${room.code}.json`), JSON.stringify(room))
  }

  list(): RoomRecord[] {
    return [...this.rooms.values()]
  }
}
