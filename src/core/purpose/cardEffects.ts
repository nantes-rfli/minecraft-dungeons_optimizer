import { CARD_EFFECT_GRANTS } from './cardEffectSupport'
import {
  ARMOR_CARD_HEALTH_EVIDENCE, CARD_EFFECTS, CARD_EFFECT_GAME_VERSION, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, cardEquipmentIsObtainable, enchantmentCardEffect,
  fixedEquipmentCardEffects, hasPublishedCooldownConflict, isArmorCardHealthCandidate, isPublishedCooldownCandidate,
  type CardEffectFact, type CardEffectId,
} from '../../domain/equipmentCardEffects.ts'
import { getEquipmentCatalogEntry, type EquipmentCatalogEntry } from '../../data/equipmentCatalog'
import type { EquipmentCategory, EnchantmentTier, OwnedEnchantmentSlot } from '../types'

interface CardEquipment {
  readonly category: EquipmentCategory
  readonly equipmentId: string
}

interface ArmorCardHealthObservation {
  readonly armorId: string
  readonly hitPoints: number
  readonly owned?: { readonly instanceId: string; readonly powerLevel: number }
}

interface SeatedEnchantment {
  readonly enchantmentId: string
  readonly tier: EnchantmentTier
}

export type CardEffectCandidate = CardEquipment & (
  | { readonly kind: 'catalog' }
  | { readonly kind: 'trial'; readonly enchantment?: SeatedEnchantment; readonly healthObservation?: ArmorCardHealthObservation }
  | {
    readonly kind: 'owned'
    readonly instanceId: string
    readonly powerLevel?: number
    readonly healthObservation?: ArmorCardHealthObservation
    readonly enchantmentSlots: readonly OwnedEnchantmentSlot<string>[]
    readonly gilded?: SeatedEnchantment
  }
)

export type CardEffectResult =
  | { readonly state: 'known'; readonly value: number; readonly facts: readonly CardEffectFact[]; readonly meetsRequirement: boolean | undefined }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: 'grant' | 'no-confirmed-property' | 'health-observation-missing' | 'health-observation-mismatch' | 'health-observation-invalid' | 'conflicting-source' | 'version' | 'threshold' | 'equipment' }

export function cardEnchantForEquipment(effectId: CardEffectId, equipment: EquipmentCatalogEntry): string | undefined {
  const effect = CARD_EFFECTS[effectId]
  if (!('enchantment' in effect) || !effect.enchantment.categories.includes(equipment.category)) return
  if ((effectId === 'soul-pickup-healing' || effectId === 'soul-siphon-pickups') && !equipment.soulGear) return
  return effect.enchantment.id
}

export function evaluateCardEffect(
  candidate: CardEffectCandidate, request: { readonly effectId: CardEffectId; readonly gameVersion: string; readonly minimum?: number; readonly maximum?: number },
): CardEffectResult {
  const { effectId, gameVersion, minimum, maximum } = request
  if (gameVersion !== CARD_EFFECT_GAME_VERSION) return { state: 'unsupported', reason: 'version' }
  if (!CARD_EFFECT_GRANTS.includes(effectId)) return { state: 'unknown', reason: 'grant' }
  const cooldown = effectId === PUBLISHED_ARTIFACT_COOLDOWN
  const threshold = cooldown ? maximum : minimum
  const mismatchedThreshold = cooldown ? minimum : maximum
  if (mismatchedThreshold !== undefined || (threshold !== undefined
    && (!Number.isFinite(threshold) || threshold < 0 || CARD_EFFECTS[effectId].unit === 'property'))) {
    return { state: 'unsupported', reason: 'threshold' }
  }
  const equipment = getEquipmentCatalogEntry(candidate.category, candidate.equipmentId)
  const { category, equipmentId, kind } = candidate
  const eligibleExistingArtifact = cooldown && category === 'artifact' && kind === 'owned' && isPublishedCooldownCandidate(equipmentId)
  if (!equipment || (cooldown && category !== 'artifact')
    || (!eligibleExistingArtifact && !cardEquipmentIsObtainable(category, equipmentId))) return { state: 'unsupported', reason: 'equipment' }
  if (effectId === OBSERVED_ARMOR_CARD_HEALTH) {
    if (category !== 'armor' || !isArmorCardHealthCandidate(equipmentId)) return { state: 'unsupported', reason: 'equipment' }
    const observation = kind === 'catalog' ? undefined : candidate.healthObservation
    if (!observation) return { state: 'unknown', reason: 'health-observation-missing' }
    const binding = observation.owned
    if (observation.armorId !== equipmentId || (kind === 'owned'
      ? !binding || binding.instanceId !== candidate.instanceId || binding.powerLevel !== candidate.powerLevel
        || !Number.isInteger(binding.powerLevel) || binding.powerLevel < 1
      : binding !== undefined)) return { state: 'unknown', reason: 'health-observation-mismatch' }
    const value = observation.hitPoints
    if (!Number.isFinite(value) || value < 0) return { state: 'unsupported', reason: 'health-observation-invalid' }
    return {
      state: 'known', value, meetsRequirement: minimum === undefined ? undefined : value >= minimum,
      facts: [{ value, source: 'observation', evidence: [`${ARMOR_CARD_HEALTH_EVIDENCE}#/runtimePolicy`] }],
    }
  }
  if (cooldown && hasPublishedCooldownConflict(equipmentId)) return { state: 'unknown', reason: 'conflicting-source' }
  const facts = fixedEquipmentCardEffects(effectId, candidate.category, candidate.equipmentId)
  const applicableEnchant = cardEnchantForEquipment(effectId, equipment)
  const add = (enchantment: { readonly enchantmentId: string; readonly tier?: number }, source: 'selected' | 'gilded' | 'trial') => {
    if (enchantment.tier === undefined || enchantment.enchantmentId !== applicableEnchant) return
    const fact = enchantmentCardEffect(effectId, candidate.category, enchantment.enchantmentId, enchantment.tier, source)
    if (fact) facts.push(fact)
  }
  if (candidate.kind === 'owned') {
    for (const { selected, candidates } of candidate.enchantmentSlots) {
      if (selected && candidates.includes(selected.enchantmentId)) add(selected, 'selected')
    }
    if (candidate.gilded) add(candidate.gilded, 'gilded')
  }
  if (candidate.kind === 'trial' && candidate.enchantment) add(candidate.enchantment, 'trial')
  if (!facts.length) return { state: 'unknown', reason: 'no-confirmed-property' }
  const value = Math.max(...facts.map((fact) => fact.value))
  const meetsRequirement = threshold === undefined ? undefined : cooldown ? value <= threshold : value >= threshold
  return { state: 'known', value, facts, meetsRequirement }
}
