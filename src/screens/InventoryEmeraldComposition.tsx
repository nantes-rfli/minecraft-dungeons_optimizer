import { useMemo, useState } from 'react'
import {
  emeraldCandidates, searchEmeraldComposition, type EmeraldCandidate, type EmeraldLoadout,
  MAX_EMERALD_LOADOUTS, MAX_EMERALD_EXAMPLES,
} from '../core/purpose/emeraldComposition'
import { EMERALD_COMPOSITION_SCOPE, EMERALD_HISTORY_SCENARIOS, type EmeraldHistoryScenario } from '../domain/emeraldComposition'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import { resolveEnchantment } from '../data/enchantmentCatalog'
import styles from './purposeEvaluation.module.css'

const labels: Record<EmeraldHistoryScenario, string> = {
  'history-absent': '毎回履歴なし', 'history-max': '毎回履歴が最大側',
  clear: '毎回先行カテゴリが全て外れた', taken: '毎回先行カテゴリで当選',
  bounded: '履歴が不明（判定前履歴の包含区間）',
}
const reasons = {
  identity: '装備の種類または個体IDを確認できない',
  seats: '現在の枠・Tier・重複の装備条件を確認できない',
  unrecorded: '研究用記録の対象効果に対応する選択済み枠がない',
  gold: '金色枠のEnchantまたはTierが未確認',
  source: '固有効果の資料が不一致またはTierが不明',
  aggregation: '対象3効果の集約Levelまたは適用範囲を確認できない',
  confirmation: '対象効果と有効状態の確認待ち',
}
const categoryName = { melee: '近接', ranged: '遠距離', armor: '防具', artifact: 'Artifact' }
const factSource = { normal: '通常枠', 'built-in': '固有', gilded: '金色' }
const label = (item: InventoryGridItem) => `${item.catalog.name.ja ?? item.catalog.name.en} · Power ${item.powerLevel} · ${item.instanceId}`
const number = new Intl.NumberFormat('ja-JP')
const decimal = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 3, maximumFractionDigits: 3 })
const read = (value: string) => value.trim() === '' ? undefined : Number(value)
const value = (numerator: bigint, denominator: bigint) => decimal.format(Number(numerator) / Number(denominator))
const range = (lo: bigint, hi: bigint, denominator: bigint) =>
  lo === hi ? value(lo, denominator) : value(lo, denominator) + ' ～ ' + value(hi, denominator)

function ResultRow({ row }: { row: EmeraldLoadout }) {
  const { exact } = row
  return <li data-emerald-build={JSON.stringify(row.items.map(({ item }) => item.instanceId))}>
    <h3>{row.possibleBest ? '比較した範囲の推薦候補' : '比較した構成'}</h3>
    <ul>{row.items.map(({ item, projection }) => <li key={item.instanceId}>
      <strong>{categoryName[item.category]} · {label(item)}</strong>
      {projection && <small> · Prospector {projection.prospector} / Looting {projection.looting} / Lucky Explorer {projection.lucky}</small>}
    </li>)}</ul>
    <dl className="readiness-counts">
      <div><dt>条件付き期待生成量</dt><dd>{range(exact.lowerNumerator, exact.upperNumerator, exact.denominator)}</dd></div>
      <div><dt>適格ドロップ由来</dt><dd>{range(exact.dropLowerNumerator, exact.dropUpperNumerator, exact.denominator)}</dd></div>
      <div><dt>探索通知由来</dt><dd>{value(exact.explorationNumerator, exact.denominator)}</dd></div>
    </dl>
  </li>
}

export function InventoryEmeraldComposition({ items }: { readonly items: readonly InventoryGridItem[] }) {
  const candidates = useMemo(() => emeraldCandidates(items), [items])
  const [drops, setDrops] = useState('')
  const [notifications, setNotifications] = useState('')
  const [history, setHistory] = useState<EmeraldHistoryScenario | ''>('')
  const [profileA, setProfileA] = useState('')
  const [profileB, setProfileB] = useState('')
  const [scenarioConfirmed, setScenarioConfirmed] = useState(false)
  const [attested, setAttested] = useState<{ readonly inventory: readonly InventoryGridItem[]; readonly values: ReadonlyMap<string, string> }>()
  const [searched, setSearched] = useState<readonly InventoryGridItem[]>()
  const confirmations = attested?.inventory === items ? attested.values : undefined
  const report = useMemo(() => searched === items ? searchEmeraldComposition(candidates, {
    eligibleDrops: read(drops), notifications: read(notifications), history: history || undefined,
    profile: [read(profileA), read(profileB)],
  }, scenarioConfirmed, confirmations ?? new Map()) : undefined,
  [searched, items, candidates, drops, notifications, history, profileA, profileB, scenarioConfirmed, confirmations])

  const change = (setter: (input: string) => void, input: string) => {
    setter(input)
    setSearched(undefined)
  }
  const setConfirmation = (candidate: EmeraldCandidate, checked: boolean) => {
    setAttested((previous) => {
      const values = new Map(previous?.inventory === items ? previous.values : undefined)
      if (checked) values.set(candidate.item.instanceId, candidate.signature)
      else values.delete(candidate.item.instanceId)
      return { inventory: items, values }
    })
    setSearched(undefined)
  }

  return <section className="panel method-card" aria-labelledby="emerald-composition-title">
    <h2 id="emerald-composition-title">エメラルド獲得の構成比較</h2>
    <p>通常の近接・遠距離・防具を各1個装備したとき、同じ条件で指定したイベントの期待生成単位数を比較します。現在の選択済みEnchant、固有・金色の関連効果を使い、確認できる範囲の合法な全装備組み合わせから探します。</p>
    <form onSubmit={(event) => { event.preventDefault(); setSearched(items) }}>
      <div className={styles.fields}>
        <label>適格ドロップ判定数<input type="number" min={0} max={1_000_000} step={1} value={drops}
          onChange={(event) => change(setDrops, event.target.value)} /></label>
        <label>正の探索通知数<input type="number" min={0} max={1_000_000} step={1} value={notifications}
          onChange={(event) => change(setNotifications, event.target.value)} /></label>
        <label>先行ドロップ条件<select value={history} onChange={(event) => {
          setHistory(EMERALD_HISTORY_SCENARIOS.find((option) => option === event.target.value) ?? '')
          setSearched(undefined)
        }}>
          <option value="">指定なし</option>
          {EMERALD_HISTORY_SCENARIOS.map((id) => <option key={id} value={id}>{labels[id]}</option>)}
        </select></label>
        <label>数量プロファイル A<input type="number" min={1} max={3} step={1} value={profileA}
          onChange={(event) => change(setProfileA, event.target.value)} /></label>
        <label>数量プロファイル B<input type="number" min={1} max={7} step={1} value={profileB}
          onChange={(event) => change(setProfileB, event.target.value)} /></label>
      </div>
      <fieldset className={styles.assumptions}>
        <legend>比較の条件</legend>
        <p>Windows x64 {EMERALD_COMPOSITION_SCOPE.gameVersion}（{EMERALD_COMPOSITION_SCOPE.build}）。同じ所有者、権限側の通常の4行（role 3）、ドロップ無効化・エメラルド除外なし、効果の特殊経路・再入なし、装備の他の関連寄与なしを想定します。先行履歴は指定条件、各整数抽選は独立一様、選択後の判定と全生成依頼は成功するものとします。数量プロファイルは内部状態の2整数で、難易度との対応は未確認です。探索通知は歩数・経過時間からの換算を行いません。</p>
        <label><input type="checkbox" checked={scenarioConfirmed} onChange={(event) => {
          setScenarioConfirmed(event.target.checked); setSearched(undefined)
        }} />指定した独立一様抽選と生成成功の条件で比較する</label>
      </fieldset>
      {attested && attested.inventory !== items && <p role="status">所持装備が更新されました。対象効果を再確認してください。</p>}
      <h3>所持装備の対象効果を確認</h3>
      <ul className={styles.candidates}>{candidates.map((candidate, index) => {
        const witness = report?.status === 'evaluated' ? report.retained.get(candidate.item.instanceId) : undefined
        return <li key={candidate.item.instanceId + ':' + index} data-emerald-candidate={candidate.item.instanceId}>
        <h4>{categoryName[candidate.item.category]} · {label(candidate.item)}</h4>
        {candidate.facts.length > 0 ? <ul>{candidate.facts.map(({ enchantmentId, tier, source }, i) => <li key={i}>
          {factSource[source]} · {resolveEnchantment(enchantmentId)?.name.ja ?? enchantmentId} Level {tier}
        </li>)}</ul> : !candidate.reason && <p>記録上の対象3効果なし</p>}
        {!candidate.item.gilded && <small>金色枠なし（要確認）</small>}
        {candidate.reason ? <p>{reasons[candidate.reason]}</p> : <label>
          <input type="checkbox" checked={confirmations?.get(candidate.item.instanceId) === candidate.signature}
            onChange={(event) => setConfirmation(candidate, event.target.checked)} />対象3効果の枠と有効状態を確認した
        </label>}
        {witness && <details><summary>条件付きの保持理由</summary>
          <p>比較した範囲で推薦候補の構成に含まれます。期待生成量 {range(witness.exact.lowerNumerator, witness.exact.upperNumerator, witness.exact.denominator)}</p>
          <ul>{witness.items.filter(({ item }) => item.instanceId !== candidate.item.instanceId).map(({ item }) =>
            <li key={item.instanceId}>{categoryName[item.category]} · {label(item)}</li>)}</ul>
        </details>}
        </li>
      })}</ul>
      <button type="submit">生成量で構成を比較</button>
    </form>
    <p>確認できた個体と現行の枠制約で比較します。実回収量、ウォレット残高、獲得速度、実戦性能、処分判断は別の評価です。保存データに変更を加えません。</p>
    {report?.status === 'unknown' && <p role="status">{report.reason === 'grant-unavailable' ? 'この比較の採用記録を確認できません。' : '条件を入力して確認してください。期待生成量は保留です。'}</p>}
    {report?.status === 'unsupported' && <p role="status">入力が条件付きモデルの範囲外です。期待生成量は保留です。</p>}
    {report?.status === 'evaluated' && <>
      <h3>比較結果</h3>
      <dl className="readiness-counts" aria-label="構成比較件数">
        <div><dt>合法な装備組み合わせ</dt><dd>{number.format(report.legalCount)}</dd></div>
        <div><dt>比較した構成</dt><dd>{number.format(report.evaluatedCount)}</dd></div>
        <div><dt>保留した所持個体</dt><dd>{number.format(report.heldItems.length)}</dd></div>
        <div><dt>条件不足の構成</dt><dd>{number.format(report.heldCount)}</dd></div>
        <div><dt>複合効果の範囲外</dt><dd>{number.format(report.outOfScopeCount)}</dd></div>
        <div><dt>未探索の構成</dt><dd>{number.format(report.uncheckedCount)}</dd></div>
        <div><dt>比較内の推薦候補</dt><dd>{number.format(report.possibleBestCount)}</dd></div>
      </dl>
      {report.uncheckedCount > 0n && <p role="status">探索上限 {number.format(MAX_EMERALD_LOADOUTS)} 通りに達しました。全体の最良は保留です。</p>}
      {(report.heldItems.length > 0 || report.outOfScopeCount > 0n) && <p>条件または適用範囲を確認できない所持品・構成が残ります。比較済み構成についての推薦です。</p>}
      <p>同じ装備内のProspector・LootingはLevelを集約し、別装備は別抽選で扱います。履歴不明の区間は各判定直前の履歴の上下限です。先行当選の有無を観測済みとする条件とは別です。区間が重なる構成も残します。期待量は下限の大きい順で最大 {MAX_EMERALD_EXAMPLES} 例を表示します。</p>
      {!report.results.length && <p role="status">比較できる完全構成がありません。各装備枠と対象効果を確認してください。</p>}
      <ul className={styles.candidates}>{report.results.map((row) =>
        <ResultRow key={JSON.stringify(row.items.map(({ item }) => item.instanceId))} row={row} />)}</ul>
      {report.heldItems.length > 0 && <details open><summary>保留・除外の個体</summary>
        <ul>{report.heldItems.map((entry, index) => <li key={entry.item.instanceId + ':' + index} data-emerald-held={entry.item.instanceId}>
          {label(entry.item)} · {entry.reason ? reasons[entry.reason] : reasons.confirmation}
        </li>)}</ul></details>}
    </>}
  </section>
}
