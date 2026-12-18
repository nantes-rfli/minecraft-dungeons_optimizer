import { useMemo, useState } from 'react'
import {
  enchantItemConfirmation, enchantTargetApplies, hasCompleteEnchantPositions, searchEnchantComposition, targetPermanentLevels,
  type EnchantHoldReason, type EnchantPlan, type EnchantTarget,
} from '../core/purpose/enchantComposition'
import type { Inventory } from '../core/types'
import { resolveEnchantment } from '../data/enchantmentCatalog'
import { ENCHANT_COMPOSITION_SCOPE, NATIVE_SELECTABLE_ENCHANTMENTS } from '../domain/enchantComposition'
import { inventoryGridItems, type InventoryGridItem } from '../inventory/gridPresentation'
import styles from './purposeEvaluation.module.css'

const enchantTargets = Object.keys(NATIVE_SELECTABLE_ENCHANTMENTS) as EnchantTarget[]
const categoryLabels = { melee: '近接', ranged: '遠距離', armor: '防具', artifact: 'Artifact' }
const holdReason: Record<EnchantHoldReason, string> = {
  identity: '装備の種類または個体IDを確認できません',
  seats: '記録された枠・Tier・重複が構成条件外です',
  gold: '金色枠のEnchantまたはTierが未確認です',
  positions: '通常枠3枠それぞれに、装備に対応する異なる3候補を登録してください',
  confirmation: '通常枠の確認待ち',
  projection: '対象Enchantの固有枠または集約Levelを確認できません',
}
const itemLabel = ({ catalog, powerLevel, instanceId }: InventoryGridItem) =>
  `${catalog.name.ja ?? catalog.name.en} · Power ${powerLevel} · ${instanceId}`
const enchantLabel = (id: string) => resolveEnchantment(id)?.name.ja ?? id
const displayTier = (level: number) => ['未選択', 'I', 'II', 'III'][level] ?? String(level)
const number = new Intl.NumberFormat('ja-JP')

function changeLabel(plan: EnchantPlan) {
  return plan.changes.length
    ? plan.changes.map(({ slot, from, to }) => `通常枠${slot} ${displayTier(from)} → ${displayTier(to)}`).join('、')
    : '現在の選択を維持'
}

export function InventoryEnchantComposition({ inventory }: { inventory: Inventory }) {
  const items = useMemo(() => inventoryGridItems(inventory), [inventory])
  const [target, setTarget] = useState<EnchantTarget>('prospector')
  const [balance, setBalance] = useState('')
  const [minimumLevel, setMinimumLevel] = useState('1')
  const [confirmation, setConfirmation] = useState<{ inventory: Inventory; target: EnchantTarget }>()
  const confirmed = confirmation?.inventory === inventory && confirmation.target === target
  const [confirmedItems, setConfirmedItems] = useState<ReadonlyMap<string, string>>(new Map())
  const [searched, setSearched] = useState<Inventory>()
  const candidates = items.filter((item) => enchantTargetApplies(item, target))
  const report = useMemo(() => searched === inventory ? searchEnchantComposition(items, {
    target, balance: balance === '' ? undefined : Number(balance), minimumLevel: minimumLevel === '' ? undefined : Number(minimumLevel),
    confirmed, confirmedItems,
  }) : undefined, [balance, confirmed, confirmedItems, inventory, items, minimumLevel, searched, target])

  return <details className="inventory-readiness">
    <summary>Enchant強化を含む構成探索</summary>
    <p>所持個体ごとに、指定Enchantが必要なLevelに達する通常枠の選び方と追加ポイントを探します。現在の選択も比較し、近接・遠距離・防具から各1個を使う構成例を示します。入力と強化案はこの画面だけで使います。</p>
    <form onSubmit={(event) => { event.preventDefault(); setSearched(inventory) }}>
      <div className={styles.fields}>
        <label>対象Enchant<select value={target} onChange={(event) => {
          const next = enchantTargets.find((id) => id === event.target.value)
          if (next && next !== target) {
            setTarget(next)
            setConfirmation(undefined)
            setSearched(undefined)
          }
        }}>
          {enchantTargets.map((id) => <option key={id} value={id}>{enchantLabel(id)}</option>)}
        </select></label>
        <label>必要なLevel<input type="number" min={1} max={12} step={1} value={minimumLevel} onChange={(event) => {
          setMinimumLevel(event.target.value); setSearched(undefined)
        }} /></label>
        <label>残りEnchantポイント<input type="number" min={0} max={1000} step={1} value={balance} onChange={(event) => {
          setBalance(event.target.value); setSearched(undefined)
        }} /></label>
      </div>
      <fieldset className={styles.assumptions}>
        <legend>ゲーム側の条件</legend>
        <p>Windows x64版 {ENCHANT_COMPOSITION_SCOPE.gameVersion}（{ENCHANT_COMPOSITION_SCOPE.build}）。所有側で通常のポイント判定が有効で、対象Enchantの適用を妨げる特殊フラグのない装備状態が前提です。残りポイントは現在の装備を変更する前の値を入力してください。</p>
        <label><input type="checkbox" checked={confirmed} onChange={(event) => {
          setConfirmation(event.target.checked ? { inventory, target } : undefined)
          setSearched(undefined)
        }} />Windows x64版 {ENCHANT_COMPOSITION_SCOPE.gameVersion}（{ENCHANT_COMPOSITION_SCOPE.build}）の通常のポイント判定と対象Enchantの装備状態を確認した</label>
      </fieldset>
      {candidates.length ? <ul className={styles.candidates}>{candidates.map((item, i) => {
        const signature = enchantItemConfirmation(item, target)
        const complete = hasCompleteEnchantPositions(item)
        const permanent = targetPermanentLevels(item, target)
        return <li key={item.instanceId + ':' + i} data-enchant-candidate={item.instanceId}>
          <h3>{itemLabel(item)}</h3>
          {complete ? <>
            <ul>{item.enchantmentSlots.map(({ candidates, selected }, slot) => <li key={slot}>
              通常枠{slot + 1} · {candidates.map(enchantLabel).join('、')} · {selected
                ? `${enchantLabel(selected.enchantmentId)} ${displayTier(selected.tier)}を選択済み` : '未選択'}
            </li>)}</ul>
            <p>金色枠 · {item.gildedEnchantment
              ? `${enchantLabel(item.gildedEnchantment.enchantmentId)} ${displayTier(item.gildedEnchantment.tier)}` : item.gilded ? '未確認' : 'なし'}</p>
            <p>対象の固有枠 · {permanent === undefined ? '未確認' : permanent.length ? permanent.map(displayTier).join('、') : 'なし'}</p>
            {permanent !== undefined && (!item.gilded || item.gildedEnchantment) && <label><input type="checkbox" checked={confirmedItems.get(item.instanceId) === signature}
              onChange={(event) => {
                const checked = event.target.checked
                setConfirmedItems((previous) => {
                  const next = new Map(previous)
                  if (checked) next.set(item.instanceId, signature)
                  else next.delete(item.instanceId)
                  return next
                })
                setSearched(undefined)
              }} />通常3枠・各3候補と現在のTier、金色状態、対象の固有枠を確認した</label>}
          </> : <p>{holdReason.positions}</p>}
        </li>
      })}</ul> : <p>対象Enchantを比較できる装備カテゴリに所持品がありません。</p>}
      <button type="submit">構成を探す</button>
    </form>
    <p>Levelは同じ装備の対象Enchantだけを集約したオブジェクト値です。ダメージ、ドロップ、発動効果、Artifactを含む構成はこの探索の対象外です。</p>
    {searched && searched !== inventory && <p role="status">所持装備が更新されました。ゲーム側の条件と通常枠を確認して再探索してください。</p>}
    {report?.status === 'unknown' && <p role="status">{report.reason === 'grant' ? 'この探索の採用記録を確認できません。'
      : '必要なLevelと残りポイントを入力し、ゲーム側の条件を確認してください。'}</p>}
    {report?.status === 'unsupported' && <p role="status">Levelは1〜12、残りポイントは0〜1000の整数を指定してください。</p>}
    {report?.status === 'evaluated' && <section aria-label="Enchant強化の構成結果">
      <dl className="readiness-counts" aria-label="探索件数">
        <div><dt>評価した所持個体</dt><dd>{report.rows.length} / {report.targetItems}</dd></div>
        <div><dt>評価保留の個体</dt><dd>{report.held.length}</dd></div>
        <div><dt>予算内の選択案</dt><dd>{number.format(report.affordablePlans)}</dd></div>
        <div><dt>到達する選択案</dt><dd>{number.format(report.satisfyingPlans)}</dd></div>
        <div><dt>記録上の合法な装備組み合わせ</dt><dd>{number.format(report.legalCount)}</dd></div>
        <div><dt>到達する完全構成</dt><dd>{number.format(report.satisfyingLoadouts)}</dd></div>
      </dl>
      <p>選択案は現在の選択を含みます。到達する完全構成は、条件を満たす強化案と所持個体の組み合わせです。現在の装備だけで到達する同じ構成は一度数えます。</p>
      {report.unavailable.length > 0 && <p role="status">同伴装備が不足 · {report.unavailable.map((category) => categoryLabels[category]).join('、')}</p>}
      {report.held.length > 0 && <p role="status">保留の個体はLevelと追加ポイントの比較に含めていません。</p>}
      <ul className={styles.candidates}>{report.rows.map(({ item, baseline, best, plans, meetsGoal, companions, companionCombinations }) =>
        <li key={item.instanceId} data-enchant-plan={item.instanceId}>
          <h3>{itemLabel(item)}</h3>
          <p>{meetsGoal ? (companionCombinations > 0n ? '指定Levelに到達する構成あり' : '指定Levelに到達 · 同伴装備が不足')
            : '予算内の選択案では指定Levelに未到達'}</p>
          <dl>
            <div><dt>現在のLevel</dt><dd>{baseline}</dd></div>
            <div><dt>到達Level</dt><dd>{best.level}</dd></div>
            <div><dt>追加ポイント</dt><dd>{best.points}</dd></div>
          </dl>
          <p>{changeLabel(best)}</p>
          {meetsGoal && companionCombinations > 0n && <>
            <p><strong>この条件で候補に残す理由</strong> · {best.points}ポイントでLevel {best.level}。同伴装備の組み合わせは{number.format(companionCombinations)}通り。</p>
            <h4>同伴装備の例</h4>
            <ul>{companions.map((companion) => <li key={companion.instanceId}>{categoryLabels[companion.category]} · {itemLabel(companion)}</li>)}</ul>
          </>}
          <details><summary>予算内の選択案（{plans.length}）</summary>
            <ul>{plans.map((plan, index) => <li key={index}>{changeLabel(plan)} · Level {plan.level} · 追加{plan.points}ポイント</li>)}</ul>
          </details>
        </li>)}</ul>
      {report.held.length > 0 && <ul className={styles.candidates}>{report.held.map(({ item, reason }, index) =>
        <li key={item.instanceId + ':' + index} data-enchant-held={item.instanceId}>
          <h3>{itemLabel(item)}</h3><p>{holdReason[reason]}</p>
        </li>)}</ul>}
    </section>}
  </details>
}
