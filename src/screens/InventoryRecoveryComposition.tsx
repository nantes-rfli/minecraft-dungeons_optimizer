import { useMemo, useRef, useState } from 'react'
import { MAX_RECOVERY_BUILDS, MAX_RECOVERY_INPUT_EVENTS, recoveryCandidates, searchRecoveryComposition,
  type RecoveryBuild, type RecoveryCandidate, type RecoveryDisplayStep } from '../core/purpose/recoveryComposition'
import { MAX_RECOVERY_HEALTH, MAX_RECOVERY_MULTIPLIER, RECOVERY_SCOPE, recoveryFromBits } from '../domain/recoveryComposition'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import styles from './purposeEvaluation.module.css'

const reasons = {
  identity: '装備の種類または個体IDを確認できない', seats: '選択枠・Tier・装備条件を確認できない',
  gold: '金色枠のEnchantまたはTierが未確認', unrecorded: '研究欄の効果に対応する確認済みの枠がない',
  source: '固有効果の資料が不一致またはTierが不明', aggregation: '有効Level・単独のAnimaを確認できない',
  confirmation: '対象回復効果と有効状態の確認待ち',
}
const effect = { leeching: 'Leeching', 'anima-melee': '近接Anima Conduit', 'anima-ranged': '遠距離Anima Conduit' }
const sources = { normal: '通常枠', 'built-in': '固有', gilded: '金色' }
const count = new Intl.NumberFormat('ja-JP')
const number = (value: number) => Number(value.toPrecision(9)).toString()
const label = (item: InventoryGridItem) => `${item.catalog.name.ja ?? item.catalog.name.en} · Power ${item.powerLevel} · ${item.instanceId}`
const read = (value: string) => value.trim() === '' ? undefined : Number(value)
type Draft = { readonly key: number; readonly id: string; readonly kind: string; readonly multiplier: string; readonly victimCurrent: string;
  readonly victimMax: string; readonly current: string }
const emptyEvent = (key: number): Draft => ({ key, id: `event-${key}`, kind: '', multiplier: '', victimCurrent: '', victimMax: '', current: '' })
function eventInput(event: Draft) {
  const id = event.id === '' ? undefined : event.id
  if (event.kind === 'health-observation') return { id, kind: event.kind, current: read(event.current) }
  return { id, kind: event.kind || undefined, tier: 1, role: 3, multiplier: read(event.multiplier),
    ...(event.kind === 'leeching' ? { victimCurrent: read(event.victimCurrent), victimMax: read(event.victimMax) } : {}) }
}
function Step({ step }: { readonly step: RecoveryDisplayStep }) {
  const state = step.resultKind === 'absent' ? '対象効果なし' : step.resultKind === 'observation' ? '観測更新' : step.requested ? '有' : 'なし'
  return <li data-recovery-step={step.id}>
    <h4>{step.id}</h4><dl className="readiness-counts">
      <div><dt>回復要求</dt><dd>{state}</dd></div>
      {step.requested && <>
        <div><dt>名目回復</dt><dd>{number(recoveryFromBits(step.rawBits))}</dd></div>
        <div><dt>SetByCaller</dt><dd>{number(recoveryFromBits(step.setByCallerBits))}</dd></div>
        <div><dt>倍率適用後</dt><dd>{number(recoveryFromBits(step.customBits))}</dd></div>
      </>}
      <div><dt>イベント後Health</dt><dd>{number(recoveryFromBits(step.afterBits))}</dd></div>
    </dl>
  </li>
}
function Build({ row }: { readonly row: RecoveryBuild }) {
  return <li data-recovery-build={JSON.stringify(row.items.map(({ item }) => item.instanceId))}>
    <h3>{row.recommended ? '比較した範囲の推薦候補' : '比較した構成'}</h3>
    <ul>{row.items.map(({ item }) => <li key={item.instanceId}>{label(item)}</li>)}</ul>
    <dl className="readiness-counts"><div><dt>条件付き最終Health</dt><dd>{number(row.after)}</dd></div></dl>
    <details><summary>イベント別の内訳</summary><ol>{row.events.map((step) => <Step key={step.id} step={step} />)}</ol></details>
  </li>
}
export function InventoryRecoveryComposition({ items }: { readonly items: readonly InventoryGridItem[] }) {
  const candidates = useMemo(() => recoveryCandidates(items), [items])
  const [ownerCurrent, setOwnerCurrent] = useState('')
  const [ownerMax, setOwnerMax] = useState('')
  const [threshold, setThreshold] = useState('')
  const [events, setEvents] = useState<Draft[]>([emptyEvent(1)])
  const nextKey = useRef(2)
  const [confirmed, setConfirmed] = useState(false)
  const [attested, setAttested] = useState<{ readonly items: readonly InventoryGridItem[]; readonly values: ReadonlyMap<string, string> }>()
  const current = attested?.items === items ? attested.values : undefined
  const [searched, setSearched] = useState<readonly InventoryGridItem[]>()
  const report = useMemo(() => searched === items ? searchRecoveryComposition(candidates, {
    ownerCurrent: read(ownerCurrent), ownerMax: read(ownerMax), events: events.map(eventInput),
  }, confirmed, current ?? new Map(), read(threshold)) : undefined, [searched, items, candidates, ownerCurrent, ownerMax, events, confirmed, current, threshold])
  function scenarioChanged() {
    setConfirmed(false)
    setSearched(undefined)
  }
  function change(set: (value: string) => void, value: string) {
    set(value)
    scenarioChanged()
  }
  function edit(key: number, field: Exclude<keyof Draft, 'key'>, value: string) {
    setEvents((rows) => rows.map((entry) => entry.key === key ? { ...entry, [field]: value } : entry))
    scenarioChanged()
  }
  function move(index: number, direction: 1 | -1) {
    setEvents((rows) => {
      const next = [...rows]
      const original = next[index]
      const other = next[index + direction]
      if (!original || !other) return rows
      next[index] = other
      next[index + direction] = original
      return next
    })
    scenarioChanged()
  }
  function attest(candidate: RecoveryCandidate, selected: boolean) {
    setAttested((previous) => {
      const values = new Map(previous?.items === items ? previous.values : undefined)
      if (selected) values.set(candidate.item.instanceId, candidate.signature)
      else values.delete(candidate.item.instanceId)
      return { items, values }
    })
    setSearched(undefined)
  }
  const invalid = report?.status === 'unknown' || report?.status === 'unsupported' ? report : undefined
  return <section className="panel method-card" aria-labelledby="recovery-composition-title">
    <h2 id="recovery-composition-title">回復イベントの構成比較</h2>
    <p>同じ回復イベント列で、所持近接と所持遠距離を1個ずつ組み合わせます。Leechingは対象の最大Health、Anima Conduitは所有者の最大Healthを基準にします。</p>
    <form noValidate onSubmit={(event) => { event.preventDefault(); setSearched(items) }}>
      <div className={styles.fields}>
        <label>所有者の開始Health<input type="number" min={0} max={MAX_RECOVERY_HEALTH} step="any" value={ownerCurrent} onChange={(event) => change(setOwnerCurrent, event.target.value)} /></label>
        <label>所有者の最大Health<input type="number" min={0} max={MAX_RECOVERY_HEALTH} step="any" value={ownerMax} onChange={(event) => change(setOwnerMax, event.target.value)} /></label>
        <label>必要な条件付き最終Health<input type="number" min={0} max={MAX_RECOVERY_HEALTH} step="any" value={threshold} onChange={(event) => { setThreshold(event.target.value); setSearched(undefined) }} /></label>
      </div>
      <h3>回復イベントと観測値の順序</h3>
      <p>確認した個別コールバックに別々のIDを付け、成立した順に並べます。観測更新では比較対象すべてに同じ確認済みの現在Healthを適用します。</p>
      <ol className={styles.candidates}>{events.map((entry, index) => <li key={entry.key}>
        <fieldset className={styles.assumptions} data-recovery-event={entry.key}>
          <legend>イベント {index + 1}</legend>
          <div className={styles.fields}>
            <label>イベントID<input value={entry.id} maxLength={64} onChange={(event) => edit(entry.key, 'id', event.target.value)} /></label>
            <label>イベントの種類<select value={entry.kind} onChange={(event) => edit(entry.key, 'kind', event.target.value)}>
              <option value="">指定なし</option><option value="leeching">Leeching（近接コールバック）</option><option value="anima-melee">近接Anima（吸収コールバック）</option>
              <option value="anima-ranged">遠距離Anima（吸収コールバック）</option><option value="health-observation">確認済みHealthに更新</option>
            </select></label>
            {entry.kind === 'health-observation' ? <label>確認済み現在Health<input type="number" min={0} max={MAX_RECOVERY_HEALTH} step="any" value={entry.current} onChange={(event) => edit(entry.key, 'current', event.target.value)} /></label>
              : entry.kind && <label>受回復倍率<input type="number" min={0} max={MAX_RECOVERY_MULTIPLIER} step="any" value={entry.multiplier} onChange={(event) => edit(entry.key, 'multiplier', event.target.value)} /></label>}
            {entry.kind === 'leeching' && <>
              <label>対象の現在Health<input type="number" min={-MAX_RECOVERY_HEALTH} max={MAX_RECOVERY_HEALTH} step="any" value={entry.victimCurrent} onChange={(event) => edit(entry.key, 'victimCurrent', event.target.value)} /></label>
              <label>対象の最大Health<input type="number" min={0} max={MAX_RECOVERY_HEALTH} step="any" value={entry.victimMax} onChange={(event) => edit(entry.key, 'victimMax', event.target.value)} /></label>
            </>}
          </div>
          <div className={styles.fields}>
            <button type="button" disabled={index === 0} onClick={() => move(index, -1)}>上へ</button>
            <button type="button" disabled={index === events.length - 1} onClick={() => move(index, 1)}>下へ</button>
            <button type="button" disabled={events.length === 1} onClick={() => { setEvents((rows) => rows.filter(({ key }) => key !== entry.key)); scenarioChanged() }}>削除</button>
          </div>
        </fieldset>
      </li>)}</ol>
      <button type="button" disabled={events.length >= MAX_RECOVERY_INPUT_EVENTS} onClick={() => {
        const entry = emptyEvent(nextKey.current++)
        setEvents((rows) => [...rows, entry]); scenarioChanged()
      }}>イベントを追加</button>
      <fieldset className={styles.assumptions}><legend>比較の条件</legend>
        <p>Windows x64 {RECOVERY_SCOPE.gameVersion}の権限側role 3。同じ生存所有者の通常直接経路、各コールバックの有効状態と書込み、受回復倍率を指定します。同一Soulから近接・遠距離の両方が呼ばれるか、その順序と回数は別途確認が必要です。観測更新の間は他のHealth書込みがない条件です。</p>
        <label><input type="checkbox" checked={confirmed} onChange={(event) => { setConfirmed(event.target.checked); setSearched(undefined) }} />指定した回復イベントと条件を確認した</label>
      </fieldset>
      {attested && attested.items !== items && <p role="status">所持装備が更新されました。対象回復効果を再確認してください。</p>}
      <h3>所持装備の回復効果を確認</h3>
      <ul className={styles.candidates}>{candidates.map((candidate, index) => {
        const { item } = candidate
        const witness = report?.status === 'evaluated' ? report.retained.get(item.instanceId) : undefined
        return <li key={`${item.instanceId}:${index}`} data-recovery-candidate={item.instanceId}>
          <h4>{label(item)}</h4>
          {candidate.facts.length > 0 ? <ul>{candidate.facts.map((fact, offset) => <li key={offset}>{sources[fact.source]} · {effect[fact.kind]} Tier {fact.tier}</li>)}</ul>
            : candidate.tiers && <p>指定した回復Enchantの記録なし</p>}
          {candidate.tiers?.leeching !== undefined && <p>Leeching 有効Level {candidate.tiers.leeching}</p>}
          {candidate.reason ? <p>{reasons[candidate.reason]}</p> : <label><input type="checkbox" checked={current?.get(item.instanceId) === candidate.signature}
            onChange={(event) => attest(candidate, event.target.checked)} />対象回復効果と有効状態を確認した</label>}
          {witness && <details><summary>条件付きの保持理由</summary><p>組合せ相手 {witness.items.filter(({ item: other }) => other.instanceId !== item.instanceId).map(({ item: other }) => label(other)).join(' / ')} · 条件付き最終Health {number(witness.after)}</p></details>}
        </li>
      })}</ul>
      <button type="submit">回復順序で構成を比較</button>
    </form>
    {invalid && <p role="status">{invalid.status === 'unknown' ? '回復条件が未確認です。構成比較は保留です。'
      : invalid.reason === 'event-id-or-duplicate' ? 'イベントIDは重複しない半角英数字・ピリオド・ハイフン・下線で指定してください。構成比較は保留です。'
      : '入力が条件付き回復の範囲外です。構成比較は保留です。'}</p>}
    {report?.status === 'evaluated' && <>
      <h3>比較結果</h3><dl className="readiness-counts" aria-label="回復構成比較件数">
        <div><dt>合法な装備組み合わせ</dt><dd>{count.format(report.legalCount)}</dd></div>
        <div><dt>比較した構成</dt><dd>{count.format(report.evaluatedCount)}</dd></div>
        <div><dt>条件不足の構成</dt><dd>{count.format(report.heldCount)}</dd></div>
        <div><dt>範囲外の構成</dt><dd>{count.format(report.outOfScopeCount)}</dd></div>
        <div><dt>未探索の構成</dt><dd>{count.format(report.uncheckedCount)}</dd></div>
        {threshold !== '' && <div><dt>目標を満たす構成</dt><dd>{count.format(report.thresholdCount)}</dd></div>}
        <div><dt>比較内の推薦候補</dt><dd>{count.format(report.recommendedCount)}</dd></div>
      </dl>
      {report.uncheckedCount > 0n && <p role="status">探索上限 {count.format(MAX_RECOVERY_BUILDS)} 通りに達しました。全体の最良は保留です。</p>}
      {report.evaluatedCount === 0n && <p role="status">比較できる近接と遠距離の組み合わせがありません。</p>}
      {report.thresholdCount === 0n && report.evaluatedCount > 0n && <p role="status">比較した範囲で必要なHealthに届く構成がありません。</p>}
      <ul className={styles.candidates}>{report.results.map((row) => <Build key={JSON.stringify(row.items.map(({ item }) => item.instanceId))} row={row} />)}</ul>
      {report.heldItems.length > 0 && <details open><summary>保留・除外の個体</summary><ul>{report.heldItems.map(({ item, reason }, index) => <li key={`${item.instanceId}:${index}`}
        data-recovery-held={item.instanceId}>{label(item)} · {reasons[reason ?? 'confirmation']}</li>)}</ul></details>}
    </>}
    <p>提示するHealthは指定した通知列の計算結果です。実戦の通知数、HP差、回復速度や処分判断には利用しません。</p>
  </section>
}
