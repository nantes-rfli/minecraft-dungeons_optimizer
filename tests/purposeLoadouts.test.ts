import { describe, expect, it } from 'vitest'
import { INVENTORY_PURPOSE_EFFECTS } from '../src/core/purpose/inventoryPurposeSupport'
import type { InventoryCardCandidate } from '../src/core/purpose/inventoryPurpose'
import { findPurposeLoadouts } from '../src/core/purpose/purposeLoadouts'

const effects = INVENTORY_PURPOSE_EFFECTS
function owned(instanceId: string, category: InventoryCardCandidate['category'], equipmentId: string,
  enchantmentSlots: InventoryCardCandidate['enchantmentSlots'] = []): InventoryCardCandidate {
  return { kind: 'owned', instanceId, category, equipmentId, powerLevel: 250, enchantmentSlots }
}
const prospector = (tier: 1 | 2 | 3) => ({
  candidates: ['prospector'], selected: { enchantmentId: 'prospector', tier },
})
const bow = owned('bow', 'ranged', 'bow')
const armor = owned('armor', 'armor', 'highland-armor')
const fixed = owned('fixed', 'melee', 'diamond-pickaxe')
const better = owned('better', 'melee', 'pickaxe', [prospector(2)])
const artifactA = owned('artifact-a', 'artifact', 'boots-of-swiftness')
const artifactB = owned('artifact-b', 'artifact', 'boots-of-swiftness')
const artifactC = owned('artifact-c', 'artifact', 'death-cap-mushroom')

describe('purpose loadouts', () => {
  it('counts distinct same-type artifact alternatives without equipping two copies of a type', () => {
    const result = findPurposeLoadouts([fixed, better, bow, armor, artifactA, artifactB, artifactC], 'emeralds', effects, 2)
    expect(result).toMatchObject({ legalCount: 4n, candidateCount: 2n, noConfirmedIndicatorCount: 0n })
    expect(result.examples).toHaveLength(2)
    expect(result.memberships.has('fixed')).toBe(false)
    expect(result.memberships.has('better')).toBe(true)
    expect(result.memberships.has('bow')).toBe(true)
    expect(result.memberships.has('artifact-b')).toBe(true)
    for (const { equipment } of result.examples) {
      expect(equipment.slice(0, 3).map(({ item }) => item.instanceId)).toEqual(['better', 'bow', 'armor'])
      const artifactTypes = equipment.slice(3).map(({ item }) => item.equipmentId)
      expect(new Set(artifactTypes).size).toBe(2)
      expect(artifactTypes).toContain('death-cap-mushroom')
    }
  })

  it('does not invent a complete or evaluable build when a slot or indicator is missing', () => {
    expect(findPurposeLoadouts([fixed, bow], 'emeralds', effects, 0))
      .toMatchObject({ legalCount: 0n, candidateCount: 0n, unavailable: ['armor'] })
    expect(findPurposeLoadouts([fixed, bow, armor], 'consumables', effects, 0))
      .toMatchObject({ legalCount: 1n, candidateCount: 0n, noConfirmedIndicatorCount: 1n, examples: [] })
    expect(findPurposeLoadouts([fixed, bow, armor, artifactA, artifactB], 'emeralds', effects, 2))
      .toMatchObject({ legalCount: 0n, candidateCount: 0n, examples: [] })
    expect(findPurposeLoadouts([better, bow, armor], 'emeralds', [], 0).memberships.size).toBe(0)
  })

  it('counts a genuinely confirmed zero as an evaluated indicator', () => {
    const healthObservation = { armorId: armor.equipmentId, hitPoints: 0, owned: { instanceId: armor.instanceId, powerLevel: 250 } }
    const result = findPurposeLoadouts([fixed, bow, { ...armor, healthObservation }], 'defense', effects, 0)
    expect(result).toMatchObject({ legalCount: 1n, candidateCount: 1n, noConfirmedIndicatorCount: 0n })
    expect(result.memberships.get(armor.instanceId)?.equipment[2]?.readings[0]?.result)
      .toMatchObject({ state: 'known', value: 0 })
  })

  it('keeps an unselected slot unequipped and rejects illegal or unconfirmed assigned seats', () => {
    const unselected = owned('unselected', 'melee', 'pickaxe', [{ candidates: ['prospector'] }])
    const fixedDuplicate = owned('duplicate-fixed', 'melee', 'diamond-pickaxe', [prospector(3)])
    const wrongCategory = { ...bow, instanceId: 'wrong-category',
      gilded: { enchantmentId: 'guarding-strike', tier: 3 } } as const
    const unresolved = { ...better, instanceId: 'ambiguous', unrecordedEnchantments: true } as const
    const result = findPurposeLoadouts([fixed, unselected, fixedDuplicate, bow, wrongCategory, armor, unresolved], 'emeralds', effects, 0)
    expect(result.legalCount).toBe(2n)
    expect(result.candidateCount).toBe(1n)
    expect(result.memberships.has('unselected')).toBe(false)
    expect(result.excluded).toEqual([
      { id: 'duplicate-fixed', reason: 'seats' }, { id: 'wrong-category', reason: 'seats' }, { id: 'ambiguous', reason: 'seats' },
    ])
  })

  it('uses canonical IDs for eligible stored aliases and rejects aliases of fixed or duplicate seats', () => {
    const slot = (enchantmentId: string) => ({ candidates: [enchantmentId], selected: { enchantmentId, tier: 3 as const } })
    const strong = owned('alias', 'melee', 'pickaxe', [slot('Prospector')])
    const duplicate = owned('fixed-alias', 'melee', 'diamond-pickaxe', [slot('Prospector')])
    const repeated = owned('mixed-alias', 'melee', 'pickaxe', [slot('guarding-strike'), slot('Guarding Strike')])
    const result = findPurposeLoadouts([fixed, strong, duplicate, repeated, bow, armor], 'emeralds', effects, 0)
    expect(result.excluded).toEqual([{ id: 'fixed-alias', reason: 'seats' }, { id: 'mixed-alias', reason: 'seats' }])
    expect(result.memberships.has('alias')).toBe(true)
    expect(result.memberships.has('fixed')).toBe(false)
    expect(strong.enchantmentSlots[0]?.selected?.enchantmentId).toBe('Prospector')
  })

  it('qualifies a new drop only as a same-slot improvement with actual legal companions', () => {
    const trial = { kind: 'trial', category: 'melee', equipmentId: 'pickaxe', enchantments: [prospector(3).selected] } as const
    const inventory = [fixed, better, bow, armor, artifactC]
    const result = findPurposeLoadouts(inventory, 'emeralds', effects, 1, trial)
    expect(result.trial).toMatchObject({ state: 'witness', replaces: 'better' })
    const replacement = result.trial
    expect(replacement?.state === 'witness' && replacement.companions.map(({ item }) => item.instanceId)).toEqual(['bow', 'armor', 'artifact-c'])
    expect(findPurposeLoadouts([fixed, better, bow], 'emeralds', effects, 0, trial).trial)
      .toMatchObject({ state: 'held', reason: 'companions' })
  })

  it('uses published artifact times as individual references without ranking artifact types', () => {
    const result = findPurposeLoadouts([fixed, bow, armor, artifactA, artifactC], 'artifact-timing', effects, 1)
    expect(result).toMatchObject({ legalCount: 2n, candidateCount: 2n, noConfirmedIndicatorCount: 0n })
    expect(result.memberships.has('artifact-a')).toBe(true)
    expect(result.memberships.has('artifact-c')).toBe(true)
  })
})
