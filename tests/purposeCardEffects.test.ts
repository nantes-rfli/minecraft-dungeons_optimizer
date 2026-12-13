import { describe, expect, it } from 'vitest'
import { evaluateCardEffect } from '../src/core/purpose/cardEffects'
import { CARD_EFFECT_GRANTS } from '../src/core/purpose/cardEffectSupport'
import { CARD_EFFECT_GAME_VERSION, MELEE_CARD_DAMAGE, RANGED_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, equipmentCardCoverage } from '../src/domain/equipmentCardEffects'

const gameVersion = CARD_EFFECT_GAME_VERSION

describe('equipment card purpose', () => {
  it('compares the maximum confirmed single value and preserves every separate source', () => {
    const result = evaluateCardEffect({
      kind: 'owned', instanceId: 'owned', category: 'armor', equipmentId: 'emerald-gear',
      enchantmentSlots: [{ candidates: ['prospector'], selected: { enchantmentId: 'prospector', tier: 2 } }],
      gilded: { enchantmentId: 'prospector', tier: 1 },
    }, { effectId: 'emerald-drop-bonus', gameVersion, minimum: 250 })
    expect(result).toMatchObject({ state: 'known', value: 200, meetsRequirement: false,
      facts: [{ source: 'selected', value: 200 }, { source: 'gilded', value: 100 }] })
  })

  it('keeps fixed and selectable Soul properties bound to the exact supported candidate', () => {
    const request = { gameVersion, effectId: 'soul-siphon-pickups' as const }
    expect(evaluateCardEffect({ kind: 'catalog', category: 'melee', equipmentId: 'eternal-knife' }, request))
      .toMatchObject({ state: 'known', value: 1, facts: [{ source: 'built-in', tier: 1 }] })
    expect(evaluateCardEffect({
      kind: 'trial', category: 'melee', equipmentId: 'pickaxe', enchantment: { enchantmentId: 'soul-siphon', tier: 3 },
    }, request)).toEqual({ state: 'unknown', reason: 'no-confirmed-property' })
    expect(evaluateCardEffect({
      kind: 'trial', category: 'melee', equipmentId: 'missing-id', enchantment: { enchantmentId: 'soul-siphon', tier: 3 },
    }, request)).toEqual({ state: 'unsupported', reason: 'equipment' })
  })

  it('does not produce a value for an uninterpreted tier or fail a supported zero threshold', () => {
    const candidate = { kind: 'trial', category: 'armor', equipmentId: 'emerald-gear' } as const
    const request = { gameVersion, effectId: 'enchant-artifact-cooldown', minimum: 0 } as const
    expect(evaluateCardEffect({ ...candidate, enchantment: { enchantmentId: 'cool-down', tier: 3 } }, request))
      .toEqual({ state: 'unknown', reason: 'no-confirmed-property' })
    expect(evaluateCardEffect({ ...candidate, enchantment: { enchantmentId: 'cool-down', tier: 2 } }, request))
      .toMatchObject({ state: 'known', value: 29, meetsRequirement: true })
    expect(evaluateCardEffect(candidate, { ...request, gameVersion: '1.0' })).toMatchObject({ state: 'unsupported', reason: 'version' })
    expect(evaluateCardEffect(candidate, { ...request, minimum: Infinity })).toMatchObject({ state: 'unsupported', reason: 'threshold' })
  })

  it('compares the published Artifact base cooldown with one shared upper bound', () => {
    const request = { gameVersion, effectId: PUBLISHED_ARTIFACT_COOLDOWN, maximum: 5 } as const
    expect(evaluateCardEffect({ kind: 'trial', category: 'artifact', equipmentId: 'boots-of-swiftness' }, request))
      .toMatchObject({ state: 'known', value: 5, meetsRequirement: true, facts: [{ source: 'published' }] })
    expect(evaluateCardEffect({ kind: 'trial', category: 'artifact', equipmentId: 'shadow-shifter' }, request))
      .toMatchObject({ state: 'known', value: 10, meetsRequirement: false })
    expect(evaluateCardEffect({ kind: 'trial', category: 'artifact', equipmentId: 'corrupted-seeds' }, request))
      .toEqual({ state: 'unknown', reason: 'no-confirmed-property' })
    expect(evaluateCardEffect({ kind: 'trial', category: 'artifact', equipmentId: 'lightning-rod' }, request))
      .toEqual({ state: 'unknown', reason: 'conflicting-source' })
    expect(evaluateCardEffect({ kind: 'trial', category: 'artifact', equipmentId: 'boots-of-swiftness' },
      { gameVersion, effectId: PUBLISHED_ARTIFACT_COOLDOWN, minimum: 5 }))
      .toEqual({ state: 'unsupported', reason: 'threshold' })
  })

  it('binds the legacy Artifact result to an owned instance', () => {
    const request = { gameVersion, effectId: PUBLISHED_ARTIFACT_COOLDOWN, maximum: 3 } as const
    const artifact = { category: 'artifact', equipmentId: 'corrupted-pumpkin' } as const
    expect(evaluateCardEffect({ ...artifact, kind: 'owned', instanceId: 'legacy', enchantmentSlots: [] }, request))
      .toMatchObject({ state: 'known', value: 2.5, meetsRequirement: true })
    expect(evaluateCardEffect({ ...artifact, kind: 'trial' }, request)).toEqual({ state: 'unsupported', reason: 'equipment' })
    expect(evaluateCardEffect({ ...artifact, kind: 'catalog' }, request)).toEqual({ state: 'unsupported', reason: 'equipment' })
  })

  it('checks only the observed card HP bound to the selected armor and its current Power', () => {
    const request = { gameVersion, effectId: OBSERVED_ARMOR_CARD_HEALTH, minimum: 10_400 } as const
    const armor = {
      kind: 'owned', category: 'armor', equipmentId: 'mystery-armor', instanceId: 'copy-a',
      powerLevel: 251, enchantmentSlots: [],
    } as const
    const healthObservation = { armorId: 'mystery-armor', hitPoints: 10_400, owned: { instanceId: 'copy-a', powerLevel: 251 } }
    expect(evaluateCardEffect(armor, request)).toEqual({ state: 'unknown', reason: 'health-observation-missing' })
    expect(evaluateCardEffect({ ...armor, healthObservation }, request)).toMatchObject({
      state: 'known', value: 10_400, meetsRequirement: true, facts: [{ source: 'observation' }],
    })
    expect(evaluateCardEffect({ ...armor, powerLevel: 252, healthObservation }, request))
      .toEqual({ state: 'unknown', reason: 'health-observation-mismatch' })
    expect(evaluateCardEffect({ ...armor, instanceId: 'copy-b', healthObservation }, request))
      .toEqual({ state: 'unknown', reason: 'health-observation-mismatch' })
    expect(evaluateCardEffect({ ...armor, powerLevel: 251.5,
      healthObservation: { ...healthObservation, owned: { ...healthObservation.owned, powerLevel: 251.5 } } }, request))
      .toEqual({ state: 'unknown', reason: 'health-observation-mismatch' })
    expect(evaluateCardEffect({ ...armor, equipmentId: 'cave-crawler', healthObservation }, request))
      .toEqual({ state: 'unknown', reason: 'health-observation-mismatch' })
  })

  it('supports a prospective card and preserves missing, invalid and zero values', () => {
    const request = { gameVersion, effectId: OBSERVED_ARMOR_CARD_HEALTH, minimum: 0 } as const
    const trial = { kind: 'trial', category: 'armor', equipmentId: 'shulker-armor' } as const
    expect(evaluateCardEffect(trial, request)).toEqual({ state: 'unknown', reason: 'health-observation-missing' })
    expect(evaluateCardEffect({ ...trial, healthObservation: { armorId: 'shulker-armor', hitPoints: Number.NaN } }, request))
      .toEqual({ state: 'unsupported', reason: 'health-observation-invalid' })
    expect(evaluateCardEffect({ ...trial, healthObservation: { armorId: 'shulker-armor', hitPoints: 0 } }, request))
      .toMatchObject({ state: 'known', value: 0, meetsRequirement: true })
    expect(evaluateCardEffect({ ...trial, equipmentId: 'ender-armor' }, request))
      .toEqual({ state: 'unsupported', reason: 'equipment' })
  })

  it('keeps both printed endpoints and applies the requirement to the printed lower value', () => {
    const request = { gameVersion, effectId: RANGED_CARD_DAMAGE, damageFormat: 'range', minimum: 100 } as const
    const trial = { kind: 'trial', category: 'ranged', equipmentId: 'harp-crossbow' } as const
    const reading = { format: 'range', lower: 100, upper: 250 } as const
    const candidate = { ...trial, weaponDamageObservation: { equipmentId: 'harp-crossbow', reading } }
    expect(evaluateCardEffect(candidate, request)).toMatchObject({
      state: 'known', displayedDamage: reading, value: 100, meetsRequirement: true,
    })
    expect(evaluateCardEffect(candidate, { ...request, minimum: 101 })).toMatchObject({ meetsRequirement: false })
    expect(evaluateCardEffect(candidate, { ...request, damageFormat: 'single' }))
      .toEqual({ state: 'unknown', reason: 'damage-observation-mismatch' })
    expect(evaluateCardEffect(candidate, { ...request, effectId: MELEE_CARD_DAMAGE })).toEqual({ state: 'unsupported', reason: 'equipment' })
    expect(evaluateCardEffect(trial, request)).toEqual({ state: 'unknown', reason: 'damage-observation-missing' })
    expect(evaluateCardEffect({
      ...trial, weaponDamageObservation: { equipmentId: 'harp-crossbow', reading: { ...reading, upper: 90 } },
    }, request)).toEqual({ state: 'unsupported', reason: 'damage-observation-invalid' })
  })

  it('requires the current owned weapon binding and preserves an explicitly observed zero', () => {
    const request = { gameVersion, effectId: MELEE_CARD_DAMAGE, damageFormat: 'single', minimum: 0 } as const
    const weapon = { kind: 'owned', category: 'melee', equipmentId: 'diamond-pickaxe', instanceId: 'owned', powerLevel: 222, enchantmentSlots: [] } as const
    const weaponDamageObservation = { equipmentId: 'diamond-pickaxe', reading: { format: 'single', lower: 0 }, owned: { powerLevel: 222, instanceId: 'owned' } } as const
    expect(evaluateCardEffect({ ...weapon, weaponDamageObservation }, request)).toMatchObject({ state: 'known', value: 0, meetsRequirement: true })
    expect(evaluateCardEffect({ ...weapon, powerLevel: 223, weaponDamageObservation }, request))
      .toEqual({ state: 'unknown', reason: 'damage-observation-mismatch' })
  })

  it('recomputes fixed coverage from the granted effects and deduplicates equipment', () => {
    const coverage = equipmentCardCoverage(CARD_EFFECT_GRANTS)
    expect(new Set(coverage.fixed).size).toBe(coverage.fixed.length)
    expect(coverage.fixed).toContain('melee:eternal-knife')
    expect(coverage.fixed).not.toContain('armor:vanguard-armor')
    expect(equipmentCardCoverage(['exploration-emeralds']).fixed).toEqual([
      'armor:emerald-gear', 'armor:gilded-glory', 'armor:opulent-armor',
    ])
    expect(coverage.observedWeaponDamage.filter((id) => id.startsWith('melee:'))).toHaveLength(82)
    expect(coverage.observedWeaponDamage.filter((id) => id.startsWith('ranged:'))).toHaveLength(71)
    expect(coverage.observedArmorHealth).toHaveLength(71)
    expect(coverage.observedArmorHealth).toContain('armor:mystery-armor')
    expect(coverage.observedArmorHealth).not.toContain('armor:vanguard-armor')
    expect(equipmentCardCoverage([])).toEqual({ fixed: [], observedWeaponDamage: [], observedArmorHealth: [], purposes: [], enchantments: [] })
  })
})
