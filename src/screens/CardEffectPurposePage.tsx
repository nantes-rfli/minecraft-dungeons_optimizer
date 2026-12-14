import { useEffect, useMemo, useState } from 'react'
import { readRouteEffect, readRouteItem } from '../app/routes'
import { CARD_EFFECT_GRANTS } from '../core/purpose/cardEffectSupport'
import { cardEnchantForEquipment, evaluateCardEffect, type CardEffectCandidate } from '../core/purpose/cardEffects'
import type { EnchantmentTier } from '../core/types'
import { EQUIPMENT_CATALOG, type EquipmentCatalogEntry } from '../data/equipmentCatalog'
import { resolveEnchantment } from '../data/enchantmentCatalog'
import { CARD_EFFECTS, CARD_EFFECT_GAME_VERSION, MELEE_CARD_DAMAGE, RANGED_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, cardEquipmentIsObtainable, type CardEffectFact, type CardEffectId, type CardEffectPurpose, type WeaponCardDamage, weaponCardProfile } from '../domain/equipmentCardEffects'
import { inventoryGridItems, type InventoryGridItem } from '../inventory/gridPresentation'
import { loadInventoryState } from '../inventory/storage'
import styles from './purposeEvaluation.module.css'

const emptyInventory = { weapons: [], artifacts: [] }
const equipment = EQUIPMENT_CATALOG.filter(({ category, id }) => cardEquipmentIsObtainable(category, id))
const equipmentKey = ({ category, id }: EquipmentCatalogEntry) => `${category}:${id}`
const purposeLabels: Record<CardEffectPurpose, string> = {
  emeralds: 'エメラルド獲得', souls: 'Soul獲得', defense: '防御',
  healing: '回復', movement: '移動・探索', 'artifact-use': 'Artifact利用', 'artifact-timing': 'Artifactの名目時間', 'weapon-damage': '武器カードの表示ダメージ',
}
const enchantLabel = (id: string, fallback: string) => resolveEnchantment(id)?.name.ja ?? fallback
const effectLabels: Record<CardEffectId, string> = {
  [MELEE_CARD_DAMAGE]: '近接武器の表示ダメージ',
  [RANGED_CARD_DAMAGE]: '遠距離武器の表示ダメージ',
  [OBSERVED_ARMOR_CARD_HEALTH]: '防具カードの追加HP',
  [PUBLISHED_ARTIFACT_COOLDOWN]: 'Artifactの公表基準クールダウン',
  'exploration-emeralds': `${enchantLabel('lucky-explorer', 'Lucky Explorer')}の生成数`,
  'emerald-drop-bonus': `${enchantLabel('prospector', 'Prospector')}のドロップ確率への補正`,
  'soul-gathering-bonus': '固有のSoul獲得ボーナス',
  'flat-soul-gathering': '装備カードのSoul Gathering加算',
  'soul-siphon-pickups': `${enchantLabel('soul-siphon', 'Soul Siphon')}の発動1回あたりの生成数`,
  'negate-hit-chance': '固有のヒット無効化確率',
  'armor-damage-reduction': '防具固有のダメージ軽減',
  'protection-reduction': '防護の表示軽減率',
  'potion-barrier-seconds': 'ポーションバリアの表示時間',
  'life-steal-aura': '固有のライフスティールの割合',
  'potion-heals-allies': 'ポーションによる近くの味方の回復',
  'artifact-activation-healing': 'ヘルスシナジーの表示回復率',
  'soul-pickup-healing': `${enchantLabel('anima-conduit', 'Anima Conduit')}の表示回復率`,
  'movement-speed-aura': '固有の移動速度オーラ',
  'roll-speed': '固有のローリング速度',
  'roll-teleport': 'ローリングでテレポート',
  'post-roll-speed': '俊足のローリング後速度補正',
  'positive-status-duration': '固有のプラス効果時間補正',
  'armor-artifact-cooldown': '防具固有のArtifactクールダウン短縮',
  'enchant-artifact-cooldown': 'クールダウンEnchantの表示短縮率',
  'potion-resets-artifacts': 'ポーション使用時のArtifactクールダウンリセット',
}
const sourceLabels: Record<CardEffectFact['source'], string> = {
  intrinsic: '固有効果', 'built-in': '固有Enchant', selected: '保存済みの選択Enchant',
  gilded: '金色Enchant', trial: '候補カードのEnchant', published: '公表基準値', observation: '確認したカードの追加HP',
}
const units = { damage: ' ダメージ', health: ' HP', '%': '%', emeralds: '個', pickups: '個', seconds: '秒', 'soul-gathering': ' Soul Gathering', property: '' }

function equipmentFields(catalog: EquipmentCatalogEntry) {
  return { category: catalog.category, equipmentId: catalog.id }
}

function ownedCandidate(item: InventoryGridItem): CardEffectCandidate {
  return { ...equipmentFields(item.catalog), kind: 'owned', instanceId: item.instanceId, powerLevel: item.powerLevel,
    enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment }
}

function formatValue(id: CardEffectId, value: number) {
  const { unit } = CARD_EFFECTS[id]
  return unit === 'property' ? '効果を確認' : `${value}${units[unit]}`
}

function observedCardNumber(text: string | undefined, integerOnly = false) {
  const normalized = text?.trim().normalize('NFKC')
  if (!normalized) return undefined
  if (integerOnly && normalized.includes('.')) return Number.NaN
  if (!/^\+?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(normalized)) return Number.NaN
  return Number(normalized.replaceAll(',', ''))
}

function weaponReading(input: string | undefined, format: WeaponCardDamage['format']): WeaponCardDamage | undefined {
  const text = input?.trim().normalize('NFKC')
  if (!text) return undefined
  if (format === 'single') return { format, lower: observedCardNumber(text, true) ?? Number.NaN }
  const parts = text.split(/\s*[-–—〜~]\s*/)
  return { format, lower: parts.length === 2 ? observedCardNumber(parts[0], true) ?? Number.NaN : Number.NaN,
    upper: observedCardNumber(parts[1], true) ?? Number.NaN }
}

function displayWeaponReading(reading: WeaponCardDamage): string {
  return reading.format === 'range' ? `${reading.lower}〜${reading.upper} ダメージ` : `${reading.lower} ダメージ`
}

const firingLabels: Record<string, string> = {
  chargeable: 'チャージ', 'rapid-fire': '連射', 'single-shot': '単発', burst: 'バースト', 'wind-up': '溜め始動',
}

function routeEffect(): CardEffectId | undefined {
  const selected = readRouteEffect()
  return CARD_EFFECT_GRANTS.find((id) => id === selected)
    ?? CARD_EFFECT_GRANTS.find((id) => id !== PUBLISHED_ARTIFACT_COOLDOWN && id !== OBSERVED_ARMOR_CARD_HEALTH
      && id !== MELEE_CARD_DAMAGE && id !== RANGED_CARD_DAMAGE)
    ?? CARD_EFFECT_GRANTS[0]
}

export function CardEffectPurposePage() {
  const [snapshot, setSnapshot] = useState(() => loadInventoryState(emptyInventory))
  const [first, setFirst] = useState(() => readRouteItem() ?? '')
  const [second, setSecond] = useState('')
  const [trial, setTrial] = useState('')
  const [tier, setTier] = useState<EnchantmentTier>()
  const [effectId, setEffectId] = useState<CardEffectId | undefined>(routeEffect)
  const [threshold, setThreshold] = useState('')
  const [ownedObservations, setOwnedObservations] = useState<Record<string, string>>({})
  const [trialObservation, setTrialObservation] = useState('')
  const [damageFormat, setDamageFormat] = useState<WeaponCardDamage['format']>('single')
  const weaponCategory = effectId === MELEE_CARD_DAMAGE ? 'melee' : effectId === RANGED_CARD_DAMAGE ? 'ranged' : undefined
  const usesHealth = effectId === OBSERVED_ARMOR_CARD_HEALTH
  const cooldown = effectId === PUBLISHED_ARTIFACT_COOLDOWN
  const items = useMemo(() => inventoryGridItems(snapshot.inventory), [snapshot.inventory])
  const applicableCategory = (category: EquipmentCatalogEntry['category']) =>
    weaponCategory ? category === weaponCategory : usesHealth ? category === 'armor' : (category === 'artifact') === cooldown
  const owned = items.filter(({ category }) => applicableCategory(category))
  const options = equipment.filter(({ category }) => applicableCategory(category))

  useEffect(() => {
    const refresh = () => {
      const next = loadInventoryState(emptyInventory)
      if (next.storedJson === snapshot.storedJson && next.error === snapshot.error) return
      setSnapshot(next)
      setOwnedObservations({})
    }
    const selectFromRoute = () => {
      setEffectId(routeEffect())
      setFirst(readRouteItem() ?? '')
      setSecond('')
      setTrial('')
      setTrialObservation('')
      setOwnedObservations({})
      setTier(undefined)
      setThreshold('')
    }
    window.addEventListener('storage', refresh)
    window.addEventListener('hashchange', selectFromRoute)
    return () => {
      window.removeEventListener('storage', refresh)
      window.removeEventListener('hashchange', selectFromRoute)
    }
  }, [snapshot.storedJson, snapshot.error])

  const trialItem = options.find((entry) => equipmentKey(entry) === trial)
  const effect = effectId ? CARD_EFFECTS[effectId] : undefined
  const trialEnchantId = trialItem && effectId ? cardEnchantForEquipment(effectId, trialItem) : undefined
  const trialEnchant = trialEnchantId ? resolveEnchantment(trialEnchantId) : undefined
  const ownedChoices = [...new Set([first, second])].flatMap((instanceId) => {
    const item = owned.find((entry) => entry.instanceId === instanceId)
    return item ? [item] : []
  })
  const observationKey = (item: InventoryGridItem) => JSON.stringify([item.instanceId, item.powerLevel])
  const candidates = ownedChoices.map((item) => {
    const { instanceId, powerLevel } = item
    const input = ownedObservations[observationKey(item)]
    const hitPoints = usesHealth ? observedCardNumber(input) : undefined
    const reading = weaponCategory ? weaponReading(input, damageFormat) : undefined
    const candidate = {
      ...ownedCandidate(item),
      ...(hitPoints === undefined ? {} : { healthObservation: {
        armorId: item.catalogId, hitPoints, owned: { instanceId, powerLevel },
      } }),
      ...(reading ? { weaponDamageObservation: { equipmentId: item.catalogId, reading, owned: { instanceId, powerLevel } } } : {}),
    }
    return {
      id: `owned:${instanceId}`, title: item.catalog.name.ja ?? item.catalog.name.en,
      caption: `所持 · Power ${powerLevel} · ${instanceId}${cooldown && item.catalog.soulGear ? ' · Soulが必要' : ''}`, candidate,
    }
  })
  if (trialItem) {
    const hitPoints = usesHealth ? observedCardNumber(trialObservation) : undefined
    const reading = weaponCategory ? weaponReading(trialObservation, damageFormat) : undefined
    candidates.push({
      id: `trial:${trial}`, title: trialItem.name.ja ?? trialItem.name.en,
      caption: cooldown && trialItem.soulGear ? '入手候補 · Soulが必要' : '入手候補',
      candidate: { ...equipmentFields(trialItem), kind: 'trial',
        enchantment: tier && trialEnchant ? { enchantmentId: trialEnchant.id, tier } : undefined,
        ...(hitPoints === undefined ? {} : { healthObservation: { armorId: trialItem.id, hitPoints } }),
        ...(reading ? { weaponDamageObservation: { equipmentId: trialItem.id, reading } } : {}),
      },
    })
  }
  const thresholdValue = threshold.trim() === '' || effect?.unit === 'property' ? undefined : Number(threshold)
  const invalidThreshold = thresholdValue !== undefined && (!Number.isFinite(thresholdValue) || thresholdValue < 0)
  const request: Parameters<typeof evaluateCardEffect>[1] | undefined = effectId && {
    effectId, gameVersion: CARD_EFFECT_GAME_VERSION,
    ...(weaponCategory ? { damageFormat } : {}),
    ...(cooldown ? { maximum: thresholdValue } : { minimum: thresholdValue }),
  }
  const publishedMatches = cooldown && request && thresholdValue !== undefined && !invalidThreshold
    ? options.flatMap((entry) => {
      const result = evaluateCardEffect({ ...equipmentFields(entry), kind: 'catalog' }, request)
      return result.state === 'known' && result.meetsRequirement ? [{ entry, seconds: result.value }] : []
    }).sort((a, b) => a.seconds - b.seconds || a.entry.name.en.localeCompare(b.entry.name.en)) : undefined
  const results = request ? candidates.map((entry) => ({ ...entry, result: evaluateCardEffect(entry.candidate, request) })) : []
  const ownedOptions = owned.map((item) => <option key={item.instanceId} value={item.instanceId}>
    {item.catalog.name.ja ?? item.catalog.name.en} · Power {item.powerLevel} · {item.instanceId}
  </option>)
  return <main id="main-content" tabIndex={-1} className="page-main">
    <header className="page-intro">
      <h1>装備カードの用途比較</h1>
      <p>装備名、EnchantのTier、カードの追加HPや表示ダメージから、同じ効果を比較できます。所持装備は保存済みのTierを使います。Powerは個体の識別に使います。</p>
    </header>
    <section className="panel method-card" aria-labelledby="card-effects-compare">
      <h2 id="card-effects-compare">比較する効果と装備</h2>
      {snapshot.error && <p role="alert">{snapshot.error}</p>}
      {!CARD_EFFECT_GRANTS.length && <p>この用途の採用記録を確認できません。</p>}
      <div className={`method-grid ${styles.fields}`}>
        <label>比較する効果<select value={effectId ?? ''} onChange={(event) => {
          const id = CARD_EFFECT_GRANTS.find((entry) => entry === event.target.value)
          if (id) {
            const effect = CARD_EFFECTS[id]
            const nextWeapon = 'weaponCategory' in effect ? effect.weaponCategory : undefined
            if ((id === PUBLISHED_ARTIFACT_COOLDOWN) !== cooldown || (weaponCategory && weaponCategory !== nextWeapon)) {
              setFirst('')
              setSecond('')
              setTrial('')
            }
            setEffectId(id)
          }
          setThreshold('')
          setOwnedObservations({})
          setTrialObservation('')
          setTier(undefined)
        }}>
          {Object.entries(purposeLabels).map(([purpose, label]) => <optgroup key={purpose} label={label}>
            {CARD_EFFECT_GRANTS.filter((id) => CARD_EFFECTS[id].purpose === purpose).map((id) =>
              <option key={id} value={id}>{effectLabels[id]}</option>)}
          </optgroup>)}
        </select></label>
        {effect && effect.unit !== 'property' && <label>{cooldown ? '公表基準クールダウンの上限' : '必要な表示値の下限'}（{units[effect.unit].trim()}、任意）
          <input type="number" min="0" step="any" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
        </label>}
        <label>所持装備 1<select value={first} onChange={(event) => setFirst(event.target.value)}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>所持装備 2<select value={second} onChange={(event) => setSecond(event.target.value)}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>入手候補<select value={trial} onChange={(event) => { setTrial(event.target.value); setTrialObservation(''); setTier(undefined) }}>
          <option value="">選択なし</option>
          {options.map((item) => <option key={equipmentKey(item)} value={equipmentKey(item)}>{item.name.ja ?? item.name.en} · {item.name.en}</option>)}
        </select></label>
        {trialEnchant && <label>候補カードの{trialEnchant.name.ja} Tier<select value={tier ?? ''} onChange={(event) => {
          const next = Number(event.target.value)
          setTier(next === 1 || next === 2 || next === 3 ? next : undefined)
        }}>
          <option value="">未入力</option><option value={1}>I</option><option value={2}>II</option><option value={3}>III</option>
        </select></label>}
      </div>
      {(usesHealth || weaponCategory) && <fieldset className={`${styles.assumptions} ${styles.fields}`}>
        <legend>{usesHealth ? '現在の防具カードに表示される追加HP' : '現在の武器カードに表示されるダメージ'}</legend>
        {usesHealth ? <p>版1.17.0.0で、選んだ個体の現在のカードにある「+HP」を使います。Powerが違う場合は、それぞれの現在値の比較になります。</p>
          : <>
            <p>版1.17.0.0のカードにあるダメージ欄を転記します。範囲では表示された下端を要件と照合します。発射方式は資料上の分類です。命中ダメージ、攻撃周期、DPS、発射モード別の値は未評価です。{weaponCategory === 'ranged' && ' 過去のイベント装備も含みます。現行の入手可否は個別の装備に依存します。'}</p>
            <label>比較する表示形式<select value={damageFormat} onChange={(event) => {
              setDamageFormat(event.target.value === 'range' ? 'range' : 'single')
              setOwnedObservations({})
              setTrialObservation('')
            }}>
              <option value="single">単一の数値</option><option value="range">範囲の両端</option>
            </select></label>
          </>}
        {ownedChoices.map((item) => {
          const key = observationKey(item)
          const recorded = usesHealth ? snapshot.inventory.armors?.find(({ instanceId, armorId, powerLevel }) =>
            instanceId === item.instanceId && armorId === item.catalogId && powerLevel === item.powerLevel)?.observedHealthBonus
            : weaponCategory === 'melee' && damageFormat === 'single' ? snapshot.inventory.weapons.find(({ instanceId, weaponId, powerLevel }) =>
              instanceId === item.instanceId && weaponId === item.catalogId && powerLevel === item.powerLevel)?.observedDamagePerHit
              : undefined
          return <div key={key}>
            <label>{item.catalog.name.ja ?? item.catalog.name.en} · Power {item.powerLevel} · {item.instanceId} の{usesHealth ? '追加HP' : '表示ダメージ'}
              <input inputMode={weaponCategory && damageFormat === 'range' ? 'text' : 'decimal'} placeholder={weaponCategory && damageFormat === 'range' ? '100〜250' : undefined} value={ownedObservations[key] ?? ''} onChange={(event) => {
                const value = event.target.value
                setOwnedObservations((previous) => ({ ...previous, [key]: value }))
              }} />
            </label>
            {recorded !== undefined && (usesHealth || Number.isSafeInteger(recorded)) && <button type="button" onClick={() =>
              setOwnedObservations((previous) => ({ ...previous, [key]: recorded.toLocaleString('en-US', { useGrouping: false, maximumSignificantDigits: 17 }) }))}>
              現在のカードと一致を確認して保存値 {recorded}{usesHealth ? ' HP' : ''}を使う
            </button>}
          </div>
        })}
        {trialItem && <label>入手候補の{usesHealth ? '追加HP' : '表示ダメージ'}
          <input inputMode={weaponCategory && damageFormat === 'range' ? 'text' : 'decimal'} placeholder={weaponCategory && damageFormat === 'range' ? '100〜250' : undefined}
            value={trialObservation} onChange={(event) => setTrialObservation(event.target.value)} />
        </label>}
      </fieldset>}
      {invalidThreshold && <p role="alert">{cooldown ? '上限' : '下限'}には0以上の有限な値を入力してください。</p>}
      {cooldown ? <p>1.17.0.0の資料にある基準秒数を比べます。入力は装備名と任意の上限です。今回の比較では、短縮効果、開始時点、効果の継続、Soulの残量、実際の再使用時刻は未評価です。</p>
        : !weaponCategory && <p>同じ効果について、確認できた1つ分ずつを比べます。複数の効果の合計や、発動頻度、実際の獲得量、ダメージ、移動時間は未評価です。</p>}
      {publishedMatches && <details>
        <summary>公表基準値が上限以内の入手候補（{publishedMatches.length}件）</summary>
        <ul>{publishedMatches.map(({ entry, seconds }) => <li key={entry.id}>
          {entry.name.ja ?? entry.name.en} · {seconds}秒{entry.soulGear ? ' · Soulが必要' : ''}
        </li>)}</ul>
      </details>}
      <div role="status" aria-live="polite">
        {results.length === 0 && <p>所持装備または入手候補を選んでください。</p>}
        {results.length > 1 && results.some(({ result }) => result.state !== 'known') && <p>表示値を確認できない装備との比較は保留します。</p>}
        <ul className={styles.candidates}>{effectId && results.map(({ id, title, caption, candidate, result }) => {
          const profile = weaponCategory ? weaponCardProfile(candidate.category, candidate.equipmentId) : undefined
          return <li key={id}>
            <h3>{title}</h3><small>{caption}</small>
            {profile?.firingMode && <p>資料上の発射方式 · {firingLabels[profile.firingMode] ?? profile.firingMode}</p>}
            {result.state === 'known' ? <>
              <ul>{result.facts.map((fact, index) => <li key={index}>
                {result.displayedDamage ? '確認したカードの表示ダメージ' : sourceLabels[fact.source]}{fact.tier ? ` Tier ${fact.tier}` : ''}
                {' · '}{result.displayedDamage ? displayWeaponReading(result.displayedDamage) : formatValue(effectId, fact.value)}
              </li>)}</ul>
              {result.meetsRequirement !== undefined && <p>{result.meetsRequirement ? '表示値の要件を充足' : cooldown ? '公表基準値は上限超過' : '確認できた表示値は下限未満'}</p>}
              {result.value > 0 && result.meetsRequirement !== false && <p><strong>{candidate.kind === 'owned' ? 'この用途で残す理由' : 'この用途で入手を検討する理由'}</strong><br />
                {effectLabels[effectId]} · {result.displayedDamage ? displayWeaponReading(result.displayedDamage) : formatValue(effectId, result.value)}</p>}
            </> : <p>{result.state === 'unsupported' ? (result.reason === 'equipment' ? '対応範囲外 · この装備は用途で評価できません。'
              : result.reason === 'damage-observation-invalid' ? '対応範囲外 · 共通の表示形式に従って、単一の整数または小さい順の範囲を入力してください。'
                : result.reason === 'health-observation-invalid' ? '対応範囲外 · 追加HPには0以上の数値を入力してください。'
                : '対応範囲外 · 入力した要件を確認してください。') : result.reason === 'conflicting-source' ? '未評価 · 公表資料のクールダウン値が一致しません。'
                : cooldown ? '未評価 · このArtifactの公表基準値を確認できません。'
                  : weaponCategory ? '未評価 · 現在の武器カードに表示されたダメージを確認してください。'
                  : usesHealth ? '未評価 · 現在のカードに表示された追加HPを確認してください。'
                  : '未評価 · 対応する固有効果または選択済みEnchantとTierを確認できません。'}</p>}
            {candidate.kind === 'owned' && !cooldown && <details><summary>この個体で確認できる効果</summary>
              <ul>{CARD_EFFECT_GRANTS.flatMap((id) => {
                const other = evaluateCardEffect(candidate, { effectId: id, gameVersion: CARD_EFFECT_GAME_VERSION })
                return other.state === 'known' ? [<li key={id}>{effectLabels[id]} · {formatValue(id, other.value)}</li>] : []

              })}</ul>
            </details>}
          </li>
        })}</ul>
      </div>
    </section>
  </main>
}
