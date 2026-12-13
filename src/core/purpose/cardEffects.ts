import { CARD_EFFECT_GRANTS } from './cardEffectSupport'
import {
  CARD_EFFECTS, CARD_EFFECT_GAME_VERSION, cardEquipmentIsObtainable, enchantmentCardEffect, fixedEquipmentCardEffects,
  type CardEffectFact, type CardEffectId,
} from '../../domain/equipmentCardEffects.ts'
import { getEquipmentCatalogEntry, type EquipmentCatalogEntry } from '../../data/equipmentCatalog'
import type { EquipmentCategory, EnchantmentTier, OwnedEnchantmentSlot } from '../types'

interface CardEquipment {
  readonly category: EquipmentCategory
  readonly equipmentId: string
}

interface SeatedEnchantment {
  readonly enchantmentId: string
  readonly tier: EnchantmentTier
}

export type CardEffectCandidate = CardEquipment & (
  | { readonly kind: 'catalog' }
  | { readonly kind: 'trial'; readonly enchantment?: SeatedEnchantment }
  | {
    readonly kind: 'owned'
    readonly instanceId: string
    readonly enchantmentSlots: readonly OwnedEnchantmentSlot<string>[]
    readonly gilded?: SeatedEnchantment
  }
)

export type CardEffectResult =
  | { readonly state: 'known'; readonly value: number; readonly facts: readonly CardEffectFact[]; readonly meetsRequirement: boolean | undefined }
  | { readonly state: 'unknown' | 'unsupported'; readonly reason: 'grant' | 'no-confirmed-property' | 'version' | 'threshold' | 'equipment' }

export function cardEnchantForEquipment(effectId: CardEffectId, equipment: EquipmentCatalogEntry): string | undefined {
  const effect = CARD_EFFECTS[effectId]
  if (!('enchantment' in effect) || !effect.enchantment.categories.includes(equipment.category)) return
  if ((effectId === 'soul-pickup-healing' || effectId === 'soul-siphon-pickups') && !equipment.soulGear) return
  return effect.enchantment.id
}

export function evaluateCardEffect(
  candidate: CardEffectCandidate, request: { readonly effectId: CardEffectId; readonly gameVersion: string; readonly minimum?: number },
): CardEffectResult {
  const { effectId, gameVersion, minimum } = request
  if (gameVersion !== CARD_EFFECT_GAME_VERSION) return { state: 'unsupported', reason: 'version' }
  if (!CARD_EFFECT_GRANTS.includes(effectId)) return { state: 'unknown', reason: 'grant' }
  if (minimum !== undefined && (!Number.isFinite(minimum) || minimum < 0 || CARD_EFFECTS[effectId].unit === 'property')) return { state: 'unsupported', reason: 'threshold' }
  const equipment = getEquipmentCatalogEntry(candidate.category, candidate.equipmentId)
  if (!equipment || !cardEquipmentIsObtainable(candidate.category, candidate.equipmentId)) return { state: 'unsupported', reason: 'equipment' }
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
  return { state: 'known', value, facts, meetsRequirement: minimum === undefined ? undefined : value >= minimum }
}
