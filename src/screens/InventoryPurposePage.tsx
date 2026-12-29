import { useEffect, useMemo, useState } from 'react'
import { hrefFor, readRouteItem } from '../app/routes'
import { cardEnchantForEquipment, type CardEffectCandidate, type CardEffectResult } from '../core/purpose/cardEffects'
import {
  evaluateInventoryPurpose, knownPurposeFacts, observedPurposeEffect, type InventoryCardCandidate, type InventoryPurposeItem,
} from '../core/purpose/inventoryPurpose'
import { LOADOUT_PURPOSE_EFFECTS } from '../core/purpose/loadoutPurposeSupport'
import { findPurposeLoadouts, type ArtifactCount } from '../core/purpose/purposeLoadouts'
import { InventoryLoadoutPanel, PurposeLoadoutExample } from './InventoryLoadoutPanel'
import { InventoryEmeraldComposition } from './InventoryEmeraldComposition'
import { InventorySoulComposition } from './InventorySoulComposition'
import { InventoryCooldownComposition } from './InventoryCooldownComposition'
import { InventoryDamageComposition } from './InventoryDamageComposition'
import { InventoryRecoveryComposition } from './InventoryRecoveryComposition'
import { INVENTORY_PURPOSE_EFFECTS } from '../core/purpose/inventoryPurposeSupport'
import { ENCHANTMENT_CATALOG } from '../data/enchantmentCatalog'
import { EQUIPMENT_CATALOG, type EquipmentCatalogEntry } from '../data/equipmentCatalog'
import { CARD_EFFECTS, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, canCompareRepeatedCardEnchant, cardEquipmentIsObtainable, type CardEffectId, type CardEffectPurpose, type WeaponCardDamage } from '../domain/equipmentCardEffects'
import { equipmentKey } from '../inventory/collection'
import { inventoryGridItems, inventoryGridItemMatchesQuery, type InventoryGridItem } from '../inventory/gridPresentation'
import { loadInventoryState } from '../inventory/storage'
import { displayWeaponReading, effectLabels, equipmentFields, formatValue, observedCardNumber, ownedCandidate,
  purposeLabels, readTier, sourceLabel, weaponReading } from './cardPurposePresentation'
import styles from './purposeEvaluation.module.css'

const EMPTY_INVENTORY = { weapons: [], artifacts: [] }
const PURPOSES = (Object.keys(purposeLabels) as CardEffectPurpose[])
  .filter((goal) => INVENTORY_PURPOSE_EFFECTS.some((id) => CARD_EFFECTS[id].purpose === goal))
const INITIAL_PURPOSE = PURPOSES[0] ?? 'emeralds'
const DISPLAY_STEP = 20
const hpDifferenceFormat = new Intl.NumberFormat('ja-JP', { maximumSignificantDigits: 15 })
const CATEGORY_LABELS = { melee: '近接', ranged: '遠距離', armor: '防具', artifact: 'Artifact' }
const TRIAL_OPTIONS = EQUIPMENT_CATALOG.filter(({ category, id }) => cardEquipmentIsObtainable(category, id))
const NOT_KNOWN: Record<Extract<CardEffectResult, { state: 'unknown' | 'unsupported' }>['reason'], string> = {
  'grant': '採用記録なし',
  'enchant-slots-unconfirmed': 'Enchantの枠またはTierが未確認',
  'no-confirmed-property': '対応する効果を確認できない',
  'health-observation-missing': 'カードの追加HPが未入力',
  'health-observation-mismatch': '追加HPの個体・Powerが不一致',
  'health-observation-invalid': '追加HPの入力形式を確認',
  'damage-observation-missing': 'カードの表示ダメージが未入力',
  'damage-observation-mismatch': '表示ダメージの個体・Power・形式が不一致',
  'damage-observation-invalid': '表示ダメージの入力形式を確認',
  'conflicting-source': '公表資料が不一致',
  'version': '対応範囲外の版',
  'threshold': '対応範囲外の条件',
  'equipment': '評価対象外の装備',
}
type TrialCard = Extract<CardEffectCandidate, { kind: 'trial' }>
interface ReadingInput { readonly text: string; readonly format: WeaponCardDamage['format'] }
const blankReading: ReadingInput = { text: '', format: 'single' }

function addCardReading<T extends TrialCard | InventoryCardCandidate>(candidate: T, input: ReadingInput): T {
  const owned = candidate.kind === 'owned' && candidate.powerLevel !== undefined
    ? { instanceId: candidate.instanceId, powerLevel: candidate.powerLevel } : undefined
  if (candidate.category === 'armor') {
    const hitPoints = observedCardNumber(input.text)
    return hitPoints === undefined ? candidate : { ...candidate, healthObservation: { armorId: candidate.equipmentId, hitPoints, owned } }
  }
  if (candidate.category === 'artifact') return candidate
  const reading = weaponReading(input.text, input.format)
  return reading ? { ...candidate, weaponDamageObservation: { equipmentId: candidate.equipmentId, reading, owned } } : candidate
}

function CardReadingFields({ effectId, input, savedValue, onChange, onConfirmSaved = onChange }: {
  effectId: CardEffectId; input: ReadingInput; savedValue?: number; onChange: (input: ReadingInput) => void
  onConfirmSaved?: (input: ReadingInput) => void
}) {
  const health = effectId === OBSERVED_ARMOR_CARD_HEALTH
  return <div>
    {!health && <label>表示形式<select value={input.format} onChange={(event) =>
      onChange({ text: '', format: event.target.value === 'range' ? 'range' : 'single' })}>
      <option value="single">単一の数値</option><option value="range">範囲の両端</option>
    </select></label>}
    <label>{health ? '現在のカードの追加HP' : '現在のカードの表示ダメージ'}
      <input value={input.text} inputMode={input.format === 'range' ? 'text' : 'decimal'}
        placeholder={input.format === 'range' ? '100〜250' : undefined}
        onChange={(event) => onChange({ ...input, text: event.target.value })} />
    </label>
    {savedValue !== undefined && (health || input.format === 'single') && <button type="button" onClick={() => onConfirmSaved({
      ...input, text: savedValue.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 17 }),
    })}>現在のカードと一致を確認して保存値 {savedValue}を使う</button>}
  </div>
}

function CardsFacts({ readings }: { readings: InventoryPurposeItem['readings'] }) {
  const facts = knownPurposeFacts(readings)
  if (!facts.length) return null
  return <ul>{facts.map(({ effectId, fact, displayedDamage }, index) => <li key={index}>
    {effectLabels[effectId]} · {displayedDamage ? displayWeaponReading(displayedDamage) : formatValue(effectId, fact.value)}
    {' · '}{displayedDamage ? '確認したカードの表示値' : sourceLabel(fact, true)}{fact.tier ? ' Tier ' + fact.tier : ''}
  </li>)}</ul>
}

const hasRetentionReason = (readings: InventoryPurposeItem['readings']) =>
  knownPurposeFacts(readings).some(({ effectId, fact }) => effectId !== PUBLISHED_ARTIFACT_COOLDOWN && fact.value > 0)

function CardLimitations({ readings }: { readings: InventoryPurposeItem['readings'] }) {
  const unresolved = readings.flatMap<{ effectId: CardEffectId; state: 'unknown' | 'unsupported'; reason: keyof typeof NOT_KNOWN }>(({ effectId, result }) => result.state === 'known' ? [] : [
    { effectId, state: result.state, reason: result.reason },
  ])
  return unresolved.length > 0 && <details>
    <summary>確認できない項目（{unresolved.length}）</summary>
    <ul>{unresolved.map(({ effectId, state, reason }) =>
      <li key={effectId}>{effectLabels[effectId]} · {state === 'unsupported' ? '対象外' : '未評価'} · {NOT_KNOWN[reason]}</li>)}</ul>
  </details>
}

type SeatDraft = { readonly enchantmentId: string; readonly tier: string }
const EMPTY_SEAT: SeatDraft = { enchantmentId: '', tier: '' }

function TrialEditor({ catalog, onApply, onEdit }: { catalog: EquipmentCatalogEntry; onApply: (candidate: TrialCard) => void; onEdit: () => void }) {
  const [seats, setSeats] = useState<readonly SeatDraft[]>([EMPTY_SEAT, EMPTY_SEAT, EMPTY_SEAT, EMPTY_SEAT])
  const [reading, setReading] = useState(blankReading)
  const selectedIds = new Set(INVENTORY_PURPOSE_EFFECTS.flatMap((id) => cardEnchantForEquipment(id, catalog, true) ?? []))
  const options = ENCHANTMENT_CATALOG.filter(({ id }) => selectedIds.has(id))
  const observation = observedPurposeEffect(catalog.category)
  const canApply = seats.every(({ enchantmentId, tier }) => !enchantmentId || readTier(tier) !== undefined)
  const toEnchantment = ({ enchantmentId, tier }: SeatDraft) => {
    const value = readTier(tier)
    return enchantmentId && value ? { enchantmentId, tier: value } : undefined
  }

  return <form className={styles.fields} onSubmit={(event) => {
    event.preventDefault()
    if (!canApply) return
    const enchantments = seats.slice(0, 3).flatMap((draft) => toEnchantment(draft) ?? [])
    const gilded = toEnchantment(seats[3]!)
    onApply(addCardReading({ ...equipmentFields(catalog), kind: 'trial', enchantments, gilded }, reading))
  }}>
    {options.length > 0 && <fieldset className={styles.assumptions}>
      <legend>候補カードで確認したEnchant</legend>
      {seats.map(({ enchantmentId, tier }, index) => {
        const title = index === 3 ? '金色枠' : '通常枠 ' + (index + 1)
        const choices = options.filter((entry) => (index === 3 ? entry.availability.gilded : entry.availability.normalSlot)
          && (entry.id === enchantmentId || canCompareRepeatedCardEnchant(entry.id)
            || !seats.some((seat, position) => position !== index && seat.enchantmentId === entry.id)))
        function update(seat: SeatDraft) {
          onEdit()
          setSeats((previous) => previous.map((value, position) => position === index ? seat : value))
        }
        return <div key={title}>
          <label>{title}<select value={enchantmentId} onChange={(event) => update({ enchantmentId: event.target.value, tier: '' })}>
            <option value="">入力なし</option>
            {choices.map(({ id, name }) => <option key={id} value={id}>{name.ja ?? name.en}</option>)}
          </select></label>
          {enchantmentId && <label>{title}のTier<select value={tier} onChange={(event) => update({ enchantmentId, tier: event.target.value })}>
            <option value="">未入力</option><option value="1">I</option><option value="2">II</option><option value="3">III</option>
          </select></label>}
        </div>
      })}
    </fieldset>}
    {observation && INVENTORY_PURPOSE_EFFECTS.includes(observation) && <CardReadingFields effectId={observation} input={reading} onChange={(input) => { onEdit(); setReading(input) }} />}
    <button type="submit" disabled={!canApply}>この入手候補を評価</button>
  </form>
}

function instanceLabel(item: InventoryGridItem) {
  return (item.catalog.name.ja ?? item.catalog.name.en) + ' · Power ' + item.powerLevel + ' · ' + item.instanceId
}

function admissionLabel(entry: InventoryPurposeItem, incomplete: boolean) {
  if (entry.comparison.dominatedBy) return '確認できた指標で上回る所持装備あり'
  if (!entry.readings.length) return 'この用途の評価対象外'
  if (!entry.known.length) return '評価保留'
  if (incomplete) return '確認済み効果あり・比較探索は途中'
  if (entry.comparison.comparable) return '比較できた範囲の非劣位候補'
  return '確認済み効果あり・横並び比較は保留'
}

export function InventoryPurposePage() {
  const [snapshot, setSnapshot] = useState(() => loadInventoryState(EMPTY_INVENTORY))
  const [purpose, setPurpose] = useState<CardEffectPurpose>(INITIAL_PURPOSE)
  const [query, setQuery] = useState(() => readRouteItem() ?? '')
  const [visibleLimit, setVisibleLimit] = useState(DISPLAY_STEP)
  const [draftObservations, setDraftObservations] = useState<Record<string, ReadingInput>>({})
  const [observations, setObservations] = useState<Record<string, ReadingInput>>({})
  const [trialKey, setTrialKey] = useState('')
  const [trial, setTrial] = useState<TrialCard>()
  const [artifactCount, setArtifactCount] = useState<ArtifactCount>(0)
  const [searchLoadouts, setSearchLoadouts] = useState(false)
  const loadoutsEnabled = LOADOUT_PURPOSE_EFFECTS.some((effectId) => CARD_EFFECTS[effectId].purpose === purpose)
  const items = useMemo(() => inventoryGridItems(snapshot.inventory), [snapshot.inventory])
  const metadata = useMemo(() => new Map(items.map((item) => [item.instanceId, item])), [items])
  const candidates = useMemo(() => items.map((item) => addCardReading({
    ...ownedCandidate(item),
    unrecordedEnchantments: (item.gilded && !item.gildedEnchantment) || (!item.enchantmentSlots.length && item.researchEnchantmentIds.length > 0),
  }, observations[item.instanceId] ?? blankReading)), [items, observations])

  useEffect(() => {
    function refresh() {
      const current = loadInventoryState(EMPTY_INVENTORY)
      if (current.storedJson === snapshot.storedJson && current.error === snapshot.error) return
      setObservations({})
      setDraftObservations({})
      setSnapshot(current)
    }
    function updateQuery() { setQuery(readRouteItem() ?? ''); setVisibleLimit(DISPLAY_STEP) }
    window.addEventListener('storage', refresh)
    window.addEventListener('hashchange', updateQuery)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('hashchange', updateQuery)
    }
  }, [snapshot.storedJson, snapshot.error])

  const evaluated = useMemo(() => evaluateInventoryPurpose(candidates, purpose, INVENTORY_PURPOSE_EFFECTS, trial, undefined, true),
    [candidates, purpose, trial])
  const retention = useMemo(() => {
    const byItem = new Map<string, { goal: CardEffectPurpose; readings: InventoryPurposeItem['readings'] }[]>()
    const trialReadings: { goal: CardEffectPurpose; readings: InventoryPurposeItem['readings']; betterThan?: string }[] = []
    PURPOSES.forEach((goal) => {
      const result = evaluateInventoryPurpose(candidates, goal, INVENTORY_PURPOSE_EFFECTS, trial, 0)
      for (const { item, readings } of result.items) {
        if (!hasRetentionReason(readings)) continue
        const reasons = byItem.get(item.instanceId)
        if (reasons) reasons.push({ goal, readings })
        else byItem.set(item.instanceId, [{ goal, readings }])
      }
      if (result.trial && knownPurposeFacts(result.trial.readings).length) {
        trialReadings.push({ goal, readings: result.trial.readings, betterThan: result.trial.comparison.betterThan })
      }
    })
    return { byItem, trialReadings }
  }, [candidates, trial])
  const loadouts = useMemo(() => loadoutsEnabled && searchLoadouts
    ? findPurposeLoadouts(candidates, purpose, LOADOUT_PURPOSE_EFFECTS, artifactCount, trial) : undefined,
  [artifactCount, candidates, loadoutsEnabled, purpose, searchLoadouts, trial])
  const renderFacts = (row: InventoryPurposeItem) => <CardsFacts readings={row.readings} />
  const candidateCatalog = TRIAL_OPTIONS.find(({ category, id }) => equipmentKey(category, id) === trialKey)
  const incomplete = evaluated.checkedPairs < evaluated.totalPairs
  const withKnown = evaluated.items.filter((entry) => entry.known.length > 0).length
  const itemName = (id: string) => metadata.has(id) ? instanceLabel(metadata.get(id)!) : id
  const ordered = [...evaluated.items].sort((a, b) => {
    const band = (entry: InventoryPurposeItem) => entry.comparison.dominatedBy ? 2
      : entry.comparison.comparable ? 0 : knownPurposeFacts(entry.readings).length ? 1 : 3
    return band(a) - band(b)
  })
  const filtered = ordered.filter(({ item }) => {
    const match = metadata.get(item.instanceId)!
    return item.instanceId === query || inventoryGridItemMatchesQuery(match, query)
  })

  return <main id="main-content" tabIndex={-1} className="page-main">
    <header className="page-intro">
      <h1>所持装備の用途別推薦</h1>
      <p>所持装備の固有効果・選択済みEnchant・Tierを一括で調べます。数値は版1.17.0.0のカード上の個別効果です。空欄の効果や実戦性能が残る間は、装備全体の判断を保留します。</p>
      <p><a href={hrefFor('/inventory')}>所持装備へ戻る</a> · <a href={hrefFor('/purpose/card')}>効果を指定して比べる</a></p>
    </header>
    {snapshot.error && <p role="alert">{snapshot.error}</p>}
    {!INVENTORY_PURPOSE_EFFECTS.length ? <p>この用途の採用記録を確認できません。</p> : <>
      <section className="panel method-card" aria-labelledby="owned-purpose-result">
        <h2 id="owned-purpose-result">用途から候補を探す</h2>
        <div className={styles.fields}>
          <label>用途<select value={purpose} onChange={(event) => {
            const next = PURPOSES.find((value) => value === event.target.value)
            if (next) setPurpose(next)
            setVisibleLimit(DISPLAY_STEP)
          }}>
            {PURPOSES.map((goal) => <option key={goal} value={goal}>{purposeLabels[goal]}</option>)}
          </select></label>
          <label>表示する所持装備を絞る<input type="search" value={query} onChange={(event) => {
            setQuery(event.target.value); setVisibleLimit(DISPLAY_STEP)
          }} /></label>
        </div>
        <p role="status">所持 {items.length}個体 · この用途で確認値あり {withKnown}個体 · 比較成立 {evaluated.comparablePairs}組 / 照合 {evaluated.checkedPairs}組
          {incomplete && ' · 上限に達したため ' + (evaluated.totalPairs - evaluated.checkedPairs) + '組は未探索'}</p>
        <p>同じ装備カテゴリ・遠距離の発射方式・確認済み指標で照合します。同値と指標ごとに長短がある候補も残します。Artifactの基準クールダウンは装備ごとの参考値です。</p>
        {!!evaluated.cardDifferences?.count && <section aria-label="同型所持品のカード値の差">
          <h3>同型所持品のカード値の差</h3>
          <p>照合した範囲で {evaluated.cardDifferences.count}組。表示した値についての比較です。装備全体の推薦や実戦性能は別に判定します。</p>
          <ul>
            {evaluated.cardDifferences.examples.map(({ leftId, rightId, effectId, left, right, higher, difference }) => {
              const label = (value: typeof left) => value.displayedDamage
                ? displayWeaponReading(value.displayedDamage) : formatValue(effectId, value.value)
              return <li key={JSON.stringify([leftId, rightId])}>
                {itemName(leftId)}（{label(left)}）と {itemName(rightId)}（{label(right)}）
                {difference === undefined ? 'は同じ' : <> · {itemName(higher === 'left' ? leftId : rightId)}の表示値が高い（{left.displayedDamage?.format === 'range' ? '最小差' : '差'} {effectId === OBSERVED_ARMOR_CARD_HEALTH && !Number.isInteger(difference)
                    ? '約' + hpDifferenceFormat.format(difference) + ' HP' : formatValue(effectId, difference)}）</>}
              </li>
            })}
          </ul>
          {evaluated.cardDifferences.count > evaluated.cardDifferences.examples.length
            && <p>{evaluated.cardDifferences.examples.length}組の例を表示しています。</p>}
        </section>}
        {!items.length && <p>所持装備を登録すると、{PURPOSES.length}用途を自動で確認できます。</p>}
        {!!items.length && !filtered.length && <p>表示条件に合う装備がありません。</p>}
        <ul className={styles.candidates}>{filtered.slice(0, visibleLimit).map((entry) => {
          const { item, comparison, readings } = entry
          const metadataItem = metadata.get(item.instanceId)!
          const observation = observedPurposeEffect(item.category)
          const savedValue = observation === OBSERVED_ARMOR_CARD_HEALTH
            ? snapshot.inventory.armors?.find(({ instanceId }) => instanceId === item.instanceId)?.observedHealthBonus
            : snapshot.inventory.weapons.find(({ instanceId }) => instanceId === item.instanceId)?.observedDamagePerHit
          const retained = retention.byItem.get(item.instanceId) ?? []
          const member = loadouts?.memberships.get(item.instanceId)
          const draftReading = draftObservations[item.instanceId] ?? observations[item.instanceId] ?? blankReading
          const applyReading = (input: ReadingInput) => {
            setDraftObservations((previous) => ({ ...previous, [item.instanceId]: input }))
            setObservations((previous) => ({ ...previous, [item.instanceId]: input }))
          }
          return <li key={item.instanceId} data-instance-id={item.instanceId}>
            <h3>{metadataItem.catalog.name.ja ?? metadataItem.catalog.name.en}</h3>
            <small>{CATEGORY_LABELS[item.category]} · Power {item.powerLevel} · {item.instanceId}</small>
            <p><strong>{admissionLabel(entry, incomplete)}</strong></p>
            {comparison.dominatedBy && <p>上回る個体 · {itemName(comparison.dominatedBy)}</p>}
            {comparison.tradeoffs > 0 && <p>指標ごとに長短あり {comparison.tradeoffs}組</p>}
            <CardsFacts readings={readings} />
            <CardLimitations readings={readings} />
            <details><summary>用途を横断して保持理由を見る（{retained.length}）</summary>
              {retained.length ? retained.map(({ goal, readings }) => <div key={goal}>
                <strong>{purposeLabels[goal]}</strong><CardsFacts readings={readings.filter(({ effectId }) => effectId !== PUBLISHED_ARTIFACT_COOLDOWN)} />
              </div>) : <p>確認できた保持理由はまだありません。保持判断は保留です。</p>}
            </details>
            {member && <PurposeLoadoutExample equipment={member.equipment} facts={renderFacts}
              title={purposeLabels[purpose] + 'でこの個体を使う構成例'} />}
            {observation && INVENTORY_PURPOSE_EFFECTS.includes(observation) && <details>
              <summary>現在の装備カードから値を入力</summary>
              <CardReadingFields effectId={observation} input={draftReading} savedValue={savedValue}
                onChange={(input) => setDraftObservations((previous) => ({ ...previous, [item.instanceId]: input }))}
                onConfirmSaved={applyReading} />
              <button type="button" onClick={() => applyReading(draftReading)}>カード値を評価に反映</button>
            </details>}
          </li>
        })}</ul>
        {filtered.length > visibleLimit && <button type="button" onClick={() => setVisibleLimit((value) => value + DISPLAY_STEP)}>
          さらに表示（残り {filtered.length - visibleLimit}）
        </button>}
      </section>
      {loadoutsEnabled && <InventoryLoadoutPanel report={loadouts} artifactCount={artifactCount} setArtifactCount={setArtifactCount}
        onSearch={() => setSearchLoadouts(true)} facts={renderFacts} itemName={itemName} />}
      {purpose === 'emeralds' && <InventoryEmeraldComposition items={items} />}
      {purpose === 'souls' && <InventorySoulComposition items={items} />}
      {(purpose === 'artifact-use' || purpose === 'artifact-timing') && <InventoryCooldownComposition items={items} />}
      {purpose === 'weapon-damage' && <InventoryDamageComposition items={items} />}
      {purpose === 'healing' && <InventoryRecoveryComposition items={items} />}
      <section className="panel method-card" aria-labelledby="trial-purpose-title">
        <h2 id="trial-purpose-title">入手候補を試す</h2>
        <p>入力したカードを所持装備と比較します。Inventoryには追加されません。</p>
        <div className={styles.fields}><label>入手候補<select value={trialKey} onChange={(event) => {
          setTrialKey(event.target.value); setTrial(undefined)
        }}>
          <option value="">選択なし</option>
          {TRIAL_OPTIONS.map(({ category, id, name }) => {
            const key = equipmentKey(category, id)
            return <option key={key} value={key}>{name.ja ?? name.en} · {name.en}</option>
          })}
        </select></label></div>
        {candidateCatalog && <TrialEditor key={trialKey} catalog={candidateCatalog} onApply={setTrial} onEdit={() => setTrial(undefined)} />}
        {evaluated.trial && <div role="status">
          <h3>{purposeLabels[purpose]}での比較</h3>
          {evaluated.trial.improvesFrontier && <p>確認した指標で所持の非劣位候補を上回ります · {itemName(evaluated.trial.improvesFrontier)}</p>}
          {evaluated.trial.comparison.betterThan && <p>上回る所持個体の例 · {itemName(evaluated.trial.comparison.betterThan)}</p>}
          {evaluated.trial.comparison.dominatedBy && <p>上回る所持個体あり · {itemName(evaluated.trial.comparison.dominatedBy)}</p>}
          {!evaluated.trial.comparison.comparable && <p>{evaluated.trial.comparisonWithheld
            ? '候補カードの枠またはTierを確認できないため、改善の判断は保留です。'
            : '同じ条件で比較できる所持個体なし。改善の判断は保留です。'}</p>}
          <CardLimitations readings={evaluated.trial.readings} />
          {retention.trialReadings.map(({ goal, readings, betterThan }) =>
            <div key={goal}><strong>{purposeLabels[goal]}</strong>
              {goal !== purpose && betterThan && <p>確認した指標で上回る個体の例 · {itemName(betterThan)}</p>}
              <CardsFacts readings={readings} />
            </div>)}
        </div>}
      </section>
    </>}
  </main>
}
