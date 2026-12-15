import { useEffect, useMemo, useState } from 'react'
import { readRouteEffect, readRouteItem } from '../app/routes'
import { CARD_COMPARISON_EFFECTS, CARD_EFFECT_GRANTS, CARD_SINGLE_SEAT_EFFECTS } from '../core/purpose/cardEffectSupport'
import { cardEnchantForEquipment, compareCardEffectPair, evaluateCardEffect, type CardEffectCandidate, type CardEffectRequest } from '../core/purpose/cardEffects'
import type { EnchantmentTier } from '../core/types'
import { EQUIPMENT_CATALOG, type EquipmentCatalogEntry } from '../data/equipmentCatalog'
import { resolveEnchantment } from '../data/enchantmentCatalog'
import { CARD_EFFECTS, CARD_EFFECT_GAME_VERSION, MELEE_CARD_DAMAGE, RANGED_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, canCompareRepeatedCardEnchant, cardEquipmentIsObtainable, isWeaponUtilityCardEffect, type CardEffectFact, type CardEffectId, type CardEffectPurpose, type WeaponCardDamage, weaponCardProfile } from '../domain/equipmentCardEffects'
import { inventoryGridItems, type InventoryGridItem } from '../inventory/gridPresentation'
import { loadInventoryState } from '../inventory/storage'
import styles from './purposeEvaluation.module.css'

const emptyInventory = { weapons: [], artifacts: [] }
const equipment = EQUIPMENT_CATALOG.filter(({ category, id }) => cardEquipmentIsObtainable(category, id))
const equipmentKey = ({ category, id }: EquipmentCatalogEntry) => `${category}:${id}`
const purposeLabels: Record<CardEffectPurpose, string> = {
  emeralds: 'エメラルド獲得', souls: 'Soul獲得', defense: '防御',
  healing: '回復', arrows: '通常矢の予算', consumables: '消耗品の獲得', movement: '移動・探索', 'artifact-use': 'Artifact利用', 'artifact-timing': 'Artifactの名目時間', 'weapon-damage': '武器の表示ダメージ・攻撃Enchant',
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
  'ranged-soul-siphon-spawn': `遠距離：${enchantLabel('soul-siphon', 'Soul Siphon')}の発動1回あたりの生成数`,
  'ranged-soul-pickup-healing': `遠距離：${enchantLabel('anima-conduit', 'Anima Conduit')}のSoul 1個を拾ったときの最大HPに対する回復率`,
  'soul-siphon-pickups': `近接：${enchantLabel('soul-siphon', 'Soul Siphon')}の発動1回あたりの生成数`,
  'negate-hit-chance': '固有のヒット無効化確率',
  'armor-damage-reduction': '防具固有のダメージ軽減',
  'protection-reduction': '防護の表示軽減率',
  'potion-barrier-seconds': 'ポーションバリアの表示時間',
  'life-steal-aura': '固有のライフスティールの割合',
  'potion-heals-allies': 'ポーションによる近くの味方の回復',
  'artifact-activation-healing': 'ヘルスシナジーの表示回復率',
  'soul-pickup-healing': `近接：${enchantLabel('anima-conduit', 'Anima Conduit')}の表示回復率`,
  'movement-speed-aura': '固有の移動速度オーラ',
  'roll-speed': '固有のローリング速度',
  'roll-teleport': 'ローリングでテレポート',
  'post-roll-speed': '俊足のローリング後速度補正',
  'positive-status-duration': '固有のプラス効果時間補正',
  'armor-artifact-cooldown': '防具固有のArtifactクールダウン短縮',
  'enchant-artifact-cooldown': 'クールダウンEnchantの表示短縮率',
  'potion-resets-artifacts': 'ポーション使用時のArtifactクールダウンリセット',
  'leeching-max-health-fraction': `${enchantLabel('leeching', 'Leeching')}の敵最大HPに対する回復率`,
  'guarding-strike-shield-seconds': `${enchantLabel('guarding-strike', 'Guarding Strike')}の撃破後の盾の時間`,
  'refreshment-potion-seconds': `${enchantLabel('refreshment', 'Refreshment')}の撃破時ポーション短縮`,
  'weakening-enemy-attack': `${enchantLabel('weakening', 'Weakening')}の敵の攻撃力低下`,
  'tempo-theft-stolen-speed': `${enchantLabel('tempo-theft', 'Tempo Theft')}の敵から奪う移動速度の割合`,
  'rushdown-speed-burst-seconds': 'Rushdownの撃破後の移動加速時間',
  'infinity-arrow-save-chance': `${enchantLabel('infinity', 'Infinity')}の射撃時に通常矢を節約する確率`,
  'looting-consumable-drop-bonus': `${enchantLabel('looting', 'Looting')}の消耗品ドロップ確率への補正`,
  'sharpness-melee-damage-bonus': `${enchantLabel('sharpness', 'Sharpness')}の近接ダメージ補正`,
  'power-arrow-damage-bonus': `${enchantLabel('power', 'Power')}の矢ダメージ補正`,
  'critical-hit-trigger-chance': `${enchantLabel('critical-hit', 'Critical Hit')}の発動確率`,
  'unchanting-eligible-damage-bonus': `${enchantLabel('unchanting', 'Unchanting')}のエンチャントされた敵へのダメージ補正`,
}
const weaponComparisonPresets = [
  { title: '近接の撃破回復と防護', effects: ['leeching-max-health-fraction', 'guarding-strike-shield-seconds'] },
  { title: '遠距離の矢節約と移動', effects: ['infinity-arrow-save-chance', 'tempo-theft-stolen-speed'] },
] as const

const weaponUtilityTerms: Partial<Record<CardEffectId, string>> = {
  'guarding-strike-shield-seconds': 'ガードストライクは対象を倒したときに、表示された秒数だけ軽減率50%の盾を付与する効果です。実効軽減と持続の重なりは未評価です。',
  'leeching-max-health-fraction': '吸血は対象の撃破時に、敵の最大HPを基準とする回復率を比べます。実回復量は未評価です。',
  'refreshment-potion-seconds': '適格な撃破1回あたりのポーション短縮を比べます。実際の再使用時刻は未評価です。',
  'weakening-enemy-attack': '弱体化が適用された敵の攻撃に対する表示補正を比べます。プレイヤーが実際に受けるダメージは未評価です。',
  'tempo-theft-stolen-speed': '対象への命中時に奪う速さの表示割合を比べます。プレイヤーの実際の移動速度は未評価です。',
  'rushdown-speed-burst-seconds': '対象を倒したときの固定効果です。表示上の移動速度ボーナス100%の継続秒数を比べます。',
  'infinity-arrow-save-chance': '通常矢を消費する対象射撃の表示確率を比べます。斉射や特殊な矢の消費数は未評価です。',
  'looting-consumable-drop-bonus': '敵の消耗品ドロップへの相対補正を比べます。矢束の内訳や実際のドロップ数は未評価です。',
  'sharpness-melee-damage-bonus': '対象の近接攻撃に対する公表補正です。武器カードの表示値は転記したまま使います。',
  'power-arrow-damage-bonus': '対象の矢ダメージに対する公表補正です。チャージや発射方式ごとの実ダメージは未評価です。',
  'critical-hit-trigger-chance': '対象の命中で3倍ダメージのクリティカルが発動する公表確率です。攻撃周期や平均ダメージは未評価です。',
  'unchanting-eligible-damage-bonus': 'エンチャントされた敵への対象攻撃に適用される公表補正です。実際の命中ダメージは未評価です。',
}
const sourceLabels: Record<CardEffectFact['source'], string> = {
  intrinsic: '固有効果', 'built-in': '固有Enchant', selected: '保存済みの選択Enchant',
  gilded: '金色Enchant', trial: '候補カードのEnchant', published: '公表基準値', observation: '確認したカードの追加HP',
}
const units = { damage: ' ダメージ', health: ' HP', '%': '%', emeralds: '個', pickups: '個', 'souls-spawn': '体', seconds: '秒', 'soul-gathering': ' Soul Gathering', property: '' }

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

function readTier(value: string): EnchantmentTier | undefined {
  const tier = Number(value)
  return tier === 1 || tier === 2 || tier === 3 ? tier : undefined
}

const observedEffects: readonly CardEffectId[] = [MELEE_CARD_DAMAGE, RANGED_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH]
const extraEffectOptions = CARD_COMPARISON_EFFECTS.filter((id) => !observedEffects.includes(id) && id !== PUBLISHED_ARTIFACT_COOLDOWN)

function supportsPrimaryCategory(effectId: CardEffectId | undefined, category: EquipmentCatalogEntry['category']): boolean {
  if (effectId === MELEE_CARD_DAMAGE) return category === 'melee'
  if (effectId === RANGED_CARD_DAMAGE) return category === 'ranged'
  if (effectId === OBSERVED_ARMOR_CARD_HEALTH) return category === 'armor'
  if (effectId === PUBLISHED_ARTIFACT_COOLDOWN) return category === 'artifact'
  if (effectId && isWeaponUtilityCardEffect(effectId)) return CARD_EFFECTS[effectId].enchantment.categories.includes(category)
  return category !== 'artifact'
}

function canChooseAdditionalEffect(effectId: CardEffectId, category: EquipmentCatalogEntry['category']): boolean {
  const effect = CARD_EFFECTS[effectId]
  if (effectId === 'flat-soul-gathering') return category !== 'artifact'
  return ('armor' in effect && category === 'armor')
    || ('enchantment' in effect && effect.enchantment.categories.includes(category))
}

function sourceLabel(fact: CardEffectFact, compareActive: boolean): string {
  return compareActive && fact.source === 'trial' ? '候補カードの選択Enchant' : sourceLabels[fact.source]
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
  const [compareEffects, setCompareEffects] = useState(false)
  const [secondEffect, setSecondEffect] = useState<CardEffectId>()
  const [thirdEffect, setThirdEffect] = useState<CardEffectId>()
  const [extraThresholds, setExtraThresholds] = useState<Partial<Record<CardEffectId, string>>>({})
  const [trialTiers, setTrialTiers] = useState<Partial<Record<string, readonly (EnchantmentTier | undefined)[]>>>({})
  const [trialGildedId, setTrialGildedId] = useState('')
  const [trialGildedTier, setTrialGildedTier] = useState<EnchantmentTier>()
  const [ownedObservations, setOwnedObservations] = useState<Record<string, string>>({})
  const [trialObservation, setTrialObservation] = useState('')
  const [damageFormat, setDamageFormat] = useState<WeaponCardDamage['format']>('single')
  const weaponCategory = effectId === MELEE_CARD_DAMAGE ? 'melee' : effectId === RANGED_CARD_DAMAGE ? 'ranged' : undefined
  const usesHealth = effectId === OBSERVED_ARMOR_CARD_HEALTH
  const cooldown = effectId === PUBLISHED_ARTIFACT_COOLDOWN
  const items = useMemo(() => inventoryGridItems(snapshot.inventory), [snapshot.inventory])
  const applicableCategory = (category: EquipmentCatalogEntry['category']) => supportsPrimaryCategory(effectId, category)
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
      setCompareEffects(false)
      setSecondEffect(undefined)
      setThirdEffect(undefined)
      setExtraThresholds({})
      setTrialTiers({})
      setTrialGildedId('')
      setTrialGildedTier(undefined)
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
  const canCompareEffects = effectId !== undefined && !cooldown && CARD_COMPARISON_EFFECTS.includes(effectId)
  const compareActive = canCompareEffects && compareEffects
  const extras = compareActive ? [secondEffect, thirdEffect].filter((id): id is CardEffectId => id !== undefined) : []
  const criterionIds: CardEffectId[] = effectId ? [effectId, ...extras] : []
  const singleSeatComparable = criterionIds.some((id) => CARD_SINGLE_SEAT_EFFECTS.includes(id))
  const trialEnchantOptions = trialItem ? [...new Set(criterionIds.flatMap((id) => cardEnchantForEquipment(id, trialItem, compareActive) ?? []))]
    .flatMap((id) => resolveEnchantment(id) ?? []) : []
  const gildedOptions = trialEnchantOptions.filter(({ id }) => !trialTiers[id]?.some(Boolean) || canCompareRepeatedCardEnchant(id))
  const selectedTrialCount = trialEnchantOptions.reduce((count, { id }) => count + (trialTiers[id]?.filter(Boolean).length ?? 0), 0)
  const trialEnchantId = trialItem && effectId ? cardEnchantForEquipment(effectId, trialItem) : undefined
  const trialEnchant = trialEnchantId ? resolveEnchantment(trialEnchantId) : undefined
  const ownedChoices = [...new Set([first, second])].flatMap((instanceId) => {
    const item = owned.find((entry) => entry.instanceId === instanceId)
    return item ? [item] : []
  })
  const selectedCategories = [trialItem?.category, ...ownedChoices.map(({ category }) => category)].filter(Boolean)
  const comparisonCategory = weaponCategory ?? (usesHealth ? 'armor' : selectedCategories[0])
  const availablePresets = weaponComparisonPresets.filter(({ effects }) =>
    effects.every((axis) => CARD_COMPARISON_EFFECTS.includes(axis)))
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
    const enchantments = trialEnchantOptions.flatMap(({ id }) =>
      (trialTiers[id] ?? []).flatMap((tier) => tier ? [{ enchantmentId: id, tier }] : []))
    const gilded = trialGildedTier && gildedOptions.some(({ id }) => id === trialGildedId)
      ? { enchantmentId: trialGildedId, tier: trialGildedTier } : undefined
    const hitPoints = usesHealth ? observedCardNumber(trialObservation) : undefined
    const reading = weaponCategory ? weaponReading(trialObservation, damageFormat) : undefined
    candidates.push({
      id: `trial:${trial}`, title: trialItem.name.ja ?? trialItem.name.en,
      caption: cooldown && trialItem.soulGear ? '入手候補 · Soulが必要' : '入手候補',
      candidate: { ...equipmentFields(trialItem), kind: 'trial',
        ...(compareActive ? { enchantments, gilded }
          : { enchantment: tier && trialEnchant ? { enchantmentId: trialEnchant.id, tier } : undefined }),
        ...(hitPoints === undefined ? {} : { healthObservation: { armorId: trialItem.id, hitPoints } }),
        ...(reading ? { weaponDamageObservation: { equipmentId: trialItem.id, reading } } : {}),
      },
    })
  }
  const thresholdValue = threshold.trim() === '' || effect?.unit === 'property' ? undefined : Number(threshold)
  const invalidThreshold = thresholdValue !== undefined && (!Number.isFinite(thresholdValue) || thresholdValue < 0)
  const request: CardEffectRequest | undefined = effectId && {
    effectId, gameVersion: CARD_EFFECT_GAME_VERSION,
    ...(weaponCategory ? { damageFormat } : {}),
    ...(compareActive ? { compareSlots: true } : {}),
    ...(cooldown ? { maximum: thresholdValue } : { minimum: thresholdValue }),
  }
  const publishedMatches = cooldown && request && thresholdValue !== undefined && !invalidThreshold
    ? options.flatMap((entry) => {
      const result = evaluateCardEffect({ ...equipmentFields(entry), kind: 'catalog' }, request)
      return result.state === 'known' && result.meetsRequirement ? [{ entry, seconds: result.value }] : []
    }).sort((a, b) => a.seconds - b.seconds || a.entry.name.en.localeCompare(b.entry.name.en)) : undefined
  const extraRequests = extras.map((id): CardEffectRequest => {
    const raw = extraThresholds[id]?.trim()
    return { effectId: id, gameVersion: CARD_EFFECT_GAME_VERSION, minimum: raw ? Number(raw) : undefined, compareSlots: true }
  })
  const results = request ? candidates.map((entry) => ({
    ...entry, result: evaluateCardEffect(entry.candidate, request),
    additional: extraRequests.map((axis) => ({ id: axis.effectId, result: evaluateCardEffect(entry.candidate, axis) } as const)),
  })) : []
  const pairResults = compareActive && request ? results.flatMap((left, index) => results.slice(index + 1).map((right) => ({
    left, right, order: compareCardEffectPair(left.candidate, right.candidate, [request, ...extraRequests]),
  }))) : []
  const hasThreshold = thresholdValue !== undefined || extraRequests.some(({ minimum }) => minimum !== undefined)
  const ownedOptions = owned.map((item) => <option key={item.instanceId} value={item.instanceId}>
    {item.catalog.name.ja ?? item.catalog.name.en} · Power {item.powerLevel} · {item.instanceId}
  </option>)
  const selectPrimary = (id: CardEffectId) => {
    if (id !== effectId) {
      const firstItem = items.find(({ instanceId }) => instanceId === first)
      const secondItem = items.find(({ instanceId }) => instanceId === second)
      if (firstItem && !supportsPrimaryCategory(id, firstItem.category)) setFirst('')
      if (secondItem && !supportsPrimaryCategory(id, secondItem.category)) setSecond('')
      if (trialItem && !supportsPrimaryCategory(id, trialItem.category)) setTrial('')
    }
    setEffectId(id)
    setThreshold('')
    setSecondEffect(undefined)
    setThirdEffect(undefined)
    setExtraThresholds({})
    setTrialTiers({})
    setTrialGildedId('')
    setTrialGildedTier(undefined)
    setOwnedObservations({})
    setTrialObservation('')
    setTier(undefined)
  }
  return <main id="main-content" tabIndex={-1} className="page-main">
    <header className="page-intro">
      <h1>装備カードの用途比較</h1>
      <p>装備名、EnchantのTier、カードの追加HPや表示ダメージから、同じ効果を比較できます。所持装備は保存済みのTierを使います。Powerは個体の識別に使います。</p>
    </header>
    <section className="panel method-card" aria-labelledby="card-effects-compare">
      <h2 id="card-effects-compare">比較する効果と装備</h2>
      {snapshot.error && <p role="alert">{snapshot.error}</p>}
      {!CARD_EFFECT_GRANTS.length && <p>この用途の採用記録を確認できません。</p>}
      {availablePresets.length > 0 && <fieldset className={styles.assumptions}>
        <legend>武器で比べたい用途</legend>
        {availablePresets.map(({ title, effects: [primary, secondary] }) => <button type="button" key={primary} onClick={() => {
          selectPrimary(primary)
          setCompareEffects(true)
          setSecondEffect(secondary)
        }}>{title}</button>)}
      </fieldset>}
      <div className={`method-grid ${styles.fields}`}>
        <label>比較する効果<select value={effectId ?? ''} onChange={(event) => {
          const id = CARD_EFFECT_GRANTS.find((entry) => entry === event.target.value)
          if (id) selectPrimary(id)
        }}>
          {Object.entries(purposeLabels).map(([purpose, label]) => <optgroup key={purpose} label={label}>
            {CARD_EFFECT_GRANTS.filter((id) => CARD_EFFECTS[id].purpose === purpose).map((id) =>
              <option key={id} value={id}>{effectLabels[id]}</option>)}
          </optgroup>)}
        </select></label>
        {effect && effect.unit !== 'property' && <label>{cooldown ? '公表基準クールダウンの上限' : '必要な表示値の下限'}（{units[effect.unit].trim()}、任意）
          <input type="number" min="0" step="any" value={threshold} onChange={(event) => setThreshold(event.target.value)} />
        </label>}
        {canCompareEffects && <label>
          <input type="checkbox" checked={compareActive} onChange={(event) => {
            setCompareEffects(event.target.checked)
            if (tier && trialEnchant) setTrialTiers((previous) => ({ ...previous, [trialEnchant.id]: [tier] }))
          }} />固有効果とEnchantを組み合わせて比較
        </label>}
        {compareActive && [2, 3].map((position) => {
          const id = position === 2 ? secondEffect : thirdEffect
          const other = position === 2 ? thirdEffect : secondEffect
          if (position === 3 && !secondEffect) return null
          return <div key={position}>
            <label>比較する効果 {position}<select value={id ?? ''} onChange={(event) => {
              const value = extraEffectOptions.find((entry) => entry === event.target.value)
              if (position === 2) {
                setSecondEffect(value)
                if (!value) setThirdEffect(undefined)
              } else setThirdEffect(value)
            }}>
              <option value="">追加しない</option>
              {extraEffectOptions.filter((entry) => entry !== effectId && entry !== other
                && (entry === id || !comparisonCategory || canChooseAdditionalEffect(entry, comparisonCategory))).map((entry) =>
                <option key={entry} value={entry}>{effectLabels[entry]}</option>)}
            </select></label>
            {id && CARD_EFFECTS[id].unit !== 'property' && <label>効果 {position} の下限（{units[CARD_EFFECTS[id].unit].trim()}、任意）
              <input type="number" min="0" step="any" value={extraThresholds[id] ?? ''} onChange={(event) => {
                const value = event.target.value
                setExtraThresholds((previous) => ({ ...previous, [id]: value }))
              }} />
            </label>}
          </div>
        })}
        <label>所持装備 1<select value={first} onChange={(event) => setFirst(event.target.value)}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>所持装備 2<select value={second} onChange={(event) => setSecond(event.target.value)}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>入手候補<select value={trial} onChange={(event) => { setTrial(event.target.value)
          setTrialObservation('')
          setTier(undefined)
          setTrialTiers({})
          setTrialGildedId('')
          setTrialGildedTier(undefined) }}>
          <option value="">選択なし</option>
          {options.map((item) => <option key={equipmentKey(item)} value={equipmentKey(item)}>{item.name.ja ?? item.name.en} · {item.name.en}</option>)}
        </select></label>
        {!compareActive && trialEnchant && <label>候補カードの{trialEnchant.name.ja} Tier<select value={tier ?? ''} onChange={(event) => {
          setTier(readTier(event.target.value))
        }}>
          <option value="">未入力</option><option value={1}>I</option><option value={2}>II</option><option value={3}>III</option>
        </select></label>}
      </div>
      {compareActive && trialEnchantOptions.length > 0 && <fieldset className={`${styles.assumptions} ${styles.fields}`}>
        <legend>入手候補のカードで確認したEnchant</legend>
        {trialEnchantOptions.map(({ id, name }) => {
          const tiers = trialTiers[id] ?? []
          const repeatable = canCompareRepeatedCardEnchant(id)
          const visibleSlots = repeatable ? Math.min(3, tiers.filter(Boolean).length + 1) : 1
          return Array.from({ length: visibleSlots }, (_, index) => <label key={`${id}:${index}`}>
            {name.ja}の選択Enchant Tier{index > 0 && `（${index + 1}枠目）`}
            <select value={tiers[index] ?? ''} disabled={!tiers[index] && selectedTrialCount >= 3} onChange={(event) => {
              const value = readTier(event.target.value)
              const next = value ? [...tiers.slice(0, index), value, ...tiers.slice(index + 1)]
                : tiers.filter((_, position) => position !== index)
              setTrialTiers((previous) => ({ ...previous, [id]: next }))
              if (value && id === trialGildedId && !repeatable) {
                setTrialGildedId('')
                setTrialGildedTier(undefined)
              }
            }}>
              <option value="">未入力</option><option value={1}>I</option><option value={2}>II</option><option value={3}>III</option>
            </select>
          </label>)
        })}
        <label>候補カードの金色Enchant<select value={gildedOptions.some(({ id }) => id === trialGildedId) ? trialGildedId : ''} onChange={(event) => {
          setTrialGildedId(event.target.value)
          setTrialGildedTier(undefined)
        }}>
          <option value="">未入力</option>
          {gildedOptions.map(({ id, name }) => <option key={id} value={id}>{name.ja}</option>)}
        </select></label>
        {gildedOptions.some(({ id }) => id === trialGildedId) && <label>候補カードの金色Enchant Tier
          <select value={trialGildedTier ?? ''} onChange={(event) => setTrialGildedTier(readTier(event.target.value))}>
            <option value="">未入力</option><option value={1}>I</option><option value={2}>II</option><option value={3}>III</option>
          </select>
        </label>}
      </fieldset>}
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
      {criterionIds.map((id) => weaponUtilityTerms[id] && <p key={id}>{weaponUtilityTerms[id]}</p>)}
      {criterionIds.includes('ranged-soul-siphon-spawn') && <p>遠距離Soul Siphonは発動1回に生成されるSoulの公表値です。実際の回収個数やSoulゲージの増加量は未評価です。</p>}
      {compareActive && <>
        {singleSeatComparable && <p>同じEnchantが双方に1枠ずつあり、Tierが確かめられた効果は、固有・選択・金色の違いを越えて比べられます。</p>}
        <p>複数の枠がある効果は、固有・選択・金色の枠ごとに比べます。指定した値がすべて同等以上で、一つでも上回る場合は優越を表示します。確認できない枠や表示値、両端の値が異なる範囲の重なり、遠距離の資料上の発射方式の違いがある場合は比較を保留します。</p>
      </>}
      {publishedMatches && <details>
        <summary>公表基準値が上限以内の入手候補（{publishedMatches.length}件）</summary>
        <ul>{publishedMatches.map(({ entry, seconds }) => <li key={entry.id}>
          {entry.name.ja ?? entry.name.en} · {seconds}秒{entry.soulGear ? ' · Soulが必要' : ''}
        </li>)}</ul>
      </details>}
      <div role="status" aria-live="polite">
        {results.length === 0 && <p>所持装備または入手候補を選んでください。</p>}
        {results.length > 1 && results.some(({ result }) => result.state !== 'known') && <p>表示値を確認できない装備との比較は保留します。</p>}
        <ul className={styles.candidates}>{effectId && results.map(({ id, title, caption, candidate, result, additional }) => {
          const profile = weaponCategory || compareActive ? weaponCardProfile(candidate.category, candidate.equipmentId) : undefined
          return <li key={id}>
            <h3>{title}</h3><small>{caption}</small>
            {profile?.firingMode && <p>資料上の発射方式 · {firingLabels[profile.firingMode] ?? profile.firingMode}</p>}
            {result.state === 'known' ? <>
              <ul>{result.facts.map((fact, index) => <li key={index}>
                {result.displayedDamage ? '確認したカードの表示ダメージ' : sourceLabel(fact, compareActive)}{fact.tier ? ` Tier ${fact.tier}` : ''}
                {' · '}{result.displayedDamage ? displayWeaponReading(result.displayedDamage) : formatValue(effectId, fact.value)}
              </li>)}</ul>
              {result.meetsRequirement !== undefined && <p>{result.meetsRequirement ? '表示値の要件を充足' : cooldown ? '公表基準値は上限超過' : '確認できた表示値は下限未満'}</p>}
              {result.value > 0 && result.meetsRequirement !== false && <p><strong>{candidate.kind === 'owned' ? 'この用途で残す理由' : 'この用途で入手を検討する理由'}</strong><br />
                {effectLabels[effectId]} · {result.displayedDamage ? displayWeaponReading(result.displayedDamage) : formatValue(effectId, result.value)}</p>}
            </> : <p>{result.state === 'unsupported' ? (result.reason === 'equipment' ? '対応範囲外 · この装備は用途で評価できません。'
              : result.reason === 'damage-observation-invalid' ? '対応範囲外 · 共通の表示形式に従って、単一の整数または小さい順の範囲を入力してください。'
                : result.reason === 'health-observation-invalid' ? '対応範囲外 · 追加HPには0以上の数値を入力してください。'
                : '対応範囲外 · 入力した要件を確認してください。') : result.reason === 'enchant-slots-unconfirmed' ? '未評価 · 同じEnchantの枠とTierを確認してください。'
                : result.reason === 'conflicting-source' ? '未評価 · 公表資料のクールダウン値が一致しません。'
                : cooldown ? '未評価 · このArtifactの公表基準値を確認できません。'
                  : weaponCategory ? '未評価 · 現在の武器カードに表示されたダメージを確認してください。'
                  : usesHealth ? '未評価 · 現在のカードに表示された追加HPを確認してください。'
                  : '未評価 · 対応する固有効果または選択済みEnchantとTierを確認できません。'}</p>}
            {result.state !== 'known' && !!result.confirmedFacts?.length && <ul>{result.confirmedFacts.map((fact, index) =>
              <li key={index}>{sourceLabel(fact, compareActive)}{fact.tier ? ` Tier ${fact.tier}` : ''} · {formatValue(effectId, fact.value)}</li>
            )}</ul>}
            {additional.map(({ id, result }) => <div key={id}>
              <h4>{effectLabels[id]}</h4>
              {result.state === 'known' ? <>
                <ul>{result.facts.map((fact, index) => <li key={index}>
                  {sourceLabel(fact, compareActive)}{fact.tier ? ` Tier ${fact.tier}` : ''} · {formatValue(id, fact.value)}
                </li>)}</ul>
                {result.meetsRequirement !== undefined && <p>{result.meetsRequirement ? '表示値の要件を充足' : '確認できた表示値は下限未満'}</p>}
              </> : <>
                <p>{result.state === 'unsupported' && result.reason === 'threshold' ? '入力した下限を確認してください。' : '未評価 · 対応する効果、枠またはTierを確認できません。'}</p>
                {!!result.confirmedFacts?.length && <ul>{result.confirmedFacts.map((fact, index) =>
                  <li key={index}>{sourceLabel(fact, compareActive)}{fact.tier ? ` Tier ${fact.tier}` : ''} · {formatValue(id, fact.value)}</li>
                )}</ul>}
              </>}
            </div>)}
            {additional.length > 0 && [result, ...additional.map((axis) => axis.result)].every((axis) =>
              axis.state === 'known' && axis.value > 0 && axis.meetsRequirement !== false) && <p>
              <strong>{candidate.kind === 'owned' ? '指定した複数の効果で残す理由' : '指定した複数の効果で入手を検討する理由'}</strong>
              {' · '}{criterionIds.map((axis) => effectLabels[axis]).join(' / ')}{hasThreshold && ' · 指定した下限を充足'}
            </p>}
            {candidate.kind === 'owned' && !cooldown && <details><summary>この個体で確認できる効果</summary>
              <ul>{CARD_EFFECT_GRANTS.flatMap((id) => {
                const other = evaluateCardEffect(candidate, { effectId: id, gameVersion: CARD_EFFECT_GAME_VERSION })
                return other.state === 'known' ? [<li key={id}>{effectLabels[id]} · {formatValue(id, other.value)}</li>] : []

              })}</ul>
            </details>}
          </li>
        })}</ul>
        {pairResults.length > 0 && <ul aria-label="組み合わせの比較結果">{pairResults.map(({ left, right, order }) => <li key={`${left.id}:${right.id}`}>
          {left.title}（{left.caption}）と{right.title}（{right.caption}） · {
            order === 'unresolved' ? '比較保留' : order === 'equal' ? '指定した効果は同等'
              : order === 'tradeoff' ? '効果または枠によって有利な装備が異なる'
                : `${order === 'left' ? left.title : right.title}（${order === 'left' ? left.caption : right.caption}）が指定した効果で優越`
          }
        </li>)}</ul>}
      </div>
    </section>
  </main>
}
