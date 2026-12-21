import { rankCompanies } from '../game/engine'
import { formatMoney } from '../game/format'
import type { GameState } from '../game/types'

interface Props {
  game: GameState
  onNewGame: () => void
  onReview: () => void
}

export function EndScreen({ game, onNewGame, onReview }: Props) {
  const ranked = rankCompanies(game.companies, game.settings)
  const winners = ranked.filter((row) => row.rank === 1)
  const symbol = game.settings.currencySymbol

  return (
    <div className="page">
      <section className="end-card">
        <div className="winner-banner">
          <div className="brand-kicker">
            {game.endedReason?.toLowerCase().includes('time') ? "Time's up" : 'Final ranking'}
          </div>
          <h1>
            {winners.length > 1
              ? `${winners.map((row) => row.company.name).join(' and ')} tie for the field`
              : `${winners[0]?.company.name} wins the field`}
          </h1>
          <p className="lede">
            {game.endedReason ?? 'Game ended.'} Projected net worth is salary × {game.settings.netWorthMultiplier} plus cash on hand.
          </p>
        </div>
        <div className="rank-cards">
          {ranked.map((row) => (
            <article className="rank-card" key={row.company.id}>
              <div className="row" style={{ justifyContent: 'space-between' }}>
                <strong style={{ color: row.company.color }}>{row.company.name}</strong>
                <span className="badge">{row.tied ? `${row.rank} · tie` : `Rank ${row.rank}`}</span>
              </div>
              <div className="stats">
                <div className="stat"><div className="label">Salary</div><div className="stat-value">{formatMoney(row.company.salary, symbol)}</div></div>
                <div className="stat"><div className="label">Salary × {game.settings.netWorthMultiplier}</div><div className="stat-value">{formatMoney(row.salaryTimes, symbol)}</div></div>
                <div className="stat"><div className="label">Cash</div><div className="stat-value">{formatMoney(row.company.cash, symbol)}</div></div>
                <div className="stat"><div className="label">Net worth</div><div className="stat-value">{formatMoney(row.netWorth, symbol)}</div></div>
              </div>
            </article>
          ))}
        </div>
        <div className="table-wrap end-table">
          <table>
            <thead>
              <tr>
                <th>Rank</th>
                <th>Company</th>
                <th className="num">Salary</th>
                <th className="num">Salary × {game.settings.netWorthMultiplier}</th>
                <th className="num">Cash</th>
                <th className="num">Projected net worth</th>
              </tr>
            </thead>
            <tbody>
              {ranked.map((row) => (
                <tr key={row.company.id}>
                  <td>{row.tied ? `${row.rank} · tie` : row.rank}</td>
                  <td style={{ color: row.company.color }}>{row.company.name}</td>
                  <td className="num">{formatMoney(row.company.salary, symbol)}</td>
                  <td className="num">{formatMoney(row.salaryTimes, symbol)}</td>
                  <td className="num">{formatMoney(row.company.cash, symbol)}</td>
                  <td className="num">{formatMoney(row.netWorth, symbol)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onReview}>Review log</button>
          <button type="button" className="btn btn-primary" onClick={onNewGame}>New game</button>
        </div>
      </section>
    </div>
  )
}
