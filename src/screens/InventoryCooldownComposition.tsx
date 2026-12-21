import { useMemo, useState } from 'react'
import {
  COOLDOWN_ARTIFACT_IDS, COOLDOWN_ORDERS, cooldownCandidates, cooldownCardNative, cooldownLevelNative, searchCooldownComposition,
  MAX_COOLDOWN_EXAMPLES, MAX_COOLDOWN_LOADOUTS, type CooldownCandidate, type CooldownLoadout, type CooldownOrder,
} from '../core/purpose/cooldownComposition'
import { COOLDOWN_COMPOSITION_SCOPE, cooldownFromBits, type CooldownArtifactId } from '../domain/cooldownComposition'
import { getEquipmentCatalogEntry } from '../data/equipmentCatalog'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import styles from './purposeEvaluation.module.css'

const orders = { 'guard-first': '標準固有効果が先', 'enchant-first': 'Cool Downが先', bounded: '順序不明（両順）' }
const sourceLabels = { normal: '通常枠', 'built-in': '固有Enchant', gilded: '金色' }
const reasonLabels = {
  identity: '装備の種類または個体IDを確認できない', seats: '枠・Tier・装備条件を確認できない',
  gold: '金色枠のEnchantまたはTierが未確認', unrecorded: 'Cool Downに対応する選択済み枠がない',
  source: '固有効果が標準契約外、資料不一致またはTier不明', aggregation: '集約Levelを確認できない',
  base: 'Native基準秒数の確認範囲外', confirmation: '対象効果と有効状態の確認待ち',
}
const requirementLabels = { met: '確実に満たす', unmet: '満たさない', uncertain: '順序により変動', unspecified: '指定なし' }
const count = new Intl.NumberFormat('ja-JP')
const number = (value: number) => Number(value.toPrecision(9)).toString()
const extent = (range: readonly [number, number]) => range[0] === range[1] ? number(range[0]) : `${number(range[0])} ～ ${number(range[1])}`
const read = (value: string) => value.trim() === '' ? undefined : Number(value)
const label = (item: InventoryGridItem) => `${item.catalog.name.ja ?? item.catalog.name.en} · Power ${item.powerLevel} · ${item.instanceId}`
const artifactName = (id: CooldownArtifactId) => {
  const equipment = getEquipmentCatalogEntry('artifact', id)
  return equipment?.name.ja ?? equipment?.name.en ?? id
}
const isTargetingExit = (id: string) => id === 'lightning-rod' || id === 'enchanters-tome'

function CooldownResultRow({ row }: { row: CooldownLoadout }) {
  return <li data-cooldown-build={JSON.stringify(row.items.map(({ item }) => item.instanceId))}>
    <h3>{row.recommended ? '比較した範囲の推薦候補' : '比較した構成'}</h3>
    <ul>{row.items.map(({ item }) => <li key={item.instanceId}><strong>{item.category === 'armor' ? '防具' : 'Artifact'} · {label(item)}</strong></li>)}</ul>
    <dl className="readiness-counts">
      <div><dt>Native基準時間</dt><dd>{number(row.baseSeconds)} 秒</dd></div>
      <div><dt>合計Cool Down Level</dt><dd>{row.level}</dd></div>
      <div><dt>条件付き短縮倍率</dt><dd>{extent(row.multiplier)}</dd></div>
      <div><dt>通常getterの条件付き秒数</dt><dd>{extent(row.seconds)} 秒</dd></div>
      <div><dt>上限条件</dt><dd>{requirementLabels[row.requirement]}</dd></div>
    </dl>
    {isTargetingExit(row.items[1].item.catalogId) && <p>ターゲティング終了側の通常getterへ到達した時の条件付き値。</p>}
  </li>
}

export function InventoryCooldownComposition({ items }: { readonly items: readonly InventoryGridItem[] }) {
  const candidates = useMemo(() => cooldownCandidates(items), [items])
  const [target, setTarget] = useState<CooldownArtifactId | ''>('')
  const [order, setOrder] = useState<CooldownOrder | ''>('')
  const [override, setOverride] = useState('')
  const [maximum, setMaximum] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [attested, setAttested] = useState<{ readonly inventory: readonly InventoryGridItem[];
    readonly values: ReadonlyMap<string, string>; readonly armorValues: ReadonlyMap<string, string> }>()
  const [searched, setSearched] = useState<readonly InventoryGridItem[]>()
  const confirmations = attested?.inventory === items ? attested.values : undefined
  const armorConfirmations = attested?.inventory === items ? attested.armorValues : undefined
  const base = target ? cooldownCardNative({ artifactId: target }) : undefined
  const report = useMemo(() => searched === items ? searchCooldownComposition(candidates,
    { target: target || undefined, order: order || undefined, override: read(override), maximum: read(maximum) }, confirmed,
    confirmations ?? new Map(), armorConfirmations ?? new Map()) : undefined,
  [searched, items, candidates, target, order, override, maximum, confirmed, confirmations, armorConfirmations])

  function change(setter: (value: string) => void, value: string) { setter(value); setSearched(undefined) }
  function confirmCandidate(candidate: CooldownCandidate, checked: boolean, armor: boolean = false) {
    setAttested((previous) => {
      const values = new Map(previous?.inventory === items ? previous.values : undefined)
      const armorValues = new Map(previous?.inventory === items ? previous.armorValues : undefined)
      const selected = armor ? armorValues : values
      if (checked) selected.set(candidate.item.instanceId, candidate.signature)
      else selected.delete(candidate.item.instanceId)
      return { inventory: items, values, armorValues }
    })
    setSearched(undefined)
  }
  const relevant = candidates.filter(({ item }) => item.category === 'armor' || !target || item.catalogId === target)
  return <section className="panel method-card" aria-labelledby="cooldown-composition-title">
    <h2 id="cooldown-composition-title">ArtifactのCooldown構成比較</h2>
    <p>目標Artifactと防具の合法な組合せを、現在有効なCool Downと標準の固有効果を含む条件付き秒数で比較します。</p>
    <form onSubmit={(event) => { event.preventDefault(); setSearched(items) }}>
      <div className={styles.fields}>
        <label>目標Artifact<select value={target} onChange={(event) => {
          setTarget(COOLDOWN_ARTIFACT_IDS.find((id) => id === event.target.value) ?? ''); setConfirmed(false); setSearched(undefined)
        }}><option value="">指定なし</option>{COOLDOWN_ARTIFACT_IDS.map((id) => <option value={id} key={id}>{artifactName(id)}</option>)}</select></label>
        <label>属性記録順<select value={order} onChange={(event) => {
          setOrder(COOLDOWN_ORDERS.find((entry) => entry === event.target.value) ?? ''); setSearched(undefined)
        }}><option value="">指定なし</option>{COOLDOWN_ORDERS.map((entry) => <option value={entry} key={entry}>{orders[entry]}</option>)}</select></label>
        <label>Cooldown override（秒）<input type="number" min={0} max={1000} step="any" value={override} onChange={(event) => change(setOverride, event.target.value)} /></label>
        <label>比較の上限秒数（任意）<input type="number" min={0} max={1000} step="any" value={maximum} onChange={(event) => change(setMaximum, event.target.value)} /></label>
      </div>
      {base?.status === 'known' && <dl className="readiness-counts" aria-label="目標ArtifactのNative基準">
        <div><dt>Native基準時間</dt><dd>{number(cooldownFromBits(base.value.baseSecondsBits))} 秒</dd></div>
        <div><dt>Native説明整数</dt><dd>{base.value.cardSeconds} 秒</dd></div>
      </dl>}
      {target === 'shadow-shifter' && <p>Shadow ShifterはNative基準時間を表示できます。通常getterの構成比較は保留です。既採用の初回候補は用途別の名目時間を参照してください。</p>}
      {target && isTargetingExit(target) && <p>このArtifactはターゲティング終了側から通常getterに到達する条件で比較します。終了側の指定状態（r8b=0、+489=1）、通常・非迂回経路、同じownerとproviderの解決を確認してください。発動直後の値ではありません。</p>}
      <fieldset className={styles.assumptions}>
        <legend>比較の条件</legend>
        <p>Windows x64 {COOLDOWN_COMPOSITION_SCOPE.gameVersion} の確認済み経路。同一owner、対象Artifactの保存値を使わない通常getterに到達、基準1、各効果1 stack・同一Division channel、他のCooldown寄与なし。override 0はoverrideなしの指定です。装備有効化、タイマー開始、解除、実際の再使用、Soul消費は別の境界です。</p>
        <label><input type="checkbox" checked={confirmed} onChange={(event) => { setConfirmed(event.target.checked); setSearched(undefined) }} />指定した条件で比較する</label>
      </fieldset>
      {attested && attested.inventory !== items && <p role="status">所持装備が更新されました。対象効果を再確認してください。</p>}
      <h3>所持装備の対象効果を確認</h3>
      <ul className={styles.candidates}>{relevant.map((candidate, index) => {
        const witness = report?.status === 'evaluated' ? report.retained.get(candidate.item.instanceId) : undefined
        return <li key={candidate.item.instanceId + ':' + index} data-cooldown-candidate={candidate.item.instanceId}>
          <h4>{candidate.item.category === 'armor' ? '防具' : 'Artifact'} · {label(candidate.item)}</h4>
          {!!candidate.facts.length && <ul>{candidate.facts.map(({ tier, source }, factIndex) => {
            const native = cooldownLevelNative({ level: tier })
            return <li key={factIndex}>{sourceLabels[source]} · Cool Down Tier {tier}{native.status === 'known' && native.value.cardPercent !== undefined
              ? ` · Native説明短縮 ${native.value.cardPercent}%` : ''}</li>
          })}</ul>}
          {candidate.armor && <p>記録上の合計level {candidate.armor.level} · {candidate.armor.guard ? '標準−40%候補' : '標準固有短縮の記録なし'}</p>}
          {candidate.baseSeconds !== undefined && <p>Native基準時間 {number(candidate.baseSeconds)} 秒</p>}
          {candidate.reason ? <p>{reasonLabels[candidate.reason]}</p> : <label>
            <input type="checkbox" checked={confirmations?.get(candidate.item.instanceId) === candidate.signature}
              onChange={(event) => confirmCandidate(candidate, event.target.checked)} />対象Cooldown効果と有効状態を確認した
          </label>}
          {!candidate.reason && candidate.armor && <label>
            <input type="checkbox" checked={armorConfirmations?.get(candidate.item.instanceId) === candidate.signature}
              onChange={(event) => confirmCandidate(candidate, event.target.checked, true)} />
            {candidate.armor.guard ? '標準−40%固有効果が1件有効、他のCooldown寄与なし' : '固有・未記録のCooldown寄与なし'}
          </label>}
          {witness && <details><summary>条件付きの保持理由</summary><p>比較した範囲の推薦候補に参加しています。</p>
            <p>{label(witness.items.find(({ item }) => item.instanceId !== candidate.item.instanceId)!.item)} · {extent(witness.seconds)} 秒</p>
          </details>}
        </li>
      })}</ul>
      <button type="submit">Cooldownで構成を比較</button>
    </form>
    <p>Nativeの基準時間・短縮説明整数・通常getterの条件付き値を個別に示します。公表時間とNative基準時間の差の由来は未確認です。異なるArtifactの効果や実際の再使用時刻を同じ指標で推定せず、現在の保存データと処分判断を変更しません。</p>
    {report?.status === 'unknown' && <p role="status">{report.reason === 'grant-unavailable' ? 'この比較の採用記録を確認できません。' : '条件を入力して確認してください。Cooldown比較は保留です。'}</p>}
    {report?.status === 'unsupported' && <p role="status">{report.reason === 'getter-path-unreviewed' ? 'このArtifactの通常getter構成比較は適用範囲外です。' : '入力が条件付きモデルの範囲外です。Cooldown比較は保留です。'}</p>}
    {report?.status === 'evaluated' && <>
      <h3>比較結果</h3>
      <dl className="readiness-counts" aria-label="Cooldown構成比較件数">
        <div><dt>合法な装備組み合わせ</dt><dd>{count.format(report.legalCount)}</dd></div>
        <div><dt>比較した構成</dt><dd>{count.format(report.evaluatedCount)}</dd></div>
        <div><dt>保留した所持個体</dt><dd>{count.format(report.heldItems.length)}</dd></div>
        <div><dt>条件不足の構成</dt><dd>{count.format(report.heldCount)}</dd></div>
        <div><dt>複合効果の範囲外</dt><dd>{count.format(report.outOfScopeCount)}</dd></div>
        <div><dt>未探索の構成</dt><dd>{count.format(report.uncheckedCount)}</dd></div>
        <div><dt>比較内の推薦候補</dt><dd>{count.format(report.recommendedCount)}</dd></div>
      </dl>
      {report.uncheckedCount > 0n && <p role="status">探索上限 {count.format(MAX_COOLDOWN_LOADOUTS)} 通りに達しました。全体の最良は保留です。</p>}
      {(report.heldItems.length > 0 || report.outOfScopeCount > 0n) && <p>未確認の個体や適用範囲外の構成が残ります。比較済みの範囲で推薦します。</p>}
      <p>同一防具内のCool DownはLevelを集約して1記録とします。順序不明の区間は両順の包含で、値が重なる構成を残します。上限の短い順に最大 {MAX_COOLDOWN_EXAMPLES} 例です。</p>
      {!report.results.length && <p role="status">比較できる構成がありません。防具と目標Artifactの条件を確認してください。</p>}
      <ul className={styles.candidates}>{report.results.map((row) => <CooldownResultRow key={JSON.stringify(row.items.map(({ item }) => item.instanceId))} row={row} />)}</ul>
      {report.heldItems.length > 0 && <details open><summary>保留・除外の個体</summary><ul>{report.heldItems.map((entry, index) =>
        <li key={entry.item.instanceId + ':' + index} data-cooldown-held={entry.item.instanceId}>{label(entry.item)} · {entry.reason ? reasonLabels[entry.reason] : reasonLabels.confirmation}</li>)}</ul></details>}
    </>}
  </section>
}
