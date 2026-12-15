import { describe, expect, it } from 'vitest'
import { CARD_EFFECT_GRANTS } from '../src/core/purpose/cardEffectSupport'
import { evaluateInventoryPurpose, knownPurposeFacts, type InventoryCardCandidate } from '../src/core/purpose/inventoryPurpose'

const grants = CARD_EFFECT_GRANTS
type Selected = NonNullable<InventoryCardCandidate['enchantmentSlots'][number]['selected']>
const prospector = (tier: Selected['tier']): Selected => ({ enchantmentId: 'prospector', tier })
function equipped(instanceId: string, equipmentId: string, selected: readonly Selected[] = [],
  category: InventoryCardCandidate['category'] = 'melee'): InventoryCardCandidate {
  return { kind: 'owned', instanceId, equipmentId, powerLevel: 240, category,
    enchantmentSlots: selected.map((entry) => ({ candidates: [entry.enchantmentId], selected: entry })) }
}

describe('inventory purpose evaluation', () => {
  it('discovers fixed, selected and gilded effects without selecting an individual item', () => {
    const picked = equipped('pick', 'diamond-pickaxe')
    const higher = equipped('axe', 'double-axe', [prospector(3)])
    const gilded = { ...equipped('gilded', 'pickaxe'), gilded: prospector(2) }
    const result = evaluateInventoryPurpose([picked, higher, gilded], 'emeralds', grants)
    expect(result).toMatchObject({ totalPairs: 3, checkedPairs: 3, comparablePairs: 3 })
    expect(result.items.map(({ comparison }) => comparison.dominatedBy)).toEqual(['axe', undefined, 'axe'])
    expect(result.items.map(({ readings }) => knownPurposeFacts(readings).map(({ fact }) => fact.source)))
      .toEqual([['built-in'], ['selected'], ['gilded']])
  })

  it('preserves tradeoffs and does not compare a missing axis as a zero', () => {
    const armor = (instanceId: string, gear: string, emeraldTier: Selected['tier'], explorerTier?: Selected['tier']) =>
      equipped(instanceId, gear, [prospector(emeraldTier), ...(explorerTier
        ? [{ enchantmentId: 'lucky-explorer', tier: explorerTier }] : [])], 'armor')
    const a = armor('a', 'hunter-s-armor', 3, 1)
    const b = armor('b', 'hunter-s-armor', 1, 3)
    const c = armor('c', 'hunter-s-armor', 3)
    const result = evaluateInventoryPurpose([a, b, c], 'emeralds', grants)
    expect(result).toMatchObject({ totalPairs: 1, checkedPairs: 1, comparablePairs: 1 })
    expect(result.items.map(({ comparison }) => comparison.tradeoffs)).toEqual([1, 1, 0])
    expect(result.items.every(({ comparison }) => !comparison.dominatedBy)).toBe(true)
    expect(result.items[2]?.readings).toContainEqual({
      effectId: 'exploration-emeralds', result: { state: 'unknown', reason: 'no-confirmed-property' },
    })
  })

  it('holds unknown normal and gilded seats while preserving confirmed facts', () => {
    const a = equipped('a', 'pickaxe', [prospector(2)])
    const unknown = { ...a, unrecordedEnchantments: true }
    const empty = { ...a, instanceId: 'empty', enchantmentSlots: [...a.enchantmentSlots, { candidates: ['prospector'] }] }
    const result = evaluateInventoryPurpose([unknown, empty, equipped('b', 'diamond-pickaxe')], 'emeralds', grants)
    for (const entry of result.items.slice(0, 2)) {
      expect(entry.known).toEqual([])
      expect(entry.readings[0]?.result).toMatchObject({ state: 'unknown', reason: 'enchant-slots-unconfirmed' })
      expect(knownPurposeFacts(entry.readings)[0]?.fact.value).toBe(200)
    }
    expect(result.totalPairs).toBe(0)
  })

  it('does not compare ranged firing families, missing observations, or overlapping printed ranges', () => {
    const bow = equipped('bow', 'bow', [], 'ranged')
    const addObservation = (candidate: InventoryCardCandidate, lower: number, upper: number) => ({
      ...candidate, weaponDamageObservation: { equipmentId: candidate.equipmentId,
        reading: { format: 'range' as const, lower, upper }, owned: { instanceId: candidate.instanceId, powerLevel: 240 } },
    })
    const ranged = evaluateInventoryPurpose([
      addObservation(bow, 30, 50),
      addObservation({ ...bow, instanceId: 'other-bow' }, 40, 60),
      addObservation(equipped('crossbow', 'crossbow', [], 'ranged'), 70, 100),
      { ...bow, instanceId: 'missing' },
    ], 'weapon-damage', grants)
    expect(ranged).toMatchObject({ totalPairs: 1, checkedPairs: 1, comparablePairs: 0 })
    expect(ranged.items[3]?.readings[0]?.result).toMatchObject({ state: 'unknown', reason: 'damage-observation-missing' })
  })

  it('evaluates four damage indicators without adding a bonus to the card display', () => {
    const withStats = (id: string, lower: number, tier: Selected['tier']) => {
      const item = equipped(id, 'double-axe', [
        { enchantmentId: 'sharpness', tier }, { enchantmentId: 'critical-hit', tier }, { enchantmentId: 'unchanting', tier },
      ])
      return { ...item, weaponDamageObservation: { equipmentId: 'double-axe', reading: { format: 'single' as const, lower },
        owned: { instanceId: id, powerLevel: 240 } } }
    }
    const a = withStats('a', 400, 2)
    const b = withStats('b', 200, 1)
    const result = evaluateInventoryPurpose([a, b], 'weapon-damage', grants)
    expect(result.items[1]?.comparison.dominatedBy).toBe('a')
    expect(knownPurposeFacts(result.items[0]!.readings).map(({ fact }) => fact.value)).toEqual([400, 21, 15, 75])
  })

  it('binds observations to the individual and reports a genuine zero', () => {
    const armor = equipped('armor', 'highland-armor', [], 'armor')
    const healthObservation = { armorId: armor.equipmentId, hitPoints: 0, owned: { instanceId: 'armor', powerLevel: 240 } }
    const matching = evaluateInventoryPurpose([{ ...armor, healthObservation }], 'defense', grants)
    expect(matching.items[0]?.readings[0]?.result).toMatchObject({ state: 'known', value: 0 })
    const stale = evaluateInventoryPurpose([{ ...armor, powerLevel: 241, healthObservation }], 'defense', grants)
    expect(stale.items[0]?.readings[0]?.result).toMatchObject({ state: 'unknown', reason: 'health-observation-mismatch' })
  })

  it('keeps unrelated card input out of the comparison scope', () => {
    const weapon = equipped('a', 'pickaxe', [prospector(3)])
    const withReading = { ...weapon, weaponDamageObservation: { equipmentId: weapon.equipmentId,
      reading: { format: 'single' as const, lower: 5 }, owned: { instanceId: 'a', powerLevel: 240 } } }
    const result = evaluateInventoryPurpose([withReading, equipped('b', 'pickaxe', [prospector(2)])], 'emeralds', grants)
    expect(result.items[1]?.comparison.dominatedBy).toBe('a')
  })

  it('preserves separate facts while blocking a malformed trial profile', () => {
    const inventory = [equipped('owned', 'pickaxe', [{ enchantmentId: 'sharpness', tier: 2 }])]
    const trial = { kind: 'trial', category: 'melee', equipmentId: 'pickaxe', enchantments: [
      { enchantmentId: 'sharpness', tier: 3 }, { enchantmentId: 'critical-hit', tier: 3 }, { enchantmentId: 'critical-hit', tier: 3 },
    ] } as const
    const result = evaluateInventoryPurpose(inventory, 'weapon-damage', grants, trial)
    expect(result.trial?.comparison.checked).toBe(0)
    expect(result.trial?.improvesFrontier).toBeUndefined()
    expect(knownPurposeFacts(result.trial?.readings ?? []).map(({ effectId }) => effectId))
      .toEqual(['sharpness-melee-damage-bonus'])
  })

  it('withholds trial improvements when an invalid seat belongs to a different purpose', () => {
    const owned = equipped('owned', 'pickaxe', [prospector(2)])
    const trial = { kind: 'trial', category: 'melee', equipmentId: 'pickaxe', enchantments: [
      prospector(3), { enchantmentId: 'critical-hit', tier: 3 }, { enchantmentId: 'critical-hit', tier: 3 },
    ] } as const
    const result = evaluateInventoryPurpose([owned], 'emeralds', grants, trial)
    expect(result.trial).toMatchObject({ comparisonWithheld: true, comparison: { checked: 0, comparable: 0 } })
    expect(result.trial?.improvesFrontier).toBeUndefined()
  })

  it('keeps trial what-if separate, compares against the owned frontier, and reports incomplete pair search', () => {
    const inventory = [equipped('a', 'diamond-pickaxe'), equipped('b', 'pickaxe', [prospector(2)])]
    const trial = { kind: 'trial', category: 'melee', equipmentId: 'pickaxe', enchantments: [prospector(3)] } as const
    const checked = evaluateInventoryPurpose(inventory, 'emeralds', grants, trial)
    expect(checked.items.map(({ item }) => item.instanceId)).toEqual(['a', 'b'])
    expect(checked.trial).toMatchObject({ improvesFrontier: 'b', comparison: { comparable: 2, betterThan: 'a' } })
    const limited = evaluateInventoryPurpose(inventory, 'emeralds', grants, trial, 0)
    expect(limited).toMatchObject({ totalPairs: 1, checkedPairs: 0 })
    expect(limited.trial?.improvesFrontier).toBeUndefined()
    expect(limited.trial?.comparison.betterThan).toBe('a')
    expect(evaluateInventoryPurpose(inventory, 'emeralds', [], trial).items.every(({ readings }) => !readings.length)).toBe(true)
  })

  it('provides known cooldown references without comparing unrelated Artifact effects', () => {
    const entries = [equipped('boots', 'boots-of-swiftness', [], 'artifact'),
      equipped('pumpkin', 'corrupted-pumpkin', [], 'artifact')]
    const result = evaluateInventoryPurpose(entries, 'artifact-timing', grants)
    expect(result.items.every(({ known }) => known.includes('published-artifact-cooldown'))).toBe(true)
    expect(result.comparablePairs).toBe(0)
  })
})
