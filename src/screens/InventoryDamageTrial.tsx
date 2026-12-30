import { useState } from 'react'
import type { DamageBuild, DamageScenario } from '../core/purpose/damageComposition'
import type { RequiredDamageEquipment } from '../core/purpose/damageEquipmentScope'
import { compareDamageTrial } from '../core/purpose/damageTrial'
import { DAMAGE_TRIAL_WEAPONS } from '../core/purpose/damageTrialSupport'
import { getEquipmentCatalogEntry } from '../data/equipmentCatalog'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import { damageItemLabel, formatDamageExtent, formatDamageNumber } from './damagePresentation'
import styles from './purposeEvaluation.module.css'

type Result = ReturnType<typeof compareDamageTrial>

export function InventoryDamageTrial({ items, example, required, scenario, confirmed, confirmations, armorConfirmations }: {
  readonly items: readonly InventoryGridItem[]
  readonly example: DamageBuild
  readonly required?: RequiredDamageEquipment
  readonly scenario: DamageScenario
  readonly confirmed: boolean
  readonly confirmations: ReadonlyMap<string, string>
  readonly armorConfirmations: ReadonlyMap<string, string>
}) {
  const [catalogId, setCatalogId] = useState('')
  const [tier, setTier] = useState('')
  const [checked, setChecked] = useState(false)
  const [result, setResult] = useState<Result>()
  const [weapon, armor] = example.items

  function change(setValue: (value: string) => void, value: string) {
    setValue(value)
    setChecked(false)
    setResult(undefined)
  }

  return <details>
    <summary>入手候補の近接単発を試す</summary>
    <section aria-labelledby="damage-trial-title">
      <h3 id="damage-trial-title">入手候補と現在の単発比較</h3>
      <p>現在の構成例は {damageItemLabel(weapon.item)} と {damageItemLabel(armor.item)}。候補は同じ防具、係数M、対象条件で試します。</p>
      <form onSubmit={(event) => {
        event.preventDefault()
        setResult(compareDamageTrial(items, { catalogId, sharpnessTier: tier === '' ? undefined : Number(tier), confirmed: checked }, {
          current: { weaponId: weapon.item.instanceId, armorId: armor.item.instanceId }, required,
          scenario, confirmed, confirmations, armorConfirmations,
        }))
      }}>
        <div className={styles.fields}>
          <label>試す近接武器<select value={catalogId} onChange={(event) => change(setCatalogId, event.target.value)}>
            <option value="">選択してください</option>
            {DAMAGE_TRIAL_WEAPONS.map((id) => {
              const entry = getEquipmentCatalogEntry('melee', id)
              return <option key={id} value={id}>{entry?.name.ja ?? entry?.name.en ?? id}</option>
            })}
          </select></label>
          <label>候補のSharpness<select value={tier} onChange={(event) => change(setTier, event.target.value)}>
            <option value="">選択してください</option><option value="0">選択済みなし</option>
            <option value="1">通常枠1つ · Tier I</option><option value="2">通常枠1つ · Tier II</option><option value="3">通常枠1つ · Tier III</option>
          </select></label>
        </div>
        <label><input type="checkbox" checked={checked} onChange={(event) => { setChecked(event.target.checked); setResult(undefined) }} />
          通常の金色枠なし・他の選択済み効果なしとして比較する</label>
        <p>仮入力した効果を使う一次Lungeの比較です。Truthseekerは対象の現在・最大Healthが必要です。</p>
        <button type="submit">入手候補の単発値を比較</button>
      </form>
      {result?.status === 'held' && <p role="status">入手候補の効果と単発条件を確認してください。</p>}
      {result?.status === 'compared' && <>
        <ul className={styles.candidates}>
          <li data-damage-trial-current={JSON.stringify(result.current.items.map(({ item }) => item.instanceId))}>
            <h4>現在 · {damageItemLabel(weapon.item)}</h4>
            <dl className="readiness-counts">
              <div><dt>条件付きCustom magnitude（絶対値）</dt><dd>{formatDamageExtent(result.current.raw)}</dd></div>
              {result.current.hud && <div><dt>条件付きHUD単発値</dt><dd>{formatDamageExtent(result.current.hud)}</dd></div>}
            </dl>
          </li>
          <li data-damage-trial-result={result.trial.id}>
            <h4>仮入力 · {result.trial.name}</h4>
            <dl className="readiness-counts">
              <div><dt>条件付きCustom magnitude（絶対値）</dt><dd>{formatDamageNumber(result.trial.raw)}</dd></div>
              {result.trial.hud !== undefined && <div><dt>条件付きHUD単発値</dt><dd>{formatDamageNumber(result.trial.hud)}</dd></div>}
            </dl>
          </li>
        </ul>
        <p>現在と候補を同じ条件で評価した例です。区間の端点が同時に成立するとは限りません。</p>
      </>}
    </section>
  </details>
}
