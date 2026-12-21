import { useMemo, useState } from 'react'
import {
  COMPANY_COLORS,
  DEFAULT_COMPANY_NAMES,
  suggestedMinutes,
  timerPresets,
} from '../game/defaults'
import { formatMoney } from '../game/format'
import type { EndMode, Settings, SetupCompany } from '../game/types'

interface Props {
  settings: Settings
  onCancel: () => void
  onStart: (input: {
    companies: SetupCompany[]
    endMode: EndMode
    durationMinutes: number
    roundLimit: number | null
    gameName: string
    collectSalaryFirstRound: boolean
    startingCash: number
    startingSalary: number
  }) => void
}

export function SetupScreen({ settings, onCancel, onStart }: Props) {
  const [count, setCount] = useState(4)
  const [companies, setCompanies] = useState<SetupCompany[]>(() =>
    Array.from({ length: 4 }, (_, index) => ({
      name: DEFAULT_COMPANY_NAMES[index],
      color: COMPANY_COLORS[index],
      isBanker: index === 0,
    })),
  )
  const [endMode, setEndMode] = useState<EndMode>('timer')
  const [minutes, setMinutes] = useState(suggestedMinutes(4))
  const [roundLimit, setRoundLimit] = useState('')
  const [gameName, setGameName] = useState('Friday night Oilman')
  const [startingCash, setStartingCash] = useState(settings.startingCash)
  const [startingSalary, setStartingSalary] = useState(settings.startingSalary)
  const [firstRoundSalary, setFirstRoundSalary] = useState(settings.collectSalaryFirstRound)

  const presets = useMemo(() => timerPresets(count), [count])

  function resize(nextCount: number) {
    const safe = Math.max(2, Math.min(12, nextCount))
    setCount(safe)
    setMinutes(suggestedMinutes(safe))
    setCompanies((current) => {
      const next = current.slice(0, safe)
      while (next.length < safe) {
        const index = next.length
        next.push({
          name: DEFAULT_COMPANY_NAMES[index] ?? `Company ${index + 1}`,
          color: COMPANY_COLORS[index % COMPANY_COLORS.length],
          isBanker: false,
        })
      }
      if (!next.some((company) => company.isBanker)) next[0].isBanker = true
      return next
    })
  }

  function updateCompany(index: number, patch: Partial<SetupCompany>) {
    setCompanies((current) =>
      current.map((company, i) => {
        if (patch.isBanker) return { ...company, isBanker: i === index }
        return i === index ? { ...company, ...patch } : company
      }),
    )
  }

  return (
    <div className="page">
      <section className="hero-card">
        <h1>Open the bank</h1>
        <p className="lede">
          Seat 2 to 8 or more companies, mark the banker, and agree how the game ends.
          Play goes to the left from the banker. Each company starts with{' '}
          {formatMoney(startingCash, settings.currencySymbol)} cash and a{' '}
          {formatMoney(startingSalary, settings.currencySymbol)} salary.
        </p>

        <div className="grid-2" style={{ marginTop: 18 }}>
          <label className="field">
            <span>Game name</span>
            <input value={gameName} onChange={(event) => setGameName(event.target.value)} />
          </label>
          <label className="field">
            <span>Companies</span>
            <input
              type="number"
              min={2}
              max={12}
              value={count}
              onChange={(event) => resize(Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span>Starting cash</span>
            <input
              type="number"
              value={startingCash}
              onChange={(event) => setStartingCash(Number(event.target.value))}
            />
          </label>
          <label className="field">
            <span>Starting salary</span>
            <input
              type="number"
              value={startingSalary}
              onChange={(event) => setStartingSalary(Number(event.target.value))}
            />
          </label>
        </div>

        <div className="toggle">
          <div>
            <strong>Collect salary in first round?</strong>
            <div className="muted">Official default is off. Salary starts on later turns.</div>
          </div>
          <input
            type="checkbox"
            checked={firstRoundSalary}
            onChange={(event) => setFirstRoundSalary(event.target.checked)}
            style={{ width: 22, height: 22 }}
          />
        </div>

        <h2>Companies</h2>
        <div className="saved-list">
          {companies.map((company, index) => (
            <div className="setup-company" key={`company-${index}`}>
              <span className="swatch" style={{ background: company.color }} />
              <input
                value={company.name}
                onChange={(event) => updateCompany(index, { name: event.target.value })}
                aria-label={`Company ${index + 1} name`}
              />
              <div className="swatch-row" role="listbox" aria-label={`Company ${index + 1} color`}>
                {COMPANY_COLORS.map((color) => (
                  <button
                    key={color}
                    type="button"
                    className={`swatch-pick ${company.color === color ? 'selected' : ''}`}
                    style={{ background: color }}
                    aria-label={`Use color ${color}`}
                    onClick={() => updateCompany(index, { color })}
                  />
                ))}
              </div>
              <label className="banker-pick">
                <input
                  type="radio"
                  name="banker"
                  checked={company.isBanker}
                  onChange={() => updateCompany(index, { isBanker: true })}
                />
                Banker
              </label>
            </div>
          ))}
        </div>

        <h2>How the game ends</h2>
        <div className="chip-row">
          <button
            type="button"
            className={`btn ${endMode === 'timer' ? 'btn-primary' : ''}`}
            onClick={() => setEndMode('timer')}
          >
            Countdown timer
          </button>
          <button
            type="button"
            className={`btn ${endMode === 'manual' ? 'btn-primary' : ''}`}
            onClick={() => setEndMode('manual')}
          >
            Manual end
          </button>
        </div>
        {endMode === 'timer' ? (
          <div style={{ marginTop: 12 }}>
            <div className="chip-row">
              {presets.map((preset) => (
                <button
                  key={preset.minutes}
                  type="button"
                  className={`btn btn-small ${minutes === preset.minutes ? 'btn-primary' : ''}`}
                  onClick={() => setMinutes(preset.minutes)}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <label className="field" style={{ marginTop: 10, maxWidth: 220 }}>
              <span>Custom minutes</span>
              <input
                type="number"
                min={1}
                value={minutes}
                onChange={(event) => setMinutes(Number(event.target.value))}
              />
            </label>
          </div>
        ) : (
          <p className="muted">Use End Game whenever the table agrees the session is over.</p>
        )}
        <label className="field" style={{ marginTop: 12, maxWidth: 220 }}>
          <span>Optional round limit</span>
          <input
            type="number"
            min={1}
            placeholder="None"
            value={roundLimit}
            onChange={(event) => setRoundLimit(event.target.value)}
          />
        </label>

        <div className="setup-actions" style={{ marginTop: 20 }}>
          <button type="button" className="btn" onClick={onCancel}>
            Back
          </button>
          <button
            type="button"
            className="btn btn-primary"
            data-testid="start-game"
            onClick={() =>
              onStart({
                companies,
                endMode,
                durationMinutes: minutes,
                roundLimit: roundLimit ? Number(roundLimit) : null,
                gameName,
                collectSalaryFirstRound: firstRoundSalary,
                startingCash,
                startingSalary,
              })
            }
          >
            Start game
          </button>
        </div>
      </section>
    </div>
  )
}
