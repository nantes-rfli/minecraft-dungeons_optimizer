import { useState } from 'react'
import type { Scenario } from '../core/types'

export function RangedTimeAllocationControls({ scenario, onChange }: {
  readonly scenario: Scenario
  readonly onChange: (scenario: Scenario) => void
}) {
  const [draft, setDraft] = useState('')
  const alternatives = scenario.rangedTimeShareAlternatives ?? []
  const stock = scenario.rangedStartingAmmo
  const invalidStock = stock !== undefined && (!Number.isSafeInteger(stock) || stock < 0)
  const proposed = Number(draft)
  const canAdd = proposed > 0 && proposed < 1 && proposed !== scenario.rangedTimeShare
    && !alternatives.includes(proposed)
  return <fieldset>
    <legend>遠距離の攻撃時間と矢数</legend>
    <label>基本の時間割合<input aria-label="遠距離時間割合" type="number" min="0.01" max="0.99" step="0.05" value={scenario.rangedTimeShare ?? ''} placeholder="明示入力が必要"
      onChange={(event) => {
        const share = event.target.value === '' ? undefined : Number(event.target.value)
        const remaining = alternatives.filter((alternative) => alternative !== share)
        onChange({ ...scenario, rangedTimeShare: share, rangedTimeShareAlternatives: remaining.length ? remaining : undefined })
      }} /></label>
    <label>比較する追加の時間割合<input aria-label="比較に追加する時間割合" type="number" min="0.01" max="0.99" step="any" value={draft} onChange={(event) => setDraft(event.target.value)} /></label>
    <button type="button" disabled={!canAdd} onClick={() => {
      onChange({ ...scenario, rangedTimeShareAlternatives: [...alternatives, proposed] })
      setDraft('')
    }}>時間割合を候補に追加</button>
    {alternatives.length > 0 && <ul aria-label="追加した遠距離時間割合">
      {alternatives.map((share) => <li key={share}>
        {share} <button type="button" aria-label={`時間割合 ${share} を候補から外す`} onClick={() => {
          const remaining = alternatives.filter((alternative) => alternative !== share)
          onChange({ ...scenario, rangedTimeShareAlternatives: remaining.length ? remaining : undefined })
        }}>候補から外す</button>
      </li>)}
    </ul>}
    <label>開始時の通常矢数（全候補で共通）<input type="number" min="0" max={Number.MAX_SAFE_INTEGER} step="1"
      value={Number.isNaN(stock) ? '' : stock ?? ''} placeholder="空欄なら武器の記録を使用" aria-invalid={invalidStock}
      onInput={({ currentTarget }) => onChange({ ...scenario, rangedStartingAmmo: currentTarget.value === '' && !currentTarget.validity.badInput ? undefined : currentTarget.valueAsNumber })} /></label>
    {invalidStock && <p role="alert">開始時の通常矢数は0以上の整数で入力してください。</p>}
    <p>拾得を終えた射撃開始時点で、全候補の矢数をそろえて比べます。候補ごとに矢数が異なる場合は空欄にして武器の記録を使います。</p>
  </fieldset>
}
