import { useState } from 'react'
import { compareSharpnessPlan, isSharpnessPlanWeapon } from '../core/purpose/sharpnessPlan'
import type { RequiredDamageEquipment } from '../core/purpose/damageEquipmentScope'
import { damageCandidateReason, type DamageBuild, type DamageCandidate, type DamageScenario } from '../core/purpose/damageComposition'
import { MAX_ENCHANT_POINT_BALANCE } from '../core/purpose/enchantComposition'
import { resolveEnchantment } from '../data/enchantmentCatalog'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import styles from './purposeEvaluation.module.css'

type Report = ReturnType<typeof compareSharpnessPlan>
const number = (value: number) => Number(value.toPrecision(9)).toString()
const extent = ([min, max]: readonly [number, number]) => min === max ? number(min) : `${number(min)} ～ ${number(max)}`
const name = (id: string) => resolveEnchantment(id)?.name.ja ?? id
const label = (item: InventoryGridItem) => `${item.catalog.name.ja ?? item.catalog.name.en} · Power ${item.powerLevel} · ${item.instanceId}`
const pending = {
  budget: '使用可能なポイントを0〜1,000の整数で指定してください。',
  confirmation: '候補枠・現在の選択・金色枠と予算の確認待ちです。',
  positions: '通常3枠それぞれの3候補と、現在の選択・Tier、金色枠を確認できるまで強化案を保留します。',
}

function Hit({ after, before }: { after: DamageBuild; before?: DamageBuild }) {
  return <dl className="readiness-counts">
    <div><dt>合計Sharpness Level</dt><dd>{before && `${before.level} → `}{after.level}</dd></div>
    <div><dt>条件付きCustom magnitude（絶対値）</dt><dd>{before && `${extent(before.raw)} → `}{extent(after.raw)}</dd></div>
    {after.hud && <div><dt>条件付きHUD単発値</dt><dd>{before?.hud && `${extent(before.hud)} → `}{extent(after.hud)}</dd></div>}
  </dl>
}

export function InventorySharpnessPlan({ items, candidates, scenario, confirmed, confirmations, armorConfirmations, initialEquipment }: {
  readonly items: readonly InventoryGridItem[]
  readonly candidates: readonly DamageCandidate[]
  readonly scenario: DamageScenario
  readonly confirmed: boolean
  readonly confirmations: ReadonlyMap<string, string>
  readonly armorConfirmations: ReadonlyMap<string, string>
  readonly initialEquipment?: RequiredDamageEquipment
}) {
  const confirmedCandidates = candidates.filter((candidate) => candidate.legal && !damageCandidateReason(candidate, 'melee')
    && confirmations.get(candidate.item.instanceId) === candidate.signature)
  const weapons = confirmedCandidates.filter(({ item }) => isSharpnessPlanWeapon(item))
  const armors = confirmedCandidates.filter(({ item, signature }) => item.category === 'armor' && armorConfirmations.get(item.instanceId) === signature)
  const [weaponId, setWeaponId] = useState(() => weapons.find(({ item }) => item.instanceId === initialEquipment?.weaponId)?.item.instanceId ?? '')
  const [armorId, setArmorId] = useState(() => armors.find(({ item }) => item.instanceId === initialEquipment?.armorId)?.item.instanceId ?? '')
  const [budget, setBudget] = useState('')
  const [checked, setChecked] = useState(false)
  const [result, setResult] = useState<Report>()
  const weapon = weapons.find(({ item }) => item.instanceId === weaponId)?.item
  const change = (setter: (value: string) => void, value: string) => {
    setter(value)
    setChecked(false)
    setResult(undefined)
  }

  return <section aria-labelledby="sharpness-plan-title">
    <h3 id="sharpness-plan-title">Sharpness強化の単発比較</h3>
    <p>Soul Knife・Eternal Knife・Truthseekerの一次Lungeが対象です。上で確認した単発条件と同じ防具で、現状から必要な追加ポイントと強化後の単発値を比較します。</p>
    {(!weapons.length || !armors.length) && <p>上の単発比較で対象武器と防具の効果を確認すると、比較相手に選べます。</p>}
    <form onSubmit={(event) => {
      event.preventDefault()
      setResult(compareSharpnessPlan(items, {
        weaponId, armorId, balance: budget.trim() ? Number(budget) : undefined, confirmedUpgrade: checked,
        scenario, confirmedScenario: confirmed, confirmations, armorConfirmations,
      }))
    }}>
      <div className={styles.fields}>
        <label>強化を比較する武器<select required value={weaponId} onChange={(event) => change(setWeaponId, event.target.value)}>
          <option value="">選択してください</option>
          {weapons.map(({ item }) => <option key={item.instanceId} value={item.instanceId}>{label(item)}</option>)}
        </select></label>
        <label>比較相手の防具<select required value={armorId} onChange={(event) => change(setArmorId, event.target.value)}>
          <option value="">選択してください</option>
          {armors.map(({ item }) => <option key={item.instanceId} value={item.instanceId}>{label(item)}</option>)}
        </select></label>
        <label>使用可能なEnchantポイント<input type="number" min={0} max={MAX_ENCHANT_POINT_BALANCE} step={1}
          value={budget} onChange={(event) => change(setBudget, event.target.value)} /></label>
      </div>
      {weapon && <fieldset className={styles.assumptions}><legend>武器の現在の枠</legend>
        <ul>{weapon.enchantmentSlots.map(({ candidates: choices, selected }, index) => <li key={index}>
          枠 {index + 1} · {choices.map(name).join(' / ')} · {selected ? `${name(selected.enchantmentId)} Tier ${selected.tier}` : '選択なし'}
        </li>)}</ul>
        <p>{weapon.gildedEnchantment ? `金色枠 ${name(weapon.gildedEnchantment.enchantmentId)} Tier ${weapon.gildedEnchantment.tier}` : '金色枠なし'}</p>
        <label><input type="checkbox" checked={checked} onChange={(event) => { setChecked(event.target.checked); setResult(undefined) }} />
          候補枠・選択済みTier・金色枠と、使用できるポイントを確認した</label>
      </fieldset>}
      <button type="submit" disabled={!weapons.length || !armors.length}>予算内の強化案を比較</button>
    </form>
    {result?.status === 'held' && <p role="status">現在の組み合わせを単発評価できないため保留です。上の条件と個体の確認を見直してください。</p>}
    {result?.status === 'compared' && <>
      <p>同じ防具 {label(result.baseline.items[1].item)}。区間は指定した順序条件の範囲で、強化前と強化後の端点が同時に成立するとは限りません。</p>
      <ul className={styles.candidates}>
        <li data-sharpness-plan-points={0}><h4>現状 · 追加 0 ポイント</h4><Hit after={result.baseline} /></li>
        {result.paid.map(({ points, changes, hit }) => <li key={changes.map(({ slot, to }) => `${slot}:${to}`).join(',')} data-sharpness-plan-points={points}>
          <h4>追加 {points} ポイント</h4>
          <ul>{changes.map(({ slot, from, to, points: cost }) => <li key={slot}>枠 {slot} · Tier {from} → {to} · {cost} ポイント</li>)}</ul>
          <Hit before={result.baseline} after={hit} />
        </li>)}
      </ul>
      <p>比較した強化案 {result.paid.length} 件 · 単発値を保留した案 {result.heldCount} 件 · 未探索 {result.uncheckedCount} 件</p>
      {result.pending && <p role="status">{pending[result.pending]}</p>}
      {!result.pending && !result.paid.length && !result.heldCount && <p role="status">予算内で追加できるSharpness強化はありません。</p>}
      {result.uncheckedCount > 0 && <p role="status">探索上限に達したため、比較できた案のみを表示します。</p>}
    </>}
  </section>
}
