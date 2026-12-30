import { useState } from 'react'
import {
  MAX_DAMAGE_COMBINATIONS, searchDamageComposition,
  type DamageBuild, type DamageCandidate, type DamageReading, type DamageScenario, type DamageSearch,
} from '../core/purpose/damageComposition'
import { excludeDamageEquipment } from '../core/purpose/damageEquipmentScope'
import { damageItemLabel, formatDamageExtent } from './damagePresentation'
import styles from './purposeEvaluation.module.css'

const integer = new Intl.NumberFormat('ja-JP')

function Example({ row, side }: { readonly row: DamageBuild; readonly side: 'before' | 'after' }) {
  const ids = JSON.stringify(row.items.map(({ item }) => item.instanceId))
  const marker = side === 'before' ? { 'data-damage-exclusion-before': ids } : { 'data-damage-exclusion-after': ids }
  return <div {...marker}>
    <p>比較した構成例</p>
    <ul>{row.items.map(({ item }) => <li key={item.instanceId}>{damageItemLabel(item)}</li>)}</ul>
    <dl className="readiness-counts">
      <div><dt>条件付きCustom magnitude（絶対値）</dt><dd>{formatDamageExtent(row.raw)}</dd></div>
      {row.hud && <div><dt>条件付きHUD単発値</dt><dd>{formatDamageExtent(row.hud)}</dd></div>}
    </dl>
  </div>
}

function ComparisonSide({ report, side }: { readonly report: DamageSearch; readonly side: 'before' | 'after' }) {
  const title = side === 'before' ? '除外前' : '除外後'
  const example = report.results[0]
  return <li>
    <h4>{title}</h4>
    <dl className="readiness-counts" aria-label={title + 'の構成件数'}>
      <div><dt>合法な構成</dt><dd>{integer.format(report.legalCount)}</dd></div>
      <div><dt>比較した構成</dt><dd>{integer.format(report.evaluatedCount)}</dd></div>
      <div><dt>条件不足</dt><dd>{integer.format(report.heldCount)}</dd></div>
      <div><dt>複合効果の範囲外</dt><dd>{integer.format(report.outOfScopeCount)}</dd></div>
      <div><dt>未探索</dt><dd>{integer.format(report.uncheckedCount)}</dd></div>
    </dl>
    {example && <Example row={example} side={side} />}
    {!example && side === 'after' && <p role="status">除外後に比較できる構成がありません。</p>}
    {report.uncheckedCount > 0n && <p>探索上限 {integer.format(MAX_DAMAGE_COMBINATIONS)} 通り。比較できた範囲の例です。</p>}
  </li>
}

export function InventoryDamageExclusion({ baseline, candidates, attack, scenario, confirmed, confirmations, armorConfirmations, cardReadings }: {
  readonly baseline: DamageSearch
  readonly candidates: readonly DamageCandidate[]
  readonly attack: 'melee' | 'ranged'
  readonly scenario: DamageScenario
  readonly confirmed: boolean
  readonly confirmations: ReadonlyMap<string, string>
  readonly armorConfirmations: ReadonlyMap<string, string>
  readonly cardReadings: ReadonlyMap<string, DamageReading>
}) {
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(() => new Set())
  const [result, setResult] = useState<DamageSearch | 'held'>()
  const choices = candidates.filter(({ item, legal }) => legal && (item.category === attack || item.category === 'armor'))

  return <details>
    <summary>複数の装備を除いた場合を比較</summary>
    <section aria-labelledby="damage-exclusion-title">
      <h3 id="damage-exclusion-title">除外前後の単発比較</h3>
      <p>同じ単発条件で、選んだ装備をまとめて候補から外した場合の構成例を表示します。</p>
      <form onSubmit={(event) => {
        event.preventDefault()
        if (!excluded.size) return
        const remaining = excludeDamageEquipment(candidates, attack, excluded)
        const response = remaining && searchDamageComposition(remaining, scenario, confirmed, confirmations, armorConfirmations, cardReadings)
        setResult(response?.status === 'evaluated' ? response : 'held')
      }}>
        <fieldset className={styles.assumptions}><legend>比較から外す装備</legend>
          {choices.map(({ item }) => <label key={item.instanceId} data-damage-exclusion-candidate={item.instanceId}>
            <input type="checkbox" checked={excluded.has(item.instanceId)} onChange={(event) => {
              const checked = event.target.checked
              setExcluded((previous) => {
                const next = new Set(previous)
                if (checked) next.add(item.instanceId)
                else next.delete(item.instanceId)
                return next
              })
              setResult(undefined)
            }} />{damageItemLabel(item)}
          </label>)}
        </fieldset>
        <button type="submit" disabled={!excluded.size}>除外後の構成を比較</button>
      </form>
      {result === 'held' && <p role="status">選択した装備と比較条件を確認できないため保留です。</p>}
      {result && result !== 'held' && <ul className={styles.candidates}>
        <ComparisonSide report={baseline} side="before" />
        <ComparisonSide report={result} side="after" />
      </ul>}
    </section>
  </details>
}
