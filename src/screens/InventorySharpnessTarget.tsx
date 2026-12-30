import { useState } from 'react'
import type { DamageCandidate, DamageScenario } from '../core/purpose/damageComposition'
import { MAX_ENCHANT_POINT_BALANCE, hasCompleteEnchantPositions } from '../core/purpose/enchantComposition'
import { searchSharpnessTarget } from '../core/purpose/sharpnessPlan'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import { damageItemLabel, formatDamageExtent } from './damagePresentation'
import { SharpnessCardSlots } from './SharpnessCardSlots'
import styles from './purposeEvaluation.module.css'

type Search = ReturnType<typeof searchSharpnessTarget>
const read = (input: string) => input.trim() === '' ? undefined : Number(input)

export function InventorySharpnessTarget({ items, weapons, armors, fixedArmorId, scenario, confirmed, confirmations, armorConfirmations }: {
  readonly items: readonly InventoryGridItem[]
  readonly weapons: readonly DamageCandidate[]
  readonly armors: readonly DamageCandidate[]
  readonly fixedArmorId?: string
  readonly scenario: DamageScenario
  readonly confirmed: boolean
  readonly confirmations: ReadonlyMap<string, string>
  readonly armorConfirmations: ReadonlyMap<string, string>
}) {
  const [armorId, setArmorId] = useState(fixedArmorId ?? '')
  const [budget, setBudget] = useState('')
  const [target, setTarget] = useState('')
  const [selected, setSelected] = useState<ReadonlyMap<string, string>>(() => new Map())
  const [result, setResult] = useState<Search>()
  const hud = scenario.directCue === true
  const metric = hud ? '条件付きHUD単発値' : '条件付きCustom magnitude（絶対値）'
  const change = (setter: (value: string) => void, value: string) => {
    setter(value)
    setResult(undefined)
  }
  const selectedArmor = armors.find(({ item }) => item.instanceId === armorId)?.item

  return <details>
    <summary>目標を満たす強化案を探す</summary>
    <section aria-labelledby="sharpness-target-title">
      <h4 id="sharpness-target-title">単発目標と強化ポイント</h4>
      <p>同じ防具と単発条件で、選んだ武器から目標に届く最小費用の案を探します。目標の指標は{metric}です。</p>
      <form onSubmit={(event) => {
        event.preventDefault()
        setResult(searchSharpnessTarget(items, {
          selectedWeapons: selected, armorId, fixedArmorId, scenario, confirmedScenario: confirmed,
          confirmations, armorConfirmations, target: read(target), balance: read(budget),
        }))
      }}>
        <div className={styles.fields}>
          <label>目標比較に使う防具<select required value={armorId} disabled={fixedArmorId !== undefined}
            onChange={(event) => change(setArmorId, event.target.value)}>
            <option value="">選択してください</option>
            {armors.map(({ item }) => <option key={item.instanceId} value={item.instanceId}>{damageItemLabel(item)}</option>)}
          </select></label>
          <label>強化に使えるポイント<input type="number" min={0} max={MAX_ENCHANT_POINT_BALANCE} step={1}
            value={budget} onChange={(event) => change(setBudget, event.target.value)} /></label>
          <label>単発の目標値<input type="number" min={hud ? 1 : undefined} max={hud ? 0x7fffffff : undefined} step={hud ? 1 : 'any'}
            value={target} onChange={(event) => change(setTarget, event.target.value)} /></label>
        </div>
        <fieldset className={styles.assumptions}><legend>比較する武器</legend>
          {weapons.map(({ item, signature }) => <div key={item.instanceId} data-sharpness-target-weapon={item.instanceId}>
            <details><summary>{damageItemLabel(item)} の枠を確認</summary><SharpnessCardSlots weapon={item} /></details>
            <label><input type="checkbox" checked={selected.get(item.instanceId) === signature} onChange={(event) => {
              const checked = event.target.checked
              setSelected((previous) => {
                const next = new Map(previous)
                if (checked) next.set(item.instanceId, signature)
                else next.delete(item.instanceId)
                return next
              })
              setResult(undefined)
            }} />{hasCompleteEnchantPositions(item) ? '候補枠・選択済みTier・金色枠を確認して比較する' : '確認済みの現状を比較する'}</label>
          </div>)}
        </fieldset>
        <button type="submit" disabled={!selected.size || !selectedArmor}>目標に届く案を探す</button>
      </form>
      {result?.status === 'held' && <p role="status">確認済みの防具・武器、使用可能なポイントと正の目標値を指定してください。</p>}
      {result?.status === 'compared' && <>
        <dl className="readiness-counts" aria-label="単発目標の探索件数">
          {result.minimumPoints !== undefined && <div><dt>確認できた最小追加ポイント</dt><dd>{result.minimumPoints}</dd></div>}
          <div><dt>同じ最小費用の案</dt><dd>{result.minimumCount}</dd></div>
          <div><dt>比較した案</dt><dd>{result.evaluatedPlans}</dd></div>
          <div><dt>確認待ちの武器</dt><dd>{result.heldWeapons}</dd></div>
          <div><dt>保留した案</dt><dd>{result.heldPlans}</dd></div>
          <div><dt>未探索の武器</dt><dd>{result.uncheckedWeapons}</dd></div>
          <div><dt>未探索の案</dt><dd>{result.uncheckedPlans}</dd></div>
          <div><dt>条件次第で届く案</dt><dd>{result.contingentCount}</dd></div>
          {result.minimumPoints !== undefined && <div><dt>最小費用より安い条件次第の案</dt><dd>{result.cheaperContingent}</dd></div>}
        </dl>
        {result.minimumPoints === undefined && <p role="status">確認した案には目標を確実に満たす構成がありません。</p>}
        {result.minimumCount > result.rows.length && <p>同じ費用のうち{result.rows.length}例を表示します。</p>}
        <ul className={styles.candidates}>{result.rows.map(({ current, hit, points, changes }) => {
          const weapon = current.items[0].item
          const before = hud ? current.hud : current.raw
          const after = hud ? hit.hud : hit.raw
          return <li key={JSON.stringify([weapon.instanceId, changes])} data-sharpness-target-build={weapon.instanceId} data-sharpness-target-points={points}>
            <h4>{damageItemLabel(weapon)}</h4>
            <p>防具 {damageItemLabel(current.items[1].item)} · 追加 {points} ポイント</p>
            {!!changes.length && <ul>{changes.map(({ slot, from, to, points: cost }) =>
              <li key={slot}>枠 {slot} · Tier {from} → {to} · {cost} ポイント</li>)}</ul>}
            {before && after && <p>{metric} {formatDamageExtent(before)} → {formatDamageExtent(after)}</p>}
          </li>
        })}</ul>
        <p>確認できた範囲で区間の下端が目標以上の案を表示します。</p>
      </>}
    </section>
  </details>
}
