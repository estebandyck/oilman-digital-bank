import { DRILL_DEPTHS, OFFICIAL_SETTINGS, cloneSettings } from '../game/defaults'
import type { DrillDepth, Settings, Terrain } from '../game/types'

interface Props {
  settings: Settings
  onChange: (settings: Settings) => void
  onClose: () => void
  onReset: () => void
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number
  onChange: (value: number) => void
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="number" value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  )
}

export function SettingsPanel({ settings, onChange, onClose, onReset }: Props) {
  function patch(partial: Partial<Settings>) {
    onChange({ ...settings, ...partial })
  }

  function patchDrill(terrain: Terrain, depth: DrillDepth, field: 'cost' | 'salaryIncrease', value: number) {
    const next = cloneSettings(settings)
    next.drill[terrain][depth] = {
      ...next.drill[terrain][depth],
      [field]: field === 'salaryIncrease' && next.drill[terrain][depth].salaryIncrease == null ? null : value,
    }
    if (field === 'salaryIncrease' && (depth === 'L1' || depth === 'L2' || depth === 'L3')) {
      next.drill[terrain][depth].salaryIncrease = value
    }
    onChange(next)
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(event) => event.stopPropagation()} style={{ width: 'min(920px, 100%)' }}>
        <h2>Bank settings</h2>
        <p className="muted">
          Official values come from the 1988 rules and the current score pad. Ambiguous rules stay editable.
        </p>
        <div className="settings-grid">
          <NumberField label="Starting cash" value={settings.startingCash} onChange={(startingCash) => patch({ startingCash })} />
          <NumberField label="Starting salary" value={settings.startingSalary} onChange={(startingSalary) => patch({ startingSalary })} />
          <NumberField label="Min bid per hole (1–5)" value={settings.minBidPerHole} onChange={(minBidPerHole) => patch({ minBidPerHole })} />
          <NumberField label="Small lease max holes" value={settings.smallLeaseMaxHoles} onChange={(smallLeaseMaxHoles) => patch({ smallLeaseMaxHoles })} />
          <NumberField label="Min bid, 6–9 holes" value={settings.largeLeaseMinBid} onChange={(largeLeaseMinBid) => patch({ largeLeaseMinBid })} />
          <NumberField label="Net-worth multiplier" value={settings.netWorthMultiplier} onChange={(netWorthMultiplier) => patch({ netWorthMultiplier })} />
          <NumberField label="Loan amount" value={settings.loanAmount} onChange={(loanAmount) => patch({ loanAmount })} />
          <NumberField label="Repayment per turn" value={settings.loanRepaymentPerTurn} onChange={(loanRepaymentPerTurn) => patch({ loanRepaymentPerTurn })} />
          <NumberField label="Total repayment" value={settings.loanTotalRepayment} onChange={(loanTotalRepayment) => patch({ loanTotalRepayment })} />
          <NumberField label="Dry attempts for loan" value={settings.loanDryAttemptsMin} onChange={(loanDryAttemptsMin) => patch({ loanDryAttemptsMin })} />
          <NumberField label="Loan if salary below" value={settings.loanSalaryBelow} onChange={(loanSalaryBelow) => patch({ loanSalaryBelow })} />
          <NumberField label="Loan if cash below" value={settings.loanCashBelow} onChange={(loanCashBelow) => patch({ loanCashBelow })} />
          <NumberField label="Repay when salary reaches" value={settings.loanRepaymentSalaryMin} onChange={(loanRepaymentSalaryMin) => patch({ loanRepaymentSalaryMin })} />
          <label className="field">
            <span>Currency symbol</span>
            <input value={settings.currencySymbol} onChange={(event) => patch({ currencySymbol: event.target.value || '$' })} />
          </label>
          <label className="field">
            <span>Deepening cost</span>
            <select
              value={settings.deepeningCostRule}
              onChange={(event) => patch({ deepeningCostRule: event.target.value as Settings['deepeningCostRule'] })}
            >
              <option value="full">Full listed level cost</option>
              <option value="difference">Difference from previous level</option>
            </select>
          </label>
          <label className="field">
            <span>Tie handling</span>
            <select
              value={settings.tieBreak}
              onChange={(event) => patch({ tieBreak: event.target.value as Settings['tieBreak'] })}
            >
              <option value="shared">Shared rank</option>
              <option value="higherCash">Higher cash wins</option>
              <option value="higherSalary">Higher salary wins</option>
            </select>
          </label>
        </div>

        <div className="toggle">
          <span>Collect salary in first round</span>
          <input type="checkbox" checked={settings.collectSalaryFirstRound} onChange={(event) => patch({ collectSalaryFirstRound: event.target.checked })} />
        </div>
        <div className="toggle">
          <span>Allow negative cash</span>
          <input type="checkbox" checked={settings.allowNegativeCash} onChange={(event) => patch({ allowNegativeCash: event.target.checked })} />
        </div>
        <div className="toggle">
          <span>Block bids and drills that exceed cash</span>
          <input type="checkbox" checked={settings.blockInsufficientFunds} onChange={(event) => patch({ blockInsufficientFunds: event.target.checked })} />
        </div>
        <div className="toggle">
          <span>Allow player-to-player transfers</span>
          <input type="checkbox" checked={settings.allowPlayerTransfers} onChange={(event) => patch({ allowPlayerTransfers: event.target.checked })} />
        </div>
        <div className="toggle">
          <span>Warn when bidding with 3+ undrilled leases</span>
          <input type="checkbox" checked={settings.enforceThreeLeaseWarning} onChange={(event) => patch({ enforceThreeLeaseWarning: event.target.checked })} />
        </div>
        <div className="toggle">
          <span>Banker-only actions in multi-phone rooms</span>
          <input
            type="checkbox"
            checked={Boolean(settings.bankerOnlyActions)}
            onChange={(event) => patch({ bankerOnlyActions: event.target.checked })}
          />
        </div>

        <h3>Drilling cost and salary table</h3>
        <div className="table-wrap drill-table">
          <table>
            <thead>
              <tr>
                <th>Level</th>
                <th>Land cost</th>
                <th>Land salary +</th>
                <th>Offshore cost</th>
                <th>Offshore salary +</th>
              </tr>
            </thead>
            <tbody>
              {DRILL_DEPTHS.map((depth) => (
                <tr key={depth.id}>
                  <td>{depth.label}</td>
                  <td>
                    <input
                      type="number"
                      value={settings.drill.land[depth.id].cost}
                      onChange={(event) => patchDrill('land', depth.id, 'cost', Number(event.target.value))}
                    />
                  </td>
                  <td>
                    {settings.drill.land[depth.id].salaryIncrease == null ? (
                      <span className="muted">Depends on strike</span>
                    ) : (
                      <input
                        type="number"
                        value={settings.drill.land[depth.id].salaryIncrease ?? 0}
                        onChange={(event) => patchDrill('land', depth.id, 'salaryIncrease', Number(event.target.value))}
                      />
                    )}
                  </td>
                  <td>
                    <input
                      type="number"
                      value={settings.drill.offshore[depth.id].cost}
                      onChange={(event) => patchDrill('offshore', depth.id, 'cost', Number(event.target.value))}
                    />
                  </td>
                  <td>
                    {settings.drill.offshore[depth.id].salaryIncrease == null ? (
                      <span className="muted">Depends on strike</span>
                    ) : (
                      <input
                        type="number"
                        value={settings.drill.offshore[depth.id].salaryIncrease ?? 0}
                        onChange={(event) => patchDrill('offshore', depth.id, 'salaryIncrease', Number(event.target.value))}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="setup-actions" style={{ marginTop: 16 }}>
          <button type="button" className="btn" onClick={onReset}>
            Reset to official defaults
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Done
          </button>
        </div>
        <p className="muted">Official starting cash is {OFFICIAL_SETTINGS.startingCash.toLocaleString('en-US')}.</p>
      </div>
    </div>
  )
}
