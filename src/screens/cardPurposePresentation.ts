import type { CardEffectCandidate } from '../core/purpose/cardEffects'
import type { EnchantmentTier } from '../core/types'
import type { EquipmentCatalogEntry } from '../data/equipmentCatalog'
import { resolveEnchantment } from '../data/enchantmentCatalog'
import {
  CARD_EFFECTS, MELEE_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, RANGED_CARD_DAMAGE,
  type CardEffectFact, type CardEffectId, type CardEffectPurpose, type WeaponCardDamage,
} from '../domain/equipmentCardEffects'
import type { InventoryGridItem } from '../inventory/gridPresentation'

export const purposeLabels: Record<CardEffectPurpose, string> = {
  emeralds: 'エメラルド獲得', souls: 'Soul獲得', defense: '防御',
  healing: '回復', arrows: '通常矢の予算', consumables: '消耗品の獲得', movement: '移動・探索', 'artifact-use': 'Artifact利用', 'artifact-timing': 'Artifactの名目時間', 'weapon-damage': '武器の表示ダメージ・攻撃Enchant',
}
const enchantLabel = (id: string, fallback: string) => resolveEnchantment(id)?.name.ja ?? fallback
export const effectLabels: Record<CardEffectId, string> = {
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
const sourceLabels: Record<CardEffectFact['source'], string> = {
  intrinsic: '固有効果', 'built-in': '固有Enchant', selected: '保存済みの選択Enchant',
  gilded: '金色Enchant', trial: '候補カードのEnchant', published: '公表基準値', observation: '確認したカードの追加HP',
}
export const units = { damage: ' ダメージ', health: ' HP', '%': '%', emeralds: '個', pickups: '個', 'souls-spawn': '体', seconds: '秒', 'soul-gathering': ' Soul Gathering', property: '' }

export function equipmentFields(catalog: EquipmentCatalogEntry) {
  return { category: catalog.category, equipmentId: catalog.id }
}

export function ownedCandidate(item: InventoryGridItem): Extract<CardEffectCandidate, { kind: 'owned' }> {
  return { ...equipmentFields(item.catalog), kind: 'owned', instanceId: item.instanceId, powerLevel: item.powerLevel,
    enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment }
}

export function formatValue(id: CardEffectId, value: number) {
  const { unit } = CARD_EFFECTS[id]
  return unit === 'property' ? '効果を確認' : `${value}${units[unit]}`
}

export function readTier(value: string): EnchantmentTier | undefined {
  const tier = Number(value)
  return tier === 1 || tier === 2 || tier === 3 ? tier : undefined
}

export function sourceLabel(fact: CardEffectFact, compareActive: boolean): string {
  return compareActive && fact.source === 'trial' ? '候補カードの選択Enchant' : sourceLabels[fact.source]
}

export function observedCardNumber(text: string | undefined, integerOnly = false) {
  const normalized = text?.trim().normalize('NFKC')
  if (!normalized) return undefined
  if (integerOnly && normalized.includes('.')) return Number.NaN
  if (!/^\+?(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(normalized)) return Number.NaN
  return Number(normalized.replaceAll(',', ''))
}

export function weaponReading(input: string | undefined, format: WeaponCardDamage['format']): WeaponCardDamage | undefined {
  const text = input?.trim().normalize('NFKC')
  if (!text) return undefined
  if (format === 'single') return { format, lower: observedCardNumber(text, true) ?? Number.NaN }
  const parts = text.split(/\s*[-–—〜~]\s*/)
  return { format, lower: parts.length === 2 ? observedCardNumber(parts[0], true) ?? Number.NaN : Number.NaN,
    upper: observedCardNumber(parts[1], true) ?? Number.NaN }
}

export function displayWeaponReading(reading: WeaponCardDamage): string {
  return reading.format === 'range' ? `${reading.lower}〜${reading.upper} ダメージ` : `${reading.lower} ダメージ`
}
