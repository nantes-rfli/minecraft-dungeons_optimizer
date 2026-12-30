import { describe, expect, it } from 'vitest'
import support from '../research/runtime/damage-trial-support.json'
import { damageCandidates, searchDamageComposition } from '../src/core/purpose/damageComposition'
import { compareDamageTrial } from '../src/core/purpose/damageTrial'
import { hasDamageTrialGrant } from '../src/core/purpose/damageTrialSupport'
import { getEquipmentCatalogEntry } from '../src/data/equipmentCatalog'
import type { InventoryGridItem } from '../src/inventory/gridPresentation'

function card(category: 'melee' | 'armor', catalogId: string, instanceId: string): InventoryGridItem {
  return {
    category, catalogId, instanceId, powerLevel: 122, rarity: 'common', isFavorite: true, gilded: false,
    enchantments: [], researchEnchantmentIds: [], enchantmentSlots: [],
    catalog: getEquipmentCatalogEntry(category, catalogId)!,
  }
}
const knife = card('melee', 'soul-knife', 'owned-knife')
const coat = card('armor', 'plate-armor', 'owned-coat')
const inventory = [knife, coat]
const confirmed = new Map(damageCandidates(inventory).map(({ item, signature }) => [item.instanceId, signature]))
const scenario = { attack: 'melee', enchanted: true, m: 7.125, increase: 3.75, order: 'bounded', current: 39, maximum: 65, directCue: true }
const context = {
  current: { weaponId: knife.instanceId, armorId: coat.instanceId }, scenario, confirmed: true,
  confirmations: confirmed, armorConfirmations: confirmed,
}
const trial = { catalogId: 'soul-knife', sharpnessTier: 0, confirmed: true }

describe('conditional primary-Lunge trial', () => {
  it('matches every reviewed identity and tier with the existing hit model under the same conditions', () => {
    const before = searchDamageComposition(damageCandidates(inventory), scenario, true, confirmed, confirmed, new Map())
    if (before.status !== 'evaluated') throw new Error(before.reason)
    const saved = JSON.stringify(inventory)
    for (const catalogId of ['soul-knife', 'eternal-knife', 'truthseeker']) for (const tier of [0, 1, 2, 3] as const) {
      const fixture: InventoryGridItem = { ...card('melee', catalogId, 'separate-owned-fixture'),
        enchantmentSlots: tier === 0 ? [] : [{ candidates: ['sharpness'], selected: { enchantmentId: 'sharpness', tier } }] }
      const candidates = damageCandidates([fixture, coat])
      const signatures = new Map(candidates.map(({ item, signature }) => [item.instanceId, signature]))
      const expected = searchDamageComposition(candidates, scenario, true, signatures, signatures, new Map())
      if (expected.status !== 'evaluated' || !expected.results[0]) throw new Error('The reference pair could not be evaluated')
      const result = compareDamageTrial(inventory, { ...trial, catalogId, sharpnessTier: tier }, context)
      expect(result).toMatchObject({ status: 'compared', current: before.results[0], trial: {
        id: catalogId, raw: expected.results[0].raw[0], hud: expected.results[0].hud?.[0],
      } })
    }
    expect(JSON.stringify(inventory)).toBe(saved)
  })

  it('holds incomplete or unsupported candidate assumptions and Truthseeker without target Health', () => {
    for (const input of [null, {}, { ...trial, confirmed: false }, { ...trial, confirmed: 1 },
      { ...trial, sharpnessTier: -0 }, { ...trial, sharpnessTier: 4 }, { ...trial, gilded: false },
      { ...trial, catalogId: 'sword' }, { ...trial, sharpnessTier: undefined }]) {
      expect(compareDamageTrial(inventory, input, context)).toEqual({ status: 'held' })
    }
    expect(compareDamageTrial(inventory, { ...trial, catalogId: 'truthseeker' }, {
      ...context, scenario: { ...scenario, current: undefined, maximum: undefined },
    })).toEqual({ status: 'held' })
  })

  it('requires original identity and confirmation, and never substitutes for fixed equipment', () => {
    for (const config of [{ ...context, confirmed: false }, { ...context, confirmations: new Map() },
      { ...context, armorConfirmations: new Map() }, { ...context, required: { weaponId: knife.instanceId } },
      { ...context, required: { armorId: 'another-armor' } },
      { ...context, scenario: { ...scenario, attack: 'ranged' } }]) {
      expect(compareDamageTrial(inventory, trial, config)).toEqual({ status: 'held' })
    }
    expect(compareDamageTrial([knife, { ...coat, powerLevel: 123 }], trial, context)).toEqual({ status: 'held' })
    expect(compareDamageTrial([knife, coat, { ...knife }], trial, context)).toEqual({ status: 'held' })
    expect(compareDamageTrial(inventory, trial, { ...context, required: { armorId: coat.instanceId } })).toMatchObject({ status: 'compared' })
  })

  it('binds this consumer to its reviewed surface, identity set and parent claims', () => {
    expect(hasDamageTrialGrant(support)).toBe(true)
    for (const manifest of [null, undefined, { ...support, claims: support.claims.slice(1) },
      { ...support, equipmentIds: [...support.equipmentIds, 'sword'] }, { ...support, surface: '/model/evidence/details' }]) {
      expect(hasDamageTrialGrant(manifest)).toBe(false)
    }
  })
})
