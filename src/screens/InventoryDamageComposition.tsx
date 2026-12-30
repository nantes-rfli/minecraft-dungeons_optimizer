import { useMemo, useState } from 'react'
import { damageCandidates, damageCandidateReason, searchDamageComposition, guardianRecordValue, type DamageCandidate, type DamageBuild, type DamageReading,
  MAX_DAMAGE_COMBINATIONS } from '../core/purpose/damageComposition'
import { resolveDamageEquipmentScope, type RequiredDamageEquipment } from '../core/purpose/damageEquipmentScope'
import { DAMAGE_TRIAL_ENABLED } from '../core/purpose/damageTrialSupport'
import { SHARPNESS_PLAN_ENABLED } from '../core/purpose/sharpnessPlan'
import { InventoryDamageTrial } from './InventoryDamageTrial'
import { InventoryDamageExclusion } from './InventoryDamageExclusion'
import { damageItemLabel as label, formatDamageNumber as number, formatDamageExtent as extent } from './damagePresentation'
import { InventorySharpnessPlan } from './InventorySharpnessPlan'
import { DAMAGE_COMPOSITION_SCOPE, damageFromBits } from '../domain/damageComposition'
import type { InventoryGridItem } from '../inventory/gridPresentation'
import styles from './purposeEvaluation.module.css'

const reasonNames = { identity: '装備の種類または個体IDを確認できない', seats: '枠・Tier・装備条件を確認できない', gold: '金色枠のEnchantまたはTierが未確認',
  unrecorded: '攻撃Enchantに対応する選択済み枠がない', source: '固有効果の資料が不一致またはTierが不明', aggregation: '対象の集約・有効オブジェクトを確認できない',
  profile: '中立カード/基準命中の確認範囲外', effect: '固定または追加効果の組合せが確認範囲外', confirmation: '対象攻撃効果と有効状態の確認待ち', card: '中立カードの入力・確認待ち', health: 'Committedの対象現在/最大Healthが未確認または範囲外' }
const sourceNames = { normal: '通常枠', 'built-in': '固有', gilded: '金色' }
const labels = { power: 'Power', sharpness: 'Sharpness', unchanting: 'Unchanting', supercharge: 'Supercharge' }
const count = new Intl.NumberFormat('ja-JP')
const read = (value: string) => value.trim() === '' ? undefined : Number(value)
type CardDraft = { readonly signature: string; readonly low: string; readonly high: string; readonly confirmed: boolean }
function Result({ row }: { row: DamageBuild }) {
  return <li data-damage-build={JSON.stringify(row.items.map(({ item }) => item.instanceId))}>
    <h3>{row.recommended ? '比較した範囲の推薦候補' : '比較した構成'}</h3>
    <ul>{row.items.map(({ item }) => <li key={item.instanceId}>{label(item)}</li>)}</ul>
    <dl className="readiness-counts">
      <div><dt>合計攻撃Enchant Level</dt><dd>{row.level}</dd></div><div><dt>中立係数 M</dt><dd>{extent(row.mRange)}</dd></div>
      {row.inverseCount !== undefined && <div><dt>逆像候補数</dt><dd>{count.format(row.inverseCount)}</dd></div>}
      <div><dt>条件付きCustom magnitude（絶対値）</dt><dd>{extent(row.raw)}</dd></div>
      {row.hud && <div><dt>条件付きHUD単発値</dt><dd>{extent(row.hud)}</dd></div>}
    </dl>
  </li>
}
export function InventoryDamageComposition({ items }: { readonly items: readonly InventoryGridItem[] }) {
  const candidates = useMemo(() => damageCandidates(items), [items])
  const [attack,setAttack] = useState<'ranged' | 'melee'>('ranged'), [mode,setMode] = useState(''), [enchanted,setEnchanted] = useState('')
  const [increase,setIncrease] = useState(''), [m,setM] = useState(''), [current,setCurrent] = useState(''), [maximum,setMaximum] = useState('')
  const [order,setOrder] = useState(''), [directCue,setDirectCue] = useState(false), [confirmed,setConfirmed] = useState(false)
  const [attested,setAttested] = useState<{ readonly items: readonly InventoryGridItem[]; readonly values: ReadonlyMap<string,string>; readonly armors: ReadonlyMap<string,string> }>()
  const [observed,setObserved] = useState<{ readonly items: readonly InventoryGridItem[]; readonly values: ReadonlyMap<string,CardDraft> }>()
  const [fixed, setFixed] = useState<{ readonly items: readonly InventoryGridItem[]; readonly required: RequiredDamageEquipment }>()
  const [searched,setSearched] = useState<readonly InventoryGridItem[]>()
  const confirmations = attested?.items === items ? attested.values : undefined
  const armorConfirmations = attested?.items === items ? attested.armors : undefined
  const cards = observed?.items === items ? observed.values : undefined
  const cardReadings = useMemo(() => new Map<string,DamageReading>([...(cards ?? [])].map(([id, draft]) => {
    const item = items.find((item) => item.instanceId === id)
    return [id, { signature: draft.signature, confirmed: draft.confirmed, readings: item?.catalogId === 'heavy-crossbow' ? [read(draft.low)] : [read(draft.low),read(draft.high)] }]
  })), [cards,items])
  const scenario = useMemo(() => ({ attack, mode: attack === 'ranged' ? mode || undefined : undefined,
    enchanted: enchanted ? enchanted === 'enchanted' : undefined, increase: read(increase), m: attack === 'melee' ? read(m) : undefined,
    current: attack === 'melee' ? read(current) : undefined, maximum: attack === 'melee' ? read(maximum) : undefined, order: order || undefined, directCue }),
  [attack,mode,enchanted,increase,m,current,maximum,order,directCue])
  const fixedStale = fixed !== undefined && fixed.items !== items
  const required = fixedStale ? undefined : fixed?.required
  const scoped = useMemo(() => fixedStale ? undefined : resolveDamageEquipmentScope(candidates, attack, required).candidates,
    [fixedStale, candidates, attack, required])
  const report = useMemo(() => searched === items && scoped ? searchDamageComposition(scoped, scenario, confirmed,
    confirmations ?? new Map(), armorConfirmations ?? new Map(), cardReadings) : undefined,
  [searched,items,scoped,scenario,confirmed,confirmations,armorConfirmations,cardReadings])
  function fix(slot: keyof RequiredDamageEquipment, value: string) {
    setFixed((previous) => {
      const required = { ...(previous?.items === items ? previous.required : undefined), [slot]: value || undefined }
      return required.weaponId || required.armorId ? { items, required } : undefined
    })
    setSearched(undefined)
  }
  function clearFixed() {
    setFixed(undefined)
    setSearched(undefined)
  }
  function change(setter: (value: string) => void, value: string) { setter(value); setSearched(undefined) }
  function attest(candidate: DamageCandidate, checked: boolean, armor = false) {
    setAttested((previous) => {
      const values = new Map(previous?.items === items ? previous.values : undefined), armors = new Map(previous?.items === items ? previous.armors : undefined)
      const selected = armor ? armors : values
      if (checked) selected.set(candidate.item.instanceId, candidate.signature); else selected.delete(candidate.item.instanceId)
      return { items, values, armors }
    }); setSearched(undefined)
  }
  function editCard(candidate: DamageCandidate, change: Partial<CardDraft>) {
    setObserved((previous) => {
      const values = new Map(previous?.items === items ? previous.values : undefined)
      const old = values.get(candidate.item.instanceId) ?? { signature: candidate.signature, low: '', high: '', confirmed: false }
      values.set(candidate.item.instanceId,{ ...old, ...change, signature: candidate.signature }); return { items, values }
    }); setSearched(undefined)
  }
  const relevant = candidates.filter(({ item }) => item.category === attack || item.category === 'armor')
  const selectable = relevant.filter(({ legal }) => legal)
  const visibleCandidates = required && scoped ? scoped.filter(({ item }) => item.category === attack || item.category === 'armor') : relevant
  const guardian = guardianRecordValue()
  return <section className="panel method-card" aria-labelledby="damage-composition-title">
    <h2 id="damage-composition-title">単発ダメージの構成比較</h2>
    <p>同じ条件で現在の武器・防具を組み合わせます。遠距離は同一個体・Powerの中立カードを入力して係数Mの全逆像を計算し、近接は指定した同じMで一次Lungeを比較します。</p>
    <form onSubmit={(event) => { event.preventDefault(); setSearched(items) }}>
      <div className={styles.fields}>
        <label>評価経路<select value={attack} onChange={(event) => { setAttack(event.target.value === 'melee' ? 'melee' : 'ranged'); clearFixed(); setConfirmed(false); setAttested(undefined) }}><option value="ranged">遠距離</option><option value="melee">近接</option></select></label>
        {attack === 'ranged' && <label>命中モード<select value={mode} onChange={(event) => change(setMode,event.target.value)}><option value="">指定なし</option><option value="uncharged">非チャージ</option><option value="charged">完全チャージ</option><option value="single">単発Crossbow</option></select></label>}
        <label>対象のEnchant判定<select value={enchanted} onChange={(event) => change(setEnchanted,event.target.value)}><option value="">指定なし</option><option value="enchanted">成立</option><option value="normal">不成立</option></select></label>
        <label>DamageIncrease<input type="number" min={0} max={1000} step="any" value={increase} onChange={(event) => change(setIncrease,event.target.value)} /></label>
        {attack === 'melee' && <><label>比較用実効係数 M<input type="number" min={1} max={2**24} step="any" value={m} onChange={(event) => change(setM,event.target.value)} /></label>
          <label>対象の現在Health<input type="number" min={0} max={2**30} step="any" value={current} onChange={(event) => change(setCurrent,event.target.value)} /></label>
          <label>対象の最大Health<input type="number" min={0} max={2**30} step="any" value={maximum} onChange={(event) => change(setMaximum,event.target.value)} /></label></>}
        <label>属性・callback順<select value={order} onChange={(event) => change(setOrder,event.target.value)}><option value="">指定なし</option><option value="bounded">順序不明（両順）</option><option value="forward">Power→Armor / Unchanting→Committed</option><option value="reverse">逆順</option></select></label>
      </div>
      <fieldset className={styles.assumptions}><legend>比較の条件</legend>
        <p>Windows x64 {DAMAGE_COMPOSITION_SCOPE.gameVersion}、同一owner・role3、通常1発・1体、明示の対象条件、通常非迂回、全captureが解決済みで指定外倍率1・増分は指定値。各効果は1stack・同一チャネル。他の攻撃寄与や追加発動なし。近接はSoul Knife系一次Lungeの同じM条件であり各個体の実際のPower値を推測しません。</p>
        <label><input type="checkbox" checked={directCue} onChange={(event) => { setDirectCue(event.target.checked);setSearched(undefined) }} />直接Cue一致でHUDを計算</label>
        <label><input type="checkbox" checked={confirmed} onChange={(event) => { setConfirmed(event.target.checked);setSearched(undefined) }} />指定した条件で比較する</label>
      </fieldset>
      {(attested && attested.items !== items || observed && observed.items !== items) && <p role="status">所持装備が更新されました。対象効果と中立カードを再確認してください。</p>}
      <details>
        <summary>武器・防具を固定する</summary>
        <div className={styles.fields}>
          <label>固定する武器<select value={required?.weaponId ?? ''} onChange={(event) => fix('weaponId', event.target.value)}>
            <option value="">すべての武器</option>
            {selectable.filter(({ item }) => item.category === attack).map(({ item }) => <option key={item.instanceId} value={item.instanceId}>{label(item)}</option>)}
          </select></label>
          <label>固定する防具<select value={required?.armorId ?? ''} onChange={(event) => fix('armorId', event.target.value)}>
            <option value="">すべての防具</option>
            {selectable.filter(({ item }) => item.category === 'armor').map(({ item }) => <option key={item.instanceId} value={item.instanceId}>{label(item)}</option>)}
          </select></label>
        </div>
        {fixed && <button type="button" onClick={clearFixed}>固定条件を解除</button>}
      </details>
      {fixedStale && <p role="status">所持装備が更新されました。固定する装備を選び直してください。</p>}
      <h3>所持装備の攻撃効果を確認</h3>
      <ul className={styles.candidates}>{visibleCandidates.map((candidate,index) => {
        const { item } = candidate, witness = report?.status === 'evaluated' ? report.retained.get(item.instanceId) : undefined
        const draft = cards?.get(item.instanceId)
        const reason = damageCandidateReason(candidate, attack)
        return <li key={item.instanceId + ':' + index} data-damage-candidate={item.instanceId}>
          <h4>{label(item)}</h4>
          {!!candidate.facts.length && <ul>{candidate.facts.map(({ id,tier,source },i) => <li key={i}>{sourceNames[source]} · {labels[id]} Tier {tier}</li>)}</ul>}
          {candidate.guardian && guardian.status === 'known' && <p>Guardian Bow固定Supercharge Tier I · Rarity {guardian.value.rarity}（別項目） · 条件付きcharged係数 {number(damageFromBits(guardian.value.multiplierBits))}。実個体の基準命中は保留です。</p>}
          {candidate.projection?.committed && <p>Truthseeker 固定Committed I。対象のHealthを指定してください。</p>}
          {candidate.armor && <p>{candidate.armor.rangedBoost ? '標準+30%遠距離効果候補' : '標準遠距離効果の記録なし'}</p>}
          {reason ? <p>{reasonNames[reason]}</p> : <label><input type="checkbox" checked={confirmations?.get(item.instanceId) === candidate.signature}
            onChange={(event) => attest(candidate,event.target.checked)} />対象攻撃効果と有効状態を確認した</label>}
          {!reason && candidate.armor && <label><input type="checkbox" checked={armorConfirmations?.get(item.instanceId) === candidate.signature}
            onChange={(event) => attest(candidate,event.target.checked,true)} />{attack === 'ranged' && candidate.armor.rangedBoost ? '標準+30%遠距離効果が1件有効、他の攻撃寄与なし' : '他の攻撃寄与なし'}</label>}
          {!reason && item.category === 'ranged' && <div className={styles.fields}>
            <label>{item.catalogId === 'heavy-crossbow' ? '中立カード単発' : '中立カード下限'}<input type="number" min={0} step={1} value={draft?.low ?? ''} onChange={(event) => editCard(candidate,{ low:event.target.value,confirmed:false })} /></label>
            {item.catalogId !== 'heavy-crossbow' && <label>中立カード上限<input type="number" min={0} step={1} value={draft?.high ?? ''} onChange={(event) => editCard(candidate,{ high:event.target.value,confirmed:false })} /></label>}
            <p>同一個体・Powerで、通常1本の矢・爆発値による上書きなし・対象追加効果やPower等を適用する前の基準カードを指定します。</p>
            <label><input type="checkbox" checked={draft?.confirmed ?? false} onChange={(event) => editCard(candidate,{ confirmed:event.target.checked })} />同一個体・Powerの中立カードを確認した</label>
          </div>}
          {witness && <details><summary>条件付きの保持理由</summary><p>比較した範囲の推薦候補に参加しています。</p><p>組合せ相手 {witness.items.filter((entry) => entry.item.instanceId !== item.instanceId).map(({ item: other }) => label(other)).join(' / ')} · 条件付き{witness.hud ? 'HUD' : 'Custom magnitude'} {extent(witness.hud ?? witness.raw)}</p></details>}
        </li>
      })}</ul>
      <button type="submit">単発値で構成を比較</button>
    </form>
    <p>指定条件のsigned Custom magnitudeの絶対値と、明示した直接Cue一致時のHUD整数を表示します。実際のHealth差・攻撃周期・DPS・処分判断は別の評価です。保存データは更新しません。</p>
    {report?.status === 'unknown' && <p role="status">条件を入力して確認してください。単発比較は保留です。</p>}
    {searched === items && !fixedStale && !scoped && <p role="status">固定した装備を確認できないため、単発比較は保留です。</p>}
    {report?.status === 'unsupported' && <p role="status">入力が条件付きモデルの範囲外です。単発比較は保留です。</p>}
    {report?.status === 'evaluated' && <>
      <h3>比較結果</h3>
      {required && <p>固定した装備 {selectable.filter(({ item }) => item.instanceId === required.weaponId || item.instanceId === required.armorId)
        .map(({ item }) => label(item)).join(' / ')}</p>}
      <dl className="readiness-counts" aria-label="単発構成比較件数">
        <div><dt>合法な装備組み合わせ</dt><dd>{count.format(report.legalCount)}</dd></div><div><dt>比較した構成</dt><dd>{count.format(report.evaluatedCount)}</dd></div>
        <div><dt>保留した所持個体</dt><dd>{count.format(report.heldItems.length)}</dd></div><div><dt>条件不足の構成</dt><dd>{count.format(report.heldCount)}</dd></div>
        <div><dt>複合効果の範囲外</dt><dd>{count.format(report.outOfScopeCount)}</dd></div><div><dt>未探索の構成</dt><dd>{count.format(report.uncheckedCount)}</dd></div>
        <div><dt>比較内の推薦候補</dt><dd>{count.format(report.recommendedCount)}</dd></div>
      </dl>
      {report.uncheckedCount > 0n && <p role="status">探索上限 {count.format(MAX_DAMAGE_COMBINATIONS)} 通りに達しました。全体の最良は保留です。</p>}
      {(report.heldItems.length > 0 || report.outOfScopeCount > 0n) && <p>条件不足・逆像なし・別モードなど確認範囲外が残ります。比較済み構成についての推薦です。</p>}
      <p>値の下端が他の上端を超える場合に厳密な優越を判定し、区間の重なる構成を残します。直接Cue一致時は条件付きHUD、それ以外はCustom magnitudeで順位を出します。</p>
      {!report.results.length && <p role="status">{required
        ? '固定した装備を含む構成を比較できません。装備の効果と対象条件を確認してください。' : '比較できる構成がありません。'}</p>}
      <ul className={styles.candidates}>{report.results.map((row) => <Result key={JSON.stringify(row.items.map(({item})=>item.instanceId))} row={row} />)}</ul>
      {report.heldItems.length > 0 && <details open><summary>保留・除外の個体</summary><ul>{report.heldItems.map((entry,index) => <li key={entry.item.instanceId+':'+index} data-damage-held={entry.item.instanceId}>{label(entry.item)} · {entry.reason ? reasonNames[entry.reason] : reasonNames.confirmation}</li>)}</ul></details>}
    </>}
    {scoped && report?.status === 'evaluated' && report.results.length > 0 && <InventoryDamageExclusion
      baseline={report} candidates={scoped} attack={attack} scenario={scenario} confirmed={confirmed}
      confirmations={confirmations ?? new Map()} armorConfirmations={armorConfirmations ?? new Map()} cardReadings={cardReadings} />}
    {DAMAGE_TRIAL_ENABLED && attack === 'melee' && required?.weaponId === undefined && report?.status === 'evaluated'
      && report.results[0] && <InventoryDamageTrial
      items={items} example={report.results[0]} required={required} scenario={scenario} confirmed={confirmed}
      confirmations={confirmations ?? new Map()} armorConfirmations={armorConfirmations ?? new Map()} />}
    {SHARPNESS_PLAN_ENABLED && attack === 'melee' && report?.status === 'evaluated'
      && (!required || report.results.length > 0) && <InventorySharpnessPlan
      items={items} candidates={candidates} scenario={scenario} confirmed={confirmed} initialEquipment={required}
      confirmations={confirmations ?? new Map()} armorConfirmations={armorConfirmations ?? new Map()} />}
  </section>
}
