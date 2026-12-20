import { useMemo, useState } from 'react'
import { soulCandidates, searchSoulComposition, type SoulCandidate, type SoulLoadout, type SoulArtifactCount,
  MAX_SOUL_LOADOUTS, MAX_SOUL_EXAMPLES } from '../core/purpose/soulComposition'
import { SOUL_COMPOSITION_SCOPE, SOUL_RANDOM_MODES, type SoulRandomMode, type SoulArtifact } from '../domain/soulComposition'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import styles from './purposeEvaluation.module.css'

const categoryName = { melee: '近接', ranged: '遠距離', armor: '防具', artifact: 'Artifact' }
const contributionSource = { base: '装備固有', armor: '防具固有', normal: '通常枠', 'built-in': '固有Enchant', gilded: '金色' }
const modeNames = { successes: '指定成功数', seed: '連続抽選・初期seed', population: '低23bit全初期状態を等重み' }
const reasonNames = {
  identity: '装備の種類または個体IDを確認できない', seats: '枠・Tier・装備条件を確認できない',
  gold: '金色枠のEnchantまたはTierが未確認', unrecorded: 'Soul Enchantに対応する選択済み枠がない',
  base: '装備のSoul Gathering寄与を確認できない', source: '固有効果の資料が不一致またはTierが不明',
  aggregation: '有効なSoul Enchantの単一オブジェクトを確認できない', confirmation: '対象寄与・有効状態の確認待ち',
}
const integer = new Intl.NumberFormat('ja-JP')
const decimal = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 3 })
const oneDecimal = new Intl.NumberFormat('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const percentage = new Intl.NumberFormat('ja-JP', { style: 'percent', maximumFractionDigits: 2 })
const read = (value: string) => value.trim() === '' ? undefined : Number(value)
const label = (item: InventoryGridItem) => `${item.catalog.name.ja ?? item.catalog.name.en} · Power ${item.powerLevel} · ${item.instanceId}`
const targetLabels = { harvester: 'Harvester', 'lightning-rod': 'Lightning Rod' }
const contributionLabels: Partial<Record<string, string>> = {
  'soul-gathering-boost': 'Soul Gathering Boost ×1.5', 'soul-siphon': 'Soul Siphon +1',
  'anima-conduit-melee': '近接Anima Conduit +1', 'anima-conduit-ranged': '遠距離Anima Conduit +1',
  sword: 'Sword 基礎0', bow: 'Bow 基礎0',
}

function SoulResultRow({ row, target, population }: { row: SoulLoadout; target: SoulArtifact; population: boolean }) {
  const { evaluation } = row
  const mean = Number(evaluation.balanceHalfUnitsSum) / (2 * evaluation.stateCount)
  return <li data-soul-build={JSON.stringify(row.items.map(({ item }) => item.instanceId))}>
    <h3>{row.recommended ? '比較した範囲の推薦候補' : '比較した構成'}</h3>
    <ul>{row.items.map(({ item }) => <li key={item.instanceId}><strong>{categoryName[item.category]} · {label(item)}</strong></li>)}</ul>
    <dl className="readiness-counts">
      <div><dt>Soul Gathering</dt><dd>{evaluation.gathering}</dd></div>
      <div><dt>Soul Gathering Multiplier</dt><dd>{oneDecimal.format(evaluation.multiplier)}</dd></div>
      <div><dt>1適用の増分</dt><dd>{oneDecimal.format(evaluation.perApplication)}</dd></div>
      <div><dt>Siphon Tier</dt><dd>{evaluation.siphonTier || '効果なし'}</dd></div>
      <div><dt>条件付き残量</dt><dd>{evaluation.balanceMin === evaluation.balanceMax ? oneDecimal.format(evaluation.balanceMin)
        : `${oneDecimal.format(evaluation.balanceMin)} ～ ${oneDecimal.format(evaluation.balanceMax)}`}</dd></div>
      {population && <div><dt>平均残量</dt><dd>{decimal.format(mean)}</dd></div>}
      <div><dt>目標Artifact判定</dt><dd>{evaluation.readyStates === evaluation.stateCount ? '真' : evaluation.readyStates === 0 ? '偽' : '初期状態によって変動'}</dd></div>
      {population && <div><dt>真となる初期状態数</dt><dd>{integer.format(evaluation.readyStates)} / {integer.format(evaluation.stateCount)}（{percentage.format(evaluation.readyStates / evaluation.stateCount)}）</dd></div>}
    </dl>
    <p>{targetLabels[target]}を対象枠に置いた、指定イベント後の通常使用判定。</p>
  </li>
}

export function InventorySoulComposition({ items }: { readonly items: readonly InventoryGridItem[] }) {
  const candidates = useMemo(() => soulCandidates(items), [items])
  const [kills, setKills] = useState('')
  const [opportunities, setOpportunities] = useState('')
  const [start, setStart] = useState('')
  const [maximum, setMaximum] = useState('')
  const [affector, setAffector] = useState('')
  const [randomMode, setRandomMode] = useState<SoulRandomMode | ''>('')
  const [successes, setSuccesses] = useState('')
  const [seed, setSeed] = useState('')
  const [artifactCount, setArtifactCount] = useState<SoulArtifactCount>(1)
  const [target, setTarget] = useState<SoulArtifact | ''>('')
  const [cooldown, setCooldown] = useState('')
  const [scenarioConfirmed, setScenarioConfirmed] = useState(false)
  const [attested, setAttested] = useState<{ readonly inventory: readonly InventoryGridItem[]; readonly values: ReadonlyMap<string, string>; readonly baseValues: ReadonlyMap<string, string> }>()
  const [searched, setSearched] = useState<readonly InventoryGridItem[]>()
  const confirmations = attested?.inventory === items ? attested.values : undefined
  const baseConfirmations = attested?.inventory === items ? attested.baseValues : undefined
  const report = useMemo(() => searched === items ? searchSoulComposition(candidates, {
    kills: read(kills), opportunities: read(opportunities), start: read(start), maximum: read(maximum), affector: read(affector),
    randomMode: randomMode || undefined, successes: randomMode === 'successes' ? read(successes) : undefined,
    seed: randomMode === 'seed' ? read(seed) : undefined, target: target || undefined,
    cooldown: cooldown === 'inactive' ? false : cooldown === 'active' ? true : undefined,
  }, artifactCount, scenarioConfirmed, confirmations ?? new Map(), baseConfirmations ?? new Map()) : undefined,
  [searched, items, candidates, kills, opportunities, start, maximum, affector, randomMode, successes, seed, target, cooldown, artifactCount, scenarioConfirmed, confirmations, baseConfirmations])
  function change(setter: (input: string) => void, input: string) { setter(input); setSearched(undefined) }
  function confirmCandidate(candidate: SoulCandidate, checked: boolean, base: boolean = false) {
    setAttested((previous) => {
      const values = new Map(previous?.inventory === items ? previous.values : undefined)
      const baseValues = new Map(previous?.inventory === items ? previous.baseValues : undefined)
      const selected = base ? baseValues : values
      if (checked) selected.set(candidate.item.instanceId, candidate.signature)
      else selected.delete(candidate.item.instanceId)
      return { inventory: items, values, baseValues }
    })
    setSearched(undefined)
  }

  return <section className="panel method-card" aria-labelledby="soul-composition-title">
    <h2 id="soul-composition-title">Soul獲得とArtifact使用判定の構成比較</h2>
    <p>近接・遠距離・防具各1個と指定数の異なるArtifactを組み合わせます。指定した適格イベント後のSoul残量と目標Artifactの通常使用判定を比較します。</p>
    <form onSubmit={(event) => { event.preventDefault(); setSearched(items) }}>
      <div className={styles.fields}>
        <label>適格撃破数<input type="number" min={0} max={10000} step={1} value={kills} onChange={(event) => change(setKills, event.target.value)} /></label>
        <label>適格Siphon抽選数<input type="number" min={0} max={10000} step={1} value={opportunities} onChange={(event) => change(setOpportunities, event.target.value)} /></label>
        <label>開始Soul残量<input type="number" min={0} max={300} step={0.5} value={start} onChange={(event) => change(setStart, event.target.value)} /></label>
        <label>最大Soul残量<input type="number" min={0.5} max={300} step={0.5} value={maximum} onChange={(event) => change(setMaximum, event.target.value)} /></label>
        <label>生成個数倍率 A<input type="number" min={1} max={2} step={1} value={affector} onChange={(event) => change(setAffector, event.target.value)} /></label>
        <label>Artifact枠数<select value={artifactCount} onChange={(event) => { setArtifactCount(Number(event.target.value) as SoulArtifactCount); setSearched(undefined) }}>
          <option value={1}>1</option><option value={2}>2</option><option value={3}>3</option>
        </select></label>
        <label>目標Artifact<select value={target} onChange={(event) => { setTarget(event.target.value as SoulArtifact | ''); setSearched(undefined) }}>
          <option value="">指定なし</option><option value="harvester">Harvester</option><option value="lightning-rod">Lightning Rod</option>
        </select></label>
        <label>乱数条件<select value={randomMode} onChange={(event) => { setRandomMode(SOUL_RANDOM_MODES.find((mode) => mode === event.target.value) ?? ''); setSearched(undefined) }}>
          <option value="">指定なし</option>{SOUL_RANDOM_MODES.map((mode) => <option value={mode} key={mode}>{modeNames[mode]}</option>)}
        </select></label>
        {randomMode === 'successes' && <label>Siphon発動成功数<input type="number" min={0} max={10000} step={1} value={successes} onChange={(event) => change(setSuccesses, event.target.value)} /></label>}
        {randomMode === 'seed' && <label>初期seed<input type="number" min={0} max={0xffffffff} step={1} value={seed} onChange={(event) => change(setSeed, event.target.value)} /></label>}
        <label>目標Artifactの自枠Cooldownタグ<select value={cooldown} onChange={(event) => change(setCooldown, event.target.value)}>
          <option value="">指定なし</option><option value="inactive">無効</option><option value="active">有効</option>
        </select></label>
      </div>
      <fieldset className={styles.assumptions}>
        <legend>比較の条件</legend>
        <p>Windows x64 {SOUL_COMPOSITION_SCOPE.gameVersion} の指定経路。同一owner・role 3・通常有資格の各寄与が1件ずつ有効で、他の関連寄与なし。適格撃破とSiphon成功の各生成要求は同じGとMで1回ずつ受理されます。消費、他writer、装備交換なし。対象Artifactは通常分岐で自枠タグが指定状態、他枠タグは対象枠に影響しない条件です。</p>
        <p>Siphonがない構成は追加要求なし。乱数条件seed/全状態では指定回数の同一stream連続抽選、他の乱数消費・再seedなし。全初期状態を等重みで集計した割合は仮説に対する集計であり、実ゲームの発動確率を表しません。</p>
        <label><input type="checkbox" checked={scenarioConfirmed} onChange={(event) => { setScenarioConfirmed(event.target.checked); setSearched(undefined) }} />指定した条件で比較する</label>
      </fieldset>
      {attested && attested.inventory !== items && <p role="status">所持装備が更新されました。対象寄与を再確認してください。</p>}
      <h3>所持装備のSoul寄与を確認</h3>
      <ul className={styles.candidates}>{candidates.map((candidate, index) => {
        const witness = report?.status === 'evaluated' ? report.retained.get(candidate.item.instanceId) : undefined
        return <li key={candidate.item.instanceId + ':' + index} data-soul-candidate={candidate.item.instanceId}>
          <h4>{categoryName[candidate.item.category]} · {label(candidate.item)}</h4>
          {candidate.facts.length ? <ul>{candidate.facts.map(({ contribution, source, tier }, i) => <li key={i}>
            {contributionSource[source]} · {contributionLabels[contribution] ?? `${contribution} +1`}{tier ? ` Tier ${tier}` : ''}
          </li>)}</ul> : !candidate.reason && <p>基礎Gathering寄与0を条件に、記録上の関連Soul Enchantなし</p>}
          {!candidate.item.gilded && candidate.item.category !== 'artifact' && <small>金色枠なし（要確認）</small>}
          {candidate.reason ? <p>{reasonNames[candidate.reason]}</p> : <label>
            <input type="checkbox" checked={confirmations?.get(candidate.item.instanceId) === candidate.signature}
              onChange={(event) => confirmCandidate(candidate, event.target.checked)} />対象Soul寄与と有効状態を確認した
          </label>}
          {!candidate.reason && candidate.baseCondition && <label>
            <input type="checkbox" checked={baseConfirmations?.get(candidate.item.instanceId) === candidate.signature}
              onChange={(event) => confirmCandidate(candidate, event.target.checked, true)} />
            {candidate.baseCondition === 'standard-boost' ? '標準Soul Gathering Boostだけが有効（基礎Gathering寄与0）' : '基礎Gathering寄与0を確認した'}
          </label>}
          {witness && <details><summary>条件付きの保持理由</summary><p>比較した範囲の推薦候補に参加しています。</p>
            <ul>{witness.items.filter(({ item }) => item.instanceId !== candidate.item.instanceId).map(({ item }) => <li key={item.instanceId}>{categoryName[item.category]} · {label(item)}</li>)}</ul>
          </details>}
        </li>
      })}</ul>
      <button type="submit">Soul残量で構成を比較</button>
    </form>
    <p>条件付き残量と指定時点の使用判定を比較します。実際のSoul取得頻度、使用後の消費・回復、次の再使用時刻、実戦性能、処分判断には別の評価が必要です。保存データに変更を加えません。</p>
    {report?.status === 'unknown' && <p role="status">{report.reason === 'grant-unavailable' ? 'この比較の採用記録を確認できません。' : '条件を入力して確認してください。Soul残量は保留です。'}</p>}
    {report?.status === 'unsupported' && <p role="status">入力が条件付きモデルの範囲外です。Soul残量は保留です。</p>}
    {report?.status === 'evaluated' && target && <>
      <h3>比較結果</h3>
      <dl className="readiness-counts" aria-label="Soul構成比較件数">
        <div><dt>合法な装備組み合わせ</dt><dd>{integer.format(report.legalCount)}</dd></div>
        <div><dt>比較した構成</dt><dd>{integer.format(report.evaluatedCount)}</dd></div>
        <div><dt>保留した所持個体</dt><dd>{integer.format(report.heldItems.length)}</dd></div>
        <div><dt>条件不足の構成</dt><dd>{integer.format(report.heldCount)}</dd></div>
        <div><dt>複合効果の範囲外</dt><dd>{integer.format(report.outOfScopeCount)}</dd></div>
        <div><dt>未探索の構成</dt><dd>{integer.format(report.uncheckedCount)}</dd></div>
        <div><dt>比較内の推薦候補</dt><dd>{integer.format(report.recommendedCount)}</dd></div>
      </dl>
      {report.uncheckedCount > 0n && <p role="status">探索上限 {integer.format(MAX_SOUL_LOADOUTS)} 通りに達しました。全体の最良は保留です。</p>}
      {(report.heldItems.length > 0 || report.outOfScopeCount > 0n) && <p>未確認の個体や適用範囲外の構成が残ります。比較済みの構成についての推薦です。</p>}
      <p>推薦は目標Artifactが真となる初期状態数、次に平均残量の大きい順に比較し、同値をすべて残します。最大 {MAX_SOUL_EXAMPLES} 例を表示します。残量の小数は保持し、上限を各適用に反映し、整数化は使用判定にだけ行います。</p>
      {!report.results.length && <p role="status">比較できる完全構成がありません。目標Artifact、各装備枠と寄与を確認してください。</p>}
      <ul className={styles.candidates}>{report.results.map((row) => <SoulResultRow key={JSON.stringify(row.items.map(({ item }) => item.instanceId))} row={row} target={target} population={randomMode === 'population'} />)}</ul>
      {report.heldItems.length > 0 && <details open><summary>保留・除外の個体</summary><ul>{report.heldItems.map((entry, index) =>
        <li key={entry.item.instanceId + ':' + index} data-soul-held={entry.item.instanceId}>{label(entry.item)} · {entry.reason ? reasonNames[entry.reason] : reasonNames.confirmation}</li>)}</ul></details>}
    </>}
  </section>
}
