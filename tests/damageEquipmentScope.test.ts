import { describe, expect, it } from 'vitest'
import { damageCandidates, searchDamageComposition } from '../src/core/purpose/damageComposition'
import { excludeDamageEquipment, resolveDamageEquipmentScope } from '../src/core/purpose/damageEquipmentScope'
import { getEquipmentCatalogEntry } from '../src/data/equipmentCatalog'
import type { InventoryGridItem } from '../src/inventory/gridPresentation'

function card(category: 'melee' | 'ranged' | 'armor', catalogId: string, instanceId: string): InventoryGridItem {
  return {
    category, catalogId, instanceId, powerLevel: 107, rarity: 'common', isFavorite: true, gilded: false,
    enchantments: [], researchEnchantmentIds: [], enchantmentSlots: [],
    catalog: getEquipmentCatalogEntry(category, catalogId)!,
  }
}

const knife = card('melee', 'soul-knife', 'knife')
const other: InventoryGridItem = {
  ...card('melee', 'eternal-knife', 'other'),
  enchantmentSlots: [{ candidates: ['sharpness'], selected: { enchantmentId: 'sharpness', tier: 3 } }],
}
const coat = card('armor', 'plate-armor', 'coat')
const second = card('armor', 'plate-armor', 'second')
const bow = card('ranged', 'bow', 'bow')
const items = [other, coat, bow, knife, second]
const candidates = damageCandidates(items)
const confirmed = new Map(candidates.map(({ item, signature }) => [item.instanceId, signature]))
const scenario = { attack: 'melee', enchanted: false, m: 6, increase: 5, order: 'bounded', directCue: true }

describe('optional required damage equipment', () => {
  it('keeps the original order without a requirement and narrows only the chosen slot', () => {
    expect(resolveDamageEquipmentScope(candidates, 'melee').candidates).toBe(candidates)
    const weapon = resolveDamageEquipmentScope(candidates, 'melee', { weaponId: knife.instanceId })
    expect(weapon.candidates?.map(({ item }) => item)).toEqual([coat, bow, knife, second])
    const armor = resolveDamageEquipmentScope(candidates, 'melee', { armorId: second.instanceId })
    expect(armor.candidates?.map(({ item }) => item)).toEqual([other, bow, knife, second])
    expect(resolveDamageEquipmentScope(candidates, 'ranged', { weaponId: bow.instanceId }).weapon?.item).toBe(bow)
  })

  it('evaluates the same single-hit values within the specified scope', () => {
    const pair = resolveDamageEquipmentScope(candidates, 'melee', { weaponId: knife.instanceId, armorId: second.instanceId })
    const all = searchDamageComposition(candidates, scenario, true, confirmed, confirmed, new Map())
    const fixed = searchDamageComposition(pair.candidates!, scenario, true, confirmed, confirmed, new Map())
    if (all.status !== 'evaluated' || fixed.status !== 'evaluated') throw new Error('Expected evaluated comparisons')
    expect(all.legalCount).toBe(4n)
    expect(fixed.legalCount).toBe(1n)
    const original = all.results.find(({ items }) => items[0].item === knife && items[1].item === second)
    expect(original).toBeDefined()
    expect(fixed.results).toEqual([{ ...original, recommended: true }])
    expect(original?.recommended).toBe(false)
  })

  it('does not use another candidate when an exact requirement is missing, ambiguous or unconfirmed', () => {
    const pair = { weaponId: knife.instanceId, armorId: second.instanceId }
    expect(resolveDamageEquipmentScope(candidates, 'melee', { ...pair, weaponId: 'missing' }).candidates).toBeUndefined()
    expect(resolveDamageEquipmentScope(candidates, 'melee', { ...pair, weaponId: bow.instanceId }).candidates).toBeUndefined()
    expect(resolveDamageEquipmentScope(candidates, 'melee', { ...pair, armorId: coat.instanceId }).armor?.item).toBe(coat)
    const duplicate = damageCandidates([...items, { ...coat, instanceId: knife.instanceId }])
    expect(resolveDamageEquipmentScope(duplicate, 'melee', pair).candidates).toBeUndefined()
    const unknownGold = damageCandidates(items.map((item) => item === knife ? { ...knife, gilded: true } : item))
    expect(resolveDamageEquipmentScope(unknownGold, 'melee', pair).candidates).toBeUndefined()
    const scoped = resolveDamageEquipmentScope(candidates, 'melee', pair)
    const withoutKnife = new Map(confirmed)
    withoutKnife.delete(knife.instanceId)
    const result = searchDamageComposition(scoped.candidates!, scenario, true, withoutKnife, confirmed, new Map())
    expect(result).toMatchObject({ status: 'evaluated', legalCount: 1n, evaluatedCount: 0n, heldCount: 1n, results: [] })
  })
})

describe('simultaneous damage equipment exclusions', () => {
  it('retains a tied comparison after excluding one, then finds the lower remaining pair after excluding both', () => {
    const same = { ...other, instanceId: 'same' }
    const full = damageCandidates([other, same, knife, coat])
    const attested = new Map(full.map(({ item, signature }) => [item.instanceId, signature]))
    const evaluate = (input: readonly (typeof full)[number][]) => {
      const result = searchDamageComposition(input, scenario, true, attested, attested, new Map())
      if (result.status !== 'evaluated') throw new Error(result.reason)
      return result
    }
    const baseline = evaluate(full)
    const one = evaluate(excludeDamageEquipment(full, 'melee', new Set([other.instanceId]))!)
    const both = evaluate(excludeDamageEquipment(full, 'melee', new Set([other.instanceId, same.instanceId]))!)
    expect(baseline.results[0]?.raw).toEqual(one.results[0]?.raw)
    expect(one.results[0]?.items[0].item).toBe(same)
    expect(both.results[0]?.items[0].item).toBe(knife)
    expect(both.results[0]!.raw[1]).toBeLessThan(baseline.results[0]!.raw[0])
    expect(baseline.legalCount).toBe(3n)
    expect(both.legalCount).toBe(1n)
    expect(full).toHaveLength(4)
  })

  it('refuses ambiguous or foreign exclusions and never reintroduces a fixed companion', () => {
    expect(excludeDamageEquipment(candidates, 'melee', new Set())).toBe(candidates)
    expect(excludeDamageEquipment(candidates, 'melee', new Set(['missing']))).toBeUndefined()
    expect(excludeDamageEquipment(candidates, 'melee', new Set([bow.instanceId]))).toBeUndefined()
    const ambiguous = [{ ...candidates[0]! }, ...candidates]
    expect(excludeDamageEquipment(ambiguous, 'melee', new Set([other.instanceId, second.instanceId]))).toBeUndefined()
    const fixed = resolveDamageEquipmentScope(candidates, 'melee', { armorId: coat.instanceId })
    const noArmor = excludeDamageEquipment(fixed.candidates!, 'melee', new Set([coat.instanceId]))
    expect(noArmor?.some(({ item }) => item.category === 'armor')).toBe(false)
    expect(searchDamageComposition(noArmor!, scenario, true, confirmed, confirmed, new Map()))
      .toMatchObject({ status: 'evaluated', legalCount: 0n, evaluatedCount: 0n, results: [] })
  })
})
