import weaponUtilityEvidence from '../../research/sources/purpose-weapon-utility-observations.json' with { type: 'json' }
import weaponEffectEvidence from '../../research/sources/purpose-weapon-effect-observations.json' with { type: 'json' }
import artifactAudit from '../../research/artifact-audit.json' with { type: 'json' }
import armorAudit from '../../research/armor-audit.json' with { type: 'json' }
import armorEnchantAudit from '../../research/armor-enchantment-audit.json' with { type: 'json' }
import meleeWeaponAudit from '../../research/melee-attack-profile-audit.json' with { type: 'json' }
import rangedWeaponAudit from '../../research/ranged-weapon-audit.json' with { type: 'json' }
import meleeEnchantAudit from '../../research/melee-enchantment-audit.json' with { type: 'json' }
import rangedEnchantAudit from '../../research/ranged-enchantment-audit.json' with { type: 'json' }
import eternalKnifeAudit from '../../research/sources/observed-soul-siphon-knife.json' with { type: 'json' }
import type { EquipmentCategory, EnchantmentTier } from '../core/types'

export const CARD_EFFECT_GAME_VERSION = '1.17.0.0'
export const OBSERVED_ARMOR_CARD_HEALTH = 'observed-armor-card-health'
export const PUBLISHED_ARTIFACT_COOLDOWN = 'published-artifact-cooldown'

export const MELEE_CARD_DAMAGE = 'melee-card-damage'
export const RANGED_CARD_DAMAGE = 'ranged-card-damage'

const weaponUtilitySource = 'research/sources/purpose-weapon-utility-observations.json'
const weaponOwnershipSource = 'research/source-harvest/snapshots/dungeons-tools-2026-09-06.json'
const weaponEffectSource = 'research/sources/purpose-weapon-effect-observations.json'
const meleeWeaponSource = 'research/melee-attack-profile-audit.json'
const rangedWeaponSource = 'research/ranged-weapon-audit.json'
const artifactSource = 'research/artifact-audit.json'
export const ARMOR_CARD_HEALTH_EVIDENCE = 'research/armor-health-audit.json'
const armorSource = 'research/armor-audit.json'
const armorEnchantSource = 'research/armor-enchantment-audit.json'
const meleeEnchantSource = 'research/melee-enchantment-audit.json'
const eternalKnifeSource = 'research/sources/observed-soul-siphon-knife.json'
const rangedEnchantSource = 'research/ranged-enchantment-audit.json'

const armorRule = (kind: string, texts: readonly string[], value: number) => ({ kind, texts, value })
const enchantRule = (id: string, categories: readonly EquipmentCategory[], tiers: readonly [number, number, number | undefined]) =>
  ({ id, categories, tiers })

// Each entry names one card property. Different triggers, units, and endpoints
// have distinct IDs, even if they contribute to the same player goal.
export const CARD_EFFECTS = {
  [MELEE_CARD_DAMAGE]: { purpose: 'weapon-damage', unit: 'damage', weaponCategory: 'melee' },
  [RANGED_CARD_DAMAGE]: { purpose: 'weapon-damage', unit: 'damage', weaponCategory: 'ranged' },
  [OBSERVED_ARMOR_CARD_HEALTH]: { purpose: 'defense', unit: 'health' },
  [PUBLISHED_ARTIFACT_COOLDOWN]: { purpose: 'artifact-timing', unit: 'seconds' },
  'exploration-emeralds': { purpose: 'emeralds', unit: 'emeralds', enchantment: enchantRule('lucky-explorer', ['armor'], [1, 3, 5]) },
  'emerald-drop-bonus': { purpose: 'emeralds', unit: '%', enchantment: enchantRule('prospector', ['melee', 'armor', 'ranged'], [100, 200, 300]) },
  'soul-gathering-bonus': { purpose: 'souls', unit: '%', armor: armorRule('soul-gathering', ['+50% souls gathered', '+50% soul gathering'], 50) },
  'flat-soul-gathering': { purpose: 'souls', unit: 'soul-gathering', armor: armorRule('soul-gathering', ['+2 soul gathering'], 2) },
  'soul-siphon-pickups': { purpose: 'souls', unit: 'pickups', enchantment: enchantRule('soul-siphon', ['melee'], [1, 3, 5]) },
  'negate-hit-chance': { purpose: 'defense', unit: '%', armor: armorRule('chance-to-negate-hit', ['30% chance to negate hits'], 30) },
  'armor-damage-reduction': { purpose: 'defense', unit: '%', armor: armorRule('damage-reduction', ['35% damage reduction'], 35) },
  'protection-reduction': { purpose: 'defense', unit: '%', enchantment: enchantRule('protection', ['armor'], [6, 11, 15]) },
  'potion-barrier-seconds': { purpose: 'defense', unit: 'seconds', enchantment: enchantRule('potion-barrier', ['armor'], [5, 7, 9]) },
  'life-steal-aura': { purpose: 'healing', unit: '%', armor: armorRule('life-steal-aura', ['6% life steal aura'], 6) },
  'potion-heals-allies': { purpose: 'healing', unit: 'property', armor: armorRule('potion-heals-allies', ['health potions heal nearby allies'], 1) },
  'artifact-activation-healing': { purpose: 'healing', unit: '%', enchantment: enchantRule('health-synergy', ['armor'], [3, 4, 5]) },
  'soul-pickup-healing': { purpose: 'healing', unit: '%', enchantment: enchantRule('anima-conduit', ['melee'], [2, 4, 6]) },
  'movement-speed-aura': { purpose: 'movement', unit: '%', armor: armorRule('move-speed-aura', ['15% movespeed aura', '+15% movespeed aura'], 15) },
  'roll-speed': { purpose: 'movement', unit: '%', armor: armorRule('roll-speed', ['50% faster roll'], 50) },
  'roll-teleport': { purpose: 'movement', unit: 'property', armor: armorRule('roll-teleport', ['roll to teleport'], 1) },
  'post-roll-speed': { purpose: 'movement', unit: '%', enchantment: enchantRule('swiftfooted', ['armor'], [30, 40, 50]) },
  'positive-status-duration': { purpose: 'artifact-use', unit: '%', armor: armorRule('positive-status-duration', ['+30% positive status effect duration'], 30) },
  'armor-artifact-cooldown': { purpose: 'artifact-use', unit: '%', armor: armorRule('artifact-cooldown', ['-40% artifact cooldown'], 40) },
  'enchant-artifact-cooldown': { purpose: 'artifact-use', unit: '%', enchantment: enchantRule('cool-down', ['armor'], [18, 29, undefined]) },
  'potion-resets-artifacts': { purpose: 'artifact-use', unit: 'property', armor: armorRule('artifact-reset-on-potion', ['reset artifact cooldown on potion use'], 1) },
  'ranged-soul-siphon-spawn': { purpose: 'souls', unit: 'souls-spawn', enchantment: enchantRule('soul-siphon', ['ranged'], [1, 3, 5]) },
  'ranged-soul-pickup-healing': { purpose: 'healing', unit: '%', enchantment: enchantRule('anima-conduit', ['ranged'], [4, 6, 8]) },
  'leeching-max-health-fraction': { purpose: 'healing', unit: '%', enchantment: enchantRule('leeching', ['melee'], [5, 7, 9]) },
  'guarding-strike-shield-seconds': { purpose: 'defense', unit: 'seconds', enchantment: enchantRule('guarding-strike', ['melee'], [2, 3, 4]) },
  'refreshment-potion-seconds': { purpose: 'healing', unit: 'seconds', enchantment: enchantRule('refreshment', ['melee', 'ranged'], [1, 2, 3]) },
  'weakening-enemy-attack': { purpose: 'defense', unit: '%', enchantment: enchantRule('weakening', ['melee', 'ranged'], [20, 30, 40]) },
  'tempo-theft-stolen-speed': { purpose: 'movement', unit: '%', enchantment: enchantRule('tempo-theft', ['ranged'], [17, 33, 50]) },
  'rushdown-speed-burst-seconds': { purpose: 'movement', unit: 'seconds', fixedOnly: true, enchantment: enchantRule('rushdown', ['melee'], [1, 2, 3]) },
  'infinity-arrow-save-chance': { purpose: 'arrows', unit: '%', enchantment: enchantRule('infinity', ['ranged'], [16, 32, 48]) },
  'looting-consumable-drop-bonus': { purpose: 'consumables', unit: '%', enchantment: enchantRule('looting', ['melee', 'ranged'], [100, 200, 300]) },
  'sharpness-melee-damage-bonus': { purpose: 'weapon-damage', unit: '%', enchantment: enchantRule('sharpness', ['melee'], [10, 21, 33]) },
  'power-arrow-damage-bonus': { purpose: 'weapon-damage', unit: '%', enchantment: enchantRule('power', ['ranged'], [10, 21, 33]) },
  'critical-hit-trigger-chance': { purpose: 'weapon-damage', unit: '%', enchantment: enchantRule('critical-hit', ['melee', 'ranged'], [10, 15, 20]) },
  'unchanting-eligible-damage-bonus': { purpose: 'weapon-damage', unit: '%', enchantment: enchantRule('unchanting', ['melee', 'ranged'], [50, 75, 100]) },
} as const

export type CardEffectId = keyof typeof CARD_EFFECTS
export type CardEffectPurpose = typeof CARD_EFFECTS[CardEffectId]['purpose']
export const CARD_EFFECT_IDS = Object.keys(CARD_EFFECTS) as CardEffectId[]

export function isWeaponUtilityCardEffect(effectId: CardEffectId): effectId is CardEffectId & keyof typeof weaponUtilityEvidence.effects {
  return Object.hasOwn(weaponUtilityEvidence.effects, effectId)
}

export interface CardEffectFact {
  readonly value: number
  readonly evidence: readonly string[]
  readonly source: 'intrinsic' | 'built-in' | 'selected' | 'gilded' | 'trial' | 'published' | 'observation'
  readonly tier?: EnchantmentTier
}

const artifactRows = new Map(artifactAudit.entries.map((entry, index) => [entry.id, { entry, index }]))
const armorRows = new Map(armorAudit.entries.map((entry, index) => [entry.id, { entry, index }]))
const enchantAudits = {
  armor: { audit: armorEnchantAudit, path: armorEnchantSource },
  melee: { audit: meleeEnchantAudit, path: meleeEnchantSource },
  ranged: { audit: rangedEnchantAudit, path: rangedEnchantSource },
}

const meleeWeaponRows = new Map(meleeWeaponAudit.weapons.map((entry, index) => [entry.weaponId, { entry, index }]))
const rangedWeaponRows = new Map(rangedWeaponAudit.entries.map((entry, index) => [entry.id, { entry, index }]))

export const CARD_EFFECT_SOURCE_PATHS = [weaponEffectSource, weaponUtilitySource, weaponOwnershipSource, meleeWeaponSource, rangedWeaponSource, artifactSource, armorSource, ARMOR_CARD_HEALTH_EVIDENCE, armorEnchantSource, meleeEnchantSource, rangedEnchantSource, eternalKnifeSource]

function armorCardEffects(effectId: CardEffectId, armorId: string): CardEffectFact[] {
  const row = armorRows.get(armorId)
  if (!row?.entry.obtainable || row.entry.gameVersion !== CARD_EFFECT_GAME_VERSION || row.entry.mysteryArmor !== null) return []
  const effect = CARD_EFFECTS[effectId]
  if ('armor' in effect) {
    const rule = effect.armor
    return row.entry.intrinsicProperties.flatMap(({ kind, raw }, index) =>
      kind === rule.kind && rule.texts.includes(raw.trim().toLowerCase()) ? [{
        value: rule.value, evidence: [`${armorSource}#/entries/${row.index}/intrinsicProperties/${index}`], source: 'intrinsic',
      }] : [])
  }
  return row.entry.builtInEnchantments.flatMap((enchantment, index) => {
    if (enchantment.classification !== 'armor-enchantment') return []
    const fact = enchantmentCardEffect(effectId, 'armor', enchantment.enchantmentId, enchantment.tier, 'built-in')
    return fact ? [{ ...fact, evidence: [`${armorSource}#/entries/${row.index}/builtInEnchantments/${index}`, ...fact.evidence] }] : []
  })
}

export function enchantmentCardEffect(
  effectId: CardEffectId, category: EquipmentCategory, enchantmentId: string, tier: number,
  source: Exclude<CardEffectFact['source'], 'intrinsic'>,
): CardEffectFact | undefined {
  const effect = CARD_EFFECTS[effectId]
  if (!('enchantment' in effect) || category === 'artifact' || (tier !== 1 && tier !== 2 && tier !== 3)) return
  const rule = effect.enchantment
  if (rule.id !== enchantmentId || !rule.categories.includes(category)
    || ('fixedOnly' in effect && (source !== 'built-in' || tier !== 1))) return
  const { audit, path } = enchantAudits[category]
  if (audit.gameVersion !== CARD_EFFECT_GAME_VERSION) return
  const index = audit.entries.findIndex(({ id }) => id === enchantmentId)
  if (index < 0 && !('fixedOnly' in effect)) return
  const value = rule.tiers[tier - 1]
  if (value === undefined) return
  const rangedSoul = effectId === 'ranged-soul-siphon-spawn' ? 'siphon' : effectId === 'ranged-soul-pickup-healing' ? 'anima' : undefined
  if (rangedSoul && (weaponEffectEvidence.gameVersion !== CARD_EFFECT_GAME_VERSION
    || weaponEffectEvidence.rangedSoulTierEvidence[rangedSoul].tiers[tier - 1] !== value)) return
  const utility = isWeaponUtilityCardEffect(effectId) ? weaponUtilityEvidence.effects[effectId] : undefined
  if (utility && (weaponUtilityEvidence.gameVersion !== CARD_EFFECT_GAME_VERSION
    || utility.enchantment !== enchantmentId || !utility.categories.includes(category)
    || utility.tiers[tier - 1] !== value)) return
  return { value, tier, source, evidence: [...(index < 0 ? [] : [`${path}#/entries/${index}`]),
    ...(utility ? [`${weaponUtilitySource}#/effects/${effectId}`] : []),
    ...(rangedSoul ? [`${weaponEffectSource}#/rangedSoulTierEvidence/${rangedSoul}`] : [])] }
}

export function fixedEquipmentCardEffects(effectId: CardEffectId, category: EquipmentCategory, equipmentId: string): CardEffectFact[] {
  if (category === 'artifact') {
    if (effectId !== PUBLISHED_ARTIFACT_COOLDOWN) return []
    const row = artifactRows.get(equipmentId)
    if (!row || !isPublishedCooldownCandidate(equipmentId) || row.entry.gameVersion !== CARD_EFFECT_GAME_VERSION) return []
    const { cooldown } = row.entry
    if ((cooldown.status !== 'known' && cooldown.status !== 'reported') || !Number.isFinite(cooldown.seconds) || cooldown.seconds <= 0) return []
    return [{ value: cooldown.seconds, source: 'published', evidence: [`${artifactSource}#/entries/${row.index}/cooldown`] }]
  }
  if (category === 'armor') return armorCardEffects(effectId, equipmentId)
  if (weaponEffectEvidence.gameVersion === CARD_EFFECT_GAME_VERSION && weaponCardProfile(category, equipmentId)) {
    if (effectId === 'flat-soul-gathering') {
      const index = weaponEffectEvidence.soulGathering.findIndex(({ category: weaponCategory, id }) => weaponCategory === category && id === equipmentId)
      const row = weaponEffectEvidence.soulGathering[index]
      if (row && row.id !== 'eternal-knife') return [{ value: row.value, source: 'intrinsic',
        evidence: [`${weaponEffectSource}#/soulGathering/${index}`, row.ownership] }]
    }
    if (category === 'melee' && effectId === 'emerald-drop-bonus') {
      const index = weaponEffectEvidence.fixedProspector.findIndex(({ id }) => id === equipmentId)
      const row = weaponEffectEvidence.fixedProspector[index]
      const fact = row && enchantmentCardEffect(effectId, category, 'prospector', row.tier, 'built-in')
      if (fact) return [{ ...fact, evidence: [`${weaponEffectSource}#/fixedProspector/${index}`, row.ownershipEvidence, ...fact.evidence] }]
    }
  }
  if (isWeaponUtilityCardEffect(effectId) && weaponUtilityEvidence.gameVersion === CARD_EFFECT_GAME_VERSION
    && weaponCardProfile(category, equipmentId)) {
    const index = weaponUtilityEvidence.fixed.findIndex((row) =>
      row.effectId === effectId && row.category === category && row.id === equipmentId)
    const row = weaponUtilityEvidence.fixed[index]
    const fact = row && enchantmentCardEffect(effectId, category, weaponUtilityEvidence.effects[effectId].enchantment, row.tier, 'built-in')
    if (fact) return [{ ...fact, evidence: [`${weaponUtilitySource}#/fixed/${index}`, row.ownership, ...fact.evidence] }]
  }
  if (category !== 'melee' || eternalKnifeAudit.gameVersion !== CARD_EFFECT_GAME_VERSION) return []
  const index = eternalKnifeAudit.rows.findIndex(({ id }) => id === equipmentId)
  const row = eternalKnifeAudit.rows[index]
  if (!row) return []
  const location = `${eternalKnifeSource}#/rows/${index}`
  if (effectId === 'flat-soul-gathering' && row.intrinsicFacts.includes('+2 Soul gathering') && row.soul.publishedTotalSoulGathering === 2) {
    return [{ value: 2, source: 'intrinsic', evidence: [`${location}/soul/publishedTotalSoulGathering`] }]
  }
  const fact = enchantmentCardEffect(effectId, category, row.fixed.enchantmentId, row.fixed.tier, 'built-in')
  return fact && fact.value === row.fixed.extraPickupCount
    ? [{ ...fact, evidence: [`${location}/fixed`, ...fact.evidence] }] : []
}

export function canCompareRepeatedCardEnchant(enchantmentId: string): boolean {
  return (weaponEffectEvidence.gameVersion === CARD_EFFECT_GAME_VERSION && enchantmentId === 'prospector')
    || (weaponUtilityEvidence.gameVersion === CARD_EFFECT_GAME_VERSION && weaponUtilityEvidence.repeatable.includes(enchantmentId))
    || (armorEnchantAudit.gameVersion === CARD_EFFECT_GAME_VERSION
      && enchantmentId === 'cool-down' && armorEnchantAudit.entries.some(({ id, stackable }) => id === enchantmentId && stackable === true))
}

export function cardEquipmentIsObtainable(category: EquipmentCategory, id: string) {
  if (category === 'artifact') {
    const entry = artifactRows.get(id)?.entry ?? artifactAudit.populationDifferences.find((item) => item.id === id)
    return entry?.obtainable === true
  }
  return category !== 'armor' || armorRows.get(id)?.entry.obtainable === true
}

export function isPublishedCooldownCandidate(id: string) {
  const entry = artifactRows.get(id)?.entry
  // The existing audit documents legacy ownership/gifting for this reskin.
  return entry?.obtainable === true || (id === 'corrupted-pumpkin' && entry?.obtainability.status === 'known'
    && entry.eventExclusive && !entry.obtainable && entry.reskinOf === 'corrupted-beacon')
}

export function hasPublishedCooldownConflict(id: string) {
  return artifactRows.get(id)?.entry.cooldown.status === 'conflicting'
}

const FIXED_CARD_CANDIDATES = [
  ...artifactAudit.entries.map(({ id }) => ({ category: 'artifact' as const, id })),
  ...armorAudit.entries.map(({ id }) => ({ category: 'armor' as const, id })),
  ...meleeWeaponAudit.weapons.map(({ weaponId }) => ({ category: 'melee' as const, id: weaponId })),
  ...rangedWeaponAudit.entries.map(({ id }) => ({ category: 'ranged' as const, id })),
]

export function isArmorCardHealthCandidate(id: string): boolean {
  const row = armorRows.get(id)
  return row?.entry.obtainable === true && row.entry.gameVersion === CARD_EFFECT_GAME_VERSION
}

export function weaponCardProfile(category: EquipmentCategory, equipmentId: string) {
  if (category === 'melee') {
    const row = meleeWeaponRows.get(equipmentId)
    if (!row || meleeWeaponAudit.gameVersion !== CARD_EFFECT_GAME_VERSION) return
    return { family: row.entry.family, evidence: `${meleeWeaponSource}#/weapons/${row.index}` }
  }
  if (category !== 'ranged') return
  const row = rangedWeaponRows.get(equipmentId)
  if (!row?.entry.heroAccessible || !row.entry.obtainable || row.entry.gameVersion !== CARD_EFFECT_GAME_VERSION) return
  return { family: row.entry.family, firingMode: row.entry.firingMode, evidence: `${rangedWeaponSource}#/entries/${row.index}` }
}

export type WeaponCardDamage =
  | { readonly format: 'single'; readonly lower: number }
  | { readonly format: 'range'; readonly lower: number; readonly upper: number }

export function isWeaponCardDamageReading(damage: WeaponCardDamage): boolean {
  return Number.isSafeInteger(damage.lower) && damage.lower >= 0
    && (damage.format === 'single' || (damage.format === 'range' && Number.isSafeInteger(damage.upper) && damage.upper >= damage.lower))
}

export function equipmentCardCoverage(grants: readonly CardEffectId[]) {
  const fixed = FIXED_CARD_CANDIDATES.filter(({ category, id }) =>
    grants.some((effectId) => fixedEquipmentCardEffects(effectId, category, id).length > 0))
    .map(({ category, id }) => `${category}:${id}`).sort()
  return {
    fixed,
    observedWeaponDamage: [
      ...(grants.includes(MELEE_CARD_DAMAGE) ? meleeWeaponAudit.weapons.flatMap(({ weaponId }) =>
        weaponCardProfile('melee', weaponId) ? [`melee:${weaponId}`] : []) : []),
      ...(grants.includes(RANGED_CARD_DAMAGE) ? rangedWeaponAudit.entries.flatMap(({ id }) =>
        weaponCardProfile('ranged', id) ? [`ranged:${id}`] : []) : []),
    ].sort(),
    observedArmorHealth: grants.includes(OBSERVED_ARMOR_CARD_HEALTH) ? armorAudit.entries
      .filter(({ id }) => isArmorCardHealthCandidate(id)).map(({ id }) => `armor:${id}`).sort() : [],
    purposes: [...new Set(grants.map((id) => CARD_EFFECTS[id].purpose))],
    enchantments: [...new Set(grants.flatMap((id) => {
      const effect = CARD_EFFECTS[id]
      return 'enchantment' in effect ? [effect.enchantment.id] : []
    }))],
  }
}
