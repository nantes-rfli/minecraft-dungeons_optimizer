import type { DamageCandidate } from './damageComposition'

export interface RequiredDamageEquipment {
  readonly weaponId?: string
  readonly armorId?: string
}

export function resolveDamageEquipmentScope(candidates: readonly DamageCandidate[], attack: 'melee' | 'ranged', required?: RequiredDamageEquipment) {
  const { weaponId, armorId } = required ?? {}
  if (weaponId === undefined && armorId === undefined) return { candidates }

  function find(id: string | undefined, category: 'melee' | 'ranged' | 'armor') {
    const matches = id === undefined ? [] : candidates.filter(({ item }) => item.instanceId === id)
    return { candidate: matches.find(({ item }) => item.category === category), unique: matches.length === 1 }
  }

  // Resolve identity against the full projection. The evaluator still checks
  // profile, effects and confirmations after narrowing to the selected items.
  const weapon = find(weaponId, attack)
  const armor = find(armorId, 'armor')
  const valid = (weaponId === undefined || weapon.unique && weapon.candidate?.legal)
    && (armorId === undefined || armor.unique && armor.candidate?.legal)
  return {
    weapon: weapon.candidate,
    armor: armor.candidate,
    candidates: valid ? candidates.filter(({ item }) =>
      (item.category !== attack || weaponId === undefined || item.instanceId === weaponId)
      && (item.category !== 'armor' || armorId === undefined || item.instanceId === armorId)) : undefined,
  }
}

export function excludeDamageEquipment(candidates: readonly DamageCandidate[], attack: 'melee' | 'ranged', excluded: ReadonlySet<string>) {
  if (!excluded.size) return candidates
  const selected = candidates.filter(({ item }) => excluded.has(item.instanceId))
  if (selected.length !== excluded.size || new Set(selected.map(({ item }) => item.instanceId)).size !== excluded.size
    || selected.some(({ item, legal }) => !legal || item.category !== attack && item.category !== 'armor')) return undefined
  return candidates.filter(({ item }) => !excluded.has(item.instanceId))
}
