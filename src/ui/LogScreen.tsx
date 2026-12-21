import { exportLogCsv, undoEvent, undoLast } from '../game/engine'
import { formatMoney, formatTime } from '../game/format'
import type { ActionResult, GameState } from '../game/types'

interface Props {
  game: GameState
  onBack: () => void
  onChange: (result: ActionResult) => void
}

export function LogScreen({ game, onBack, onChange }: Props) {
  function downloadCsv() {
    const blob = new Blob([exportLogCsv(game)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${game.name.replaceAll(' ', '-').toLowerCase()}-bank-log.csv`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="page">
      <section className="panel">
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <h1>Transaction log</h1>
          <div className="chip-row">
            <button type="button" className="btn" data-testid="undo-last" onClick={() => onChange(undoLast(game))}>
              Undo last
            </button>
            <button type="button" className="btn" onClick={downloadCsv}>
              Export CSV
            </button>
            <button type="button" className="btn btn-primary" onClick={onBack}>
              Back to table
            </button>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Time</th>
                <th>Round</th>
                <th>Company</th>
                <th>Action</th>
                <th className="num">Amount</th>
                <th className="num">Cash</th>
                <th className="num">Salary</th>
                <th>Note</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {game.transactions.length === 0 ? (
                <tr>
                  <td colSpan={9} className="muted">No transactions yet.</td>
                </tr>
              ) : (
                [...game.transactions].reverse().map((tx) => (
                  <tr key={tx.id}>
                    <td>{formatTime(tx.timestamp)}</td>
                    <td>{tx.round}</td>
                    <td>{tx.companyName}</td>
                    <td>{tx.action}</td>
                    <td className="num">{formatMoney(tx.amount, game.settings.currencySymbol)}</td>
                    <td className="num">
                      {formatMoney(tx.cashBefore, game.settings.currencySymbol)} → {formatMoney(tx.cashAfter, game.settings.currencySymbol)}
                    </td>
                    <td className="num">
                      {formatMoney(tx.salaryBefore, game.settings.currencySymbol)} → {formatMoney(tx.salaryAfter, game.settings.currencySymbol)}
                    </td>
                    <td>{tx.note}</td>
                    <td>
                      <button
                        type="button"
                        className="btn btn-small"
                        onClick={() => {
                          if (window.confirm('Undo this transaction and recalculate later entries?')) {
                            onChange(undoEvent(game, tx.eventId))
                          }
                        }}
                      >
                        Undo
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
