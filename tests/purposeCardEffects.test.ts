import { describe, expect, it } from 'vitest'
import { compareCardEffectPair, evaluateCardEffect, type CardEffectCandidate } from '../src/core/purpose/cardEffects'
import { CARD_COMPARISON_EFFECTS, CARD_EFFECT_GRANTS, CARD_SINGLE_SEAT_EFFECTS } from '../src/core/purpose/cardEffectSupport'
import { CARD_EFFECT_GAME_VERSION, MELEE_CARD_DAMAGE, RANGED_CARD_DAMAGE, OBSERVED_ARMOR_CARD_HEALTH, PUBLISHED_ARTIFACT_COOLDOWN, enchantmentCardEffect, equipmentCardCoverage } from '../src/domain/equipmentCardEffects'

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
    expect(coverage.fixed.filter((id) => id.startsWith('melee:'))).toHaveLength(24)
    expect(coverage.fixed.filter((id) => id.startsWith('ranged:'))).toHaveLength(13)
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

describe('comparison of declared card effects', () => {
  const emeralds = { gameVersion, effectId: 'emerald-drop-bonus' } as const
  const stone = { kind: 'trial', category: 'melee', equipmentId: 'pickaxe' } as const
  const prospector = (tier: 1 | 2 | 3) => ({ enchantmentId: 'prospector', tier })
  const normalAndGilded = (regular: 1 | 2 | 3, gilded: 1 | 2 | 3) => ({
    ...stone, enchantments: [prospector(regular)], gilded: prospector(gilded),
  })
  const gathering = { gameVersion, effectId: 'flat-soul-gathering' } as const
  const siphon = { gameVersion, effectId: 'ranged-soul-siphon-spawn' } as const
  const anima = { gameVersion, effectId: 'ranged-soul-pickup-healing' } as const
  const soulBow = { kind: 'trial', category: 'ranged', equipmentId: 'soul-bow' } as const
  const bowWithSoul = (tier: 1 | 2 | 3) => ({
    ...soulBow, enchantments: [{ enchantmentId: 'soul-siphon', tier }],
    gilded: { enchantmentId: 'anima-conduit', tier },
  })

  it('holds duplicate fixed effects and preserves the known Tier I card fact', () => {
    for (const equipmentId of ['diamond-pickaxe', 'the-last-laugh']) {
      const fixed = { ...stone, equipmentId }
      expect(evaluateCardEffect(fixed, emeralds)).toMatchObject({
        state: 'known', facts: [{ source: 'built-in', tier: 1, value: 100 }],
      })
      expect(evaluateCardEffect({ ...fixed, enchantments: [prospector(3)] }, { ...emeralds, compareSlots: true })).toMatchObject({
        state: 'unknown', reason: 'enchant-slots-unconfirmed', confirmedFacts: [{ source: 'built-in', tier: 1, value: 100 }],
      })
    }
  })

  it('compares identical roles with no summed total, including tradeoffs at the same aggregate', () => {
    expect(compareCardEffectPair(normalAndGilded(3, 1), normalAndGilded(2, 2), [emeralds])).toBe('tradeoff')
    expect(compareCardEffectPair(normalAndGilded(3, 2), normalAndGilded(2, 2), [emeralds])).toBe('left')
    expect(compareCardEffectPair(normalAndGilded(1, 2), normalAndGilded(2, 2), [emeralds])).toBe('right')
    expect(compareCardEffectPair(normalAndGilded(3, 2), { ...stone, enchantments: [prospector(3), prospector(3)] }, [emeralds]))
      .toBe('unresolved')
    expect(compareCardEffectPair(normalAndGilded(3, 2), normalAndGilded(2, 2), [emeralds, emeralds])).toBe('unresolved')
  })

  it('uses the published ranged endpoints on confirmed Soul gear and preserves an invalid duplicate as unknown', () => {
    expect(evaluateCardEffect({ ...soulBow, enchantment: { enchantmentId: 'soul-siphon', tier: 3 } }, siphon))
      .toMatchObject({ value: 5, facts: [{ source: 'trial' }] })
    expect(evaluateCardEffect({ ...soulBow, enchantment: { enchantmentId: 'anima-conduit', tier: 2 } }, anima))
      .toMatchObject({ value: 6, facts: [{ source: 'trial' }] })
    expect(evaluateCardEffect({
      kind: 'owned', category: 'ranged', equipmentId: 'soul-bow', instanceId: 'duplicate',
      enchantmentSlots: [{ candidates: ['anima-conduit'], selected: { enchantmentId: 'anima-conduit', tier: 1 } }],
      gilded: { enchantmentId: 'anima-conduit', tier: 3 },
    }, anima)).toMatchObject({ state: 'unknown', reason: 'enchant-slots-unconfirmed' })
    expect(evaluateCardEffect({ ...soulBow, equipmentId: 'bow', enchantment: { enchantmentId: 'anima-conduit', tier: 3 } }, anima))
      .toMatchObject({ state: 'unknown' })
    expect(compareCardEffectPair(bowWithSoul(3), bowWithSoul(1), [gathering, siphon, anima])).toBe('left')
    expect(compareCardEffectPair({ ...bowWithSoul(3), equipmentId: 'feral-soul-crossbow' }, bowWithSoul(1), [gathering, siphon])).toBe('unresolved')
  })

  it('preserves ranges and requires the separate comparison grant before consuming staged slots', () => {
    const reading = (lower: number, upper: number): CardEffectCandidate => ({
      ...normalAndGilded(3, 1), weaponDamageObservation: { equipmentId: 'pickaxe', reading: { format: 'range', lower, upper } },
    })
    const damage = { gameVersion, effectId: MELEE_CARD_DAMAGE, damageFormat: 'range' } as const
    expect(compareCardEffectPair(reading(200, 300), reading(100, 199), [damage, emeralds])).toBe('left')
    expect(compareCardEffectPair(reading(199, 300), reading(100, 199), [damage, emeralds])).toBe('unresolved')
    expect(compareCardEffectPair(reading(100, 199), reading(100, 199), [damage, emeralds])).toBe('equal')
    expect(compareCardEffectPair(reading(200, 300), normalAndGilded(2, 1), [damage, emeralds])).toBe('unresolved')
    expect(CARD_COMPARISON_EFFECTS).not.toContain(PUBLISHED_ARTIFACT_COOLDOWN)
    expect(evaluateCardEffect({ kind: 'trial', category: 'artifact', equipmentId: 'boots-of-swiftness' },
      { effectId: PUBLISHED_ARTIFACT_COOLDOWN, gameVersion, compareSlots: true })).toEqual({ state: 'unknown', reason: 'grant' })
    expect(evaluateCardEffect(normalAndGilded(3, 2), emeralds)).toEqual({ state: 'unknown', reason: 'no-confirmed-property' })
  })
})

describe('nominal weapon defense, healing, movement, arrows and consumables', () => {
  const effects = [
    ['guarding-strike-shield-seconds', 'guarding-strike', 'melee', 'pickaxe', [2, 3, 4]],
    ['leeching-max-health-fraction', 'leeching', 'melee', 'pickaxe', [5, 7, 9]],
    ['refreshment-potion-seconds', 'refreshment', 'melee', 'pickaxe', [1, 2, 3]],
    ['refreshment-potion-seconds', 'refreshment', 'ranged', 'shortbow', [1, 2, 3]],
    ['weakening-enemy-attack', 'weakening', 'melee', 'pickaxe', [20, 30, 40]],
    ['weakening-enemy-attack', 'weakening', 'ranged', 'shortbow', [20, 30, 40]],
    ['tempo-theft-stolen-speed', 'tempo-theft', 'ranged', 'shortbow', [17, 33, 50]],
    ['infinity-arrow-save-chance', 'infinity', 'ranged', 'shortbow', [16, 32, 48]],
    ['looting-consumable-drop-bonus', 'looting', 'melee', 'pickaxe', [100, 200, 300]],
    ['looting-consumable-drop-bonus', 'looting', 'ranged', 'shortbow', [100, 200, 300]],
  ] as const
  it.each(effects)('confirms explicit normal and gilded tiers for %s on %s', (effectId, enchantmentId, category, equipmentId, values) => {
    for (const tier of [1, 2, 3] as const) {
      const candidate = { kind: 'trial', category, equipmentId } as const
      const request = { effectId, gameVersion, minimum: values[tier - 1] }
      expect(evaluateCardEffect(candidate, request)).toMatchObject({ state: 'unknown' })
      expect(evaluateCardEffect({ ...candidate, enchantment: { enchantmentId, tier } }, request)).toMatchObject({
        state: 'known', value: values[tier - 1], meetsRequirement: true, facts: [{ source: 'trial', tier }],
      })
      expect(evaluateCardEffect({ ...candidate, gilded: { enchantmentId, tier } }, { ...request, compareSlots: true })).toMatchObject({
        state: 'known', value: values[tier - 1], facts: [{ source: 'gilded', tier }],
      })
    }
  })

  it('adopts the exact fixed owners and holds any evidence outside fixed Rushdown Tier I', () => {
    const fixed = [
      ['heartstealer', 'leeching-max-health-fraction', 5], ['the-beginning-and-the-end', 'leeching-max-health-fraction', 5],
      ['nameless-blade', 'weakening-enemy-attack', 20], ['tempest-knife', 'rushdown-speed-burst-seconds', 1],
      ['chill-gale-knife', 'rushdown-speed-burst-seconds', 1], ['resolute-tempest-knife', 'rushdown-speed-burst-seconds', 1],
      ['fortune-spear', 'looting-consumable-drop-bonus', 100],
    ] as const
    for (const [equipmentId, effectId, value] of fixed) {
      expect(evaluateCardEffect({ kind: 'trial', category: 'melee', equipmentId }, { gameVersion, effectId }))
        .toMatchObject({ state: 'known', value, facts: [{ source: 'built-in', tier: 1 }] })
    }
    const rushdown = 'rushdown-speed-burst-seconds' as const
    expect(enchantmentCardEffect(rushdown, 'melee', 'rushdown', 2, 'built-in')).toBeUndefined()
    expect(enchantmentCardEffect(rushdown, 'melee', 'rushdown', 1, 'trial')).toBeUndefined()
    expect(evaluateCardEffect({ kind: 'trial', category: 'melee', equipmentId: 'pickaxe',
      enchantment: { enchantmentId: 'rushdown', tier: 3 } }, { gameVersion, effectId: rushdown })).toMatchObject({ state: 'unknown' })
    expect(evaluateCardEffect({ kind: 'trial', category: 'ranged', equipmentId: 'hunter-s-promise' },
      { gameVersion, effectId: 'infinity-arrow-save-chance' })).toMatchObject({ value: 16, facts: [{ source: 'built-in', tier: 1 }] })
  })

  it('requires matching effect roles for new weapon purposes and keeps illegal duplicate nominal seats unknown', () => {
    const guarding = { gameVersion, effectId: 'guarding-strike-shield-seconds' } as const
    const leeching = { gameVersion, effectId: 'leeching-max-health-fraction' } as const
    const melee = { kind: 'trial', category: 'melee', equipmentId: 'heartstealer' } as const
    const guard = (tier: 1 | 2 | 3) => ({ enchantmentId: 'guarding-strike', tier })
    const left = { ...melee, enchantments: [guard(3)] }
    expect(compareCardEffectPair(left, { ...melee, enchantment: guard(1) }, [guarding, leeching])).toBe('left')
    expect(compareCardEffectPair(left, { ...melee, gilded: guard(1) }, [guarding, leeching])).toBe('unresolved')
    expect(evaluateCardEffect({ ...melee, enchantment: guard(1), gilded: guard(3) }, { ...guarding, compareSlots: true }))
      .toMatchObject({ state: 'unknown', reason: 'enchant-slots-unconfirmed' })
    expect(evaluateCardEffect({ ...melee, enchantment: { enchantmentId: 'leeching', tier: 3 } }, leeching))
      .toMatchObject({ state: 'unknown', confirmedFacts: [{ source: 'built-in', value: 5 }] })
  })
})

describe('eligible single enchantment seats and nominal attack effects', () => {
  const prospector = { gameVersion, effectId: 'emerald-drop-bonus' } as const
  const diamond = { kind: 'trial', category: 'melee', equipmentId: 'diamond-pickaxe' } as const
  const pickaxe = { kind: 'trial', category: 'melee', equipmentId: 'pickaxe' } as const
  const coin = (tier: 1 | 2 | 3) => ({ enchantmentId: 'prospector', tier })

  it('bridges the same confirmed Enchantment term across single fixed, selected and gilded seats', () => {
    expect(CARD_SINGLE_SEAT_EFFECTS).toHaveLength(14)
    expect(compareCardEffectPair(diamond, { ...pickaxe, enchantment: coin(3) }, [prospector])).toBe('right')
    expect(compareCardEffectPair(diamond, { ...pickaxe, gilded: coin(1) }, [prospector])).toBe('equal')
    expect(compareCardEffectPair({ ...pickaxe, gilded: coin(3) }, diamond, [prospector])).toBe('left')
    expect(compareCardEffectPair(diamond, pickaxe, [prospector])).toBe('unresolved')
    expect(compareCardEffectPair(diamond, { ...pickaxe, enchantment: coin(1), gilded: coin(3) }, [prospector])).toBe('unresolved')
    expect(compareCardEffectPair({ ...diamond, gilded: coin(3) }, diamond, [prospector])).toBe('unresolved')
    expect(compareCardEffectPair(diamond, { ...pickaxe, category: 'ranged', equipmentId: 'bow', gilded: coin(3) }, [prospector]))
      .toBe('unresolved')
  })

  it('keeps same-shape weapon readings and the Enchantment value separate when a better card has a weaker bonus', () => {
    const damage = { gameVersion, effectId: MELEE_CARD_DAMAGE, damageFormat: 'single' } as const
    const sharpness = { gameVersion, effectId: 'sharpness-melee-damage-bonus' } as const
    const candidate = (equipmentId: string, lower: number) => ({
      kind: 'trial', category: 'melee', equipmentId,
      weaponDamageObservation: { equipmentId, reading: { format: 'single', lower } },
    } as const)
    const fixed = candidate('diamond-sword', 500)
    const chosen = { ...candidate('sword', 400), enchantment: { enchantmentId: 'sharpness', tier: 3 } } as const
    expect(evaluateCardEffect(fixed, sharpness)).toMatchObject({ value: 10, facts: [{ source: 'built-in', tier: 1 }] })
    expect(evaluateCardEffect(chosen, damage)).toMatchObject({ value: 400, displayedDamage: { lower: 400 } })
    expect(compareCardEffectPair(fixed, chosen, [damage, sharpness])).toBe('tradeoff')
    expect(compareCardEffectPair(fixed, chosen, [sharpness])).toBe('right')
  })

  it('bounds ranged attack effects by the tier and named equipment and holds invalid duplicated Power', () => {
    const shooter = { kind: 'trial', category: 'ranged', equipmentId: 'bow' } as const
    const power = { gameVersion, effectId: 'power-arrow-damage-bonus' } as const
    const critical = { gameVersion, effectId: 'critical-hit-trigger-chance' } as const
    const unchanting = { gameVersion, effectId: 'unchanting-eligible-damage-bonus' } as const
    expect(evaluateCardEffect({ ...shooter, equipmentId: 'phantom-bow' }, power))
      .toMatchObject({ value: 10, facts: [{ source: 'built-in', tier: 1 }] })
    expect(evaluateCardEffect({ ...shooter, enchantment: { enchantmentId: 'power', tier: 2 },
      gilded: { enchantmentId: 'power', tier: 3 } }, { ...power, compareSlots: true })).toMatchObject({ state: 'unknown' })
    expect(evaluateCardEffect({ ...shooter, enchantment: { enchantmentId: 'critical-hit', tier: 3 } }, critical))
      .toMatchObject({ value: 20 })
    expect(evaluateCardEffect({ ...shooter, equipmentId: 'spellbound-crossbows' }, unchanting))
      .toMatchObject({ value: 50, facts: [{ source: 'built-in', tier: 1 }] })
    expect(compareCardEffectPair({ ...shooter, equipmentId: 'spellbound-crossbows' },
      { ...shooter, enchantment: { enchantmentId: 'unchanting', tier: 3 } }, [unchanting])).toBe('unresolved')
  })
})
