import { CARD_EFFECT_IDS, CARD_EFFECTS, canCompareRepeatedCardEnchant, cardEquipmentIsObtainable,
  fixedEquipmentCardEffects, isPublishedCooldownCandidate, type CardEffectId, type CardEffectPurpose } from '../../domain/equipmentCardEffects'
import { getEquipmentCatalogEntry } from '../../data/equipmentCatalog'
import { resolveEnchantment } from '../../data/enchantmentCatalog'
import type { EquipmentCategory } from '../types'
import type { CardEffectCandidate } from './cardEffects'
import { evaluateInventoryPurpose, type InventoryCardCandidate, type InventoryPurposeItem } from './inventoryPurpose'

type TrialCard = Extract<CardEffectCandidate, { kind: 'trial' }>
type Gear = InventoryPurposeItem
export type ArtifactCount = 0 | 1 | 2 | 3
export const REQUIRED_SLOTS = ['melee', 'ranged', 'armor'] as const
type Slot = typeof REQUIRED_SLOTS[number]

export interface LoadoutExample { readonly equipment: readonly Gear[] }

export interface PurposeLoadouts {
  readonly legalCount: bigint
  readonly candidateCount: bigint
  readonly noConfirmedIndicatorCount: bigint
  readonly uncheckedPairs: number
  readonly unavailable: readonly Slot[]
  readonly artifactTypes: number
  readonly excluded: readonly { id: string; reason: 'identity' | 'seats' }[]
  readonly examples: readonly LoadoutExample[]
  readonly memberships: ReadonlyMap<string, LoadoutExample>
  readonly trial?: { readonly state: 'witness'; readonly replaces: string; readonly companions: readonly Gear[] }
    | { readonly state: 'held'; readonly reason: 'identity' | 'seats' | 'comparison' | 'companions' }
}

export function loadoutEquipmentIssue(item: InventoryCardCandidate | TrialCard): 'identity' | 'seats' | undefined {
  const entry = getEquipmentCatalogEntry(item.category, item.equipmentId)
  const legacyOwned = item.kind === 'owned' && item.category === 'artifact' && isPublishedCooldownCandidate(item.equipmentId)
  if (!entry || (!legacyOwned && !cardEquipmentIsObtainable(item.category, item.equipmentId))) return 'identity'
  if (item.kind === 'owned' && (item.unrecordedEnchantments || item.enchantmentSlots.length > 3
    || item.enchantmentSlots.some(({ selected, candidates }) => selected && !candidates.includes(selected.enchantmentId)))) return 'seats'

  const regular = item.kind === 'owned' ? item.enchantmentSlots.flatMap(({ selected }) => selected ?? [])
    : [...(item.enchantment ? [item.enchantment] : []), ...(item.enchantments ?? [])]
  if (regular.length > 3 || (item.category === 'artifact' && (regular.length || item.gilded))) return 'seats'
  const seats = [...regular.map((seat) => ({ ...seat, location: 'normalSlot' as const })),
    ...(item.gilded ? [{ ...item.gilded, location: 'gilded' as const }] : [])]
  const used = new Set<string>()
  for (const { enchantmentId, tier, location } of seats) {
    const enchantment = resolveEnchantment(enchantmentId)
    if (!(tier === 1 || tier === 2 || tier === 3) || item.category === 'artifact' || !enchantment?.availability[location]
      || !enchantment.applicableCategories.includes(item.category) || (enchantment.soulGearOnly && !entry.soulGear)
      || (used.has(enchantment.id) && !canCompareRepeatedCardEnchant(enchantment.id))) return 'seats'
    if (entry.builtInEnchantments.some((effect) => canonicalEnchantmentId(effect.enchantmentId) === enchantment.id)
      || CARD_EFFECT_IDS.some((id) => {
        const effect = CARD_EFFECTS[id]
        return 'enchantment' in effect && effect.enchantment.id === enchantment.id
          && fixedEquipmentCardEffects(id, item.category, item.equipmentId).some(({ source }) => source === 'built-in')
      })) return 'seats'
    used.add(enchantment.id)
  }
}

const canonicalEnchantmentId = (id: string) => resolveEnchantment(id)?.id ?? id
function canonicalSeat<T extends { readonly enchantmentId: string }>(seat: T): T {
  return { ...seat, enchantmentId: canonicalEnchantmentId(seat.enchantmentId) }
}

export function canonicalLoadoutSeats<T extends InventoryCardCandidate | TrialCard>(item: T): T {
  const gilded = item.gilded && canonicalSeat(item.gilded)
  if (item.kind === 'trial') {
    return { ...item, gilded, enchantment: item.enchantment && canonicalSeat(item.enchantment),
      enchantments: item.enchantments?.map(canonicalSeat) }
  }
  return { ...item, gilded, enchantmentSlots: item.enchantmentSlots.map(({ candidates, selected }) => ({
    candidates: candidates.map(canonicalEnchantmentId), selected: selected && canonicalSeat(selected),
  })) }
}

const hasIndicator = (gear: Gear) => gear.known.length > 0

function byCategory(rows: readonly Gear[]) {
  const groups: Record<EquipmentCategory, Gear[]> = { melee: [], ranged: [], armor: [], artifact: [] }
  for (const row of rows) groups[row.item.category].push(row)
  return groups
}

function artifactGroups(rows: readonly Gear[]) {
  const groups = new Map<string, Gear[]>()
  for (const row of rows) {
    const group = groups.get(row.item.equipmentId)
    if (group) group.push(row)
    else groups.set(row.item.equipmentId, [row])
  }
  return [...groups.values()]
}

function countArtifacts(rows: readonly Gear[], count: ArtifactCount): bigint {
  const totals = [1n, 0n, 0n, 0n]
  for (const group of artifactGroups(rows)) {
    for (let n = count; n > 0; n--) totals[n] = totals[n]! + totals[n - 1]! * BigInt(group.length)
  }
  return totals[count]!
}

function countLoadouts(groups: ReturnType<typeof byCategory>, count: ArtifactCount) {
  return REQUIRED_SLOTS.reduce((total, slot) => total * BigInt(groups[slot].length), countArtifacts(groups.artifact, count))
}

function indicatorFirst(rows: readonly Gear[]): readonly Gear[] {
  return [...rows.filter(hasIndicator), ...rows.filter((row) => !hasIndicator(row))]
}

function exampleIncluding(
  forced: Gear, groups: ReturnType<typeof byCategory>, artifacts: readonly Gear[], artifactCount: ArtifactCount,
): LoadoutExample | undefined {
  const regular = REQUIRED_SLOTS.map((slot) => forced.item.category === slot ? forced : groups[slot][0])
  if (regular.some((item) => !item)) return
  if (!artifactCount && forced.item.category === 'artifact') return
  const withForcedArtifact = forced.item.category === 'artifact' ? [forced] : []
  const selectedArtifactIds = new Set(withForcedArtifact.map(({ item }) => item.equipmentId))
  for (const artifact of artifacts) {
    if (withForcedArtifact.length >= artifactCount) break
    if (selectedArtifactIds.has(artifact.item.equipmentId)) continue
    selectedArtifactIds.add(artifact.item.equipmentId)
    withForcedArtifact.push(artifact)
  }
  if (withForcedArtifact.length !== artifactCount) return
  const equipment = [...regular.flatMap((row) => row ?? []), ...withForcedArtifact]
  return equipment.some(hasIndicator) ? { equipment } : undefined
}

export function duplicateLoadoutIds(inventory: readonly { readonly instanceId: string }[]) {
  const seen = new Set<string>()
  const duplicateIds = new Set<string>()
  for (const { instanceId } of inventory) {
    if (seen.has(instanceId)) duplicateIds.add(instanceId)
    seen.add(instanceId)
  }
  return duplicateIds
}

export function findPurposeLoadouts(
  inventory: readonly InventoryCardCandidate[], purpose: CardEffectPurpose, effects: readonly CardEffectId[],
  artifactCount: ArtifactCount, trial?: TrialCard,
): PurposeLoadouts {
  const excluded: { id: string; reason: 'identity' | 'seats' }[] = []
  const duplicateIds = duplicateLoadoutIds(inventory)
  const eligible = inventory.filter((item) => {
    const issue = duplicateIds.has(item.instanceId) ? 'identity' : loadoutEquipmentIssue(item)
    if (issue) excluded.push({ id: item.instanceId, reason: issue })
    return !issue
  })

  const trialIssue = trial && loadoutEquipmentIssue(trial)
  const evaluated = evaluateInventoryPurpose(eligible.map(canonicalLoadoutSeats), purpose, effects, trial && !trialIssue ? canonicalLoadoutSeats(trial) : undefined)
  const all = byCategory(evaluated.items)
  const candidates = evaluated.items.filter((row) => !row.comparison.dominatedBy)
  const groups = byCategory(indicatorFirst(candidates))
  const noIndicator = byCategory(candidates.filter((row) => !hasIndicator(row)))
  const noConfirmedIndicatorCount = countLoadouts(noIndicator, artifactCount)
  const candidateCount = countLoadouts(groups, artifactCount) - noConfirmedIndicatorCount
  const memberships = new Map<string, LoadoutExample>()
  const examples = new Map<string, LoadoutExample>()
  if (candidateCount > 0) {
    const artifactRepresentatives = artifactGroups(groups.artifact).map((group) => group[0]!)
    for (const row of indicatorFirst(candidates)) {
      const example = exampleIncluding(row, groups, artifactRepresentatives, artifactCount)
      if (!example) continue
      memberships.set(row.item.instanceId, example)
      if (examples.size < 12) {
        const key = JSON.stringify(example.equipment.map(({ item }) => item.instanceId).sort())
        examples.set(key, example)
      }
    }
  }

  let trialResult: PurposeLoadouts['trial']
  if (trial) {
    const compared = evaluated.trial
    const replaces = compared?.improvesFrontier
    const build = replaces ? memberships.get(replaces) : undefined
    trialResult = trialIssue ? { state: 'held', reason: trialIssue }
      : compared?.comparisonWithheld ? { state: 'held', reason: 'seats' }
      : !replaces ? { state: 'held', reason: 'comparison' }
      : !build ? { state: 'held', reason: 'companions' }
      : { state: 'witness', replaces, companions: build.equipment.filter(({ item }) => item.instanceId !== replaces) }
  }

  return {
    legalCount: countLoadouts(all, artifactCount), candidateCount, noConfirmedIndicatorCount,
    uncheckedPairs: evaluated.totalPairs - evaluated.checkedPairs, unavailable: REQUIRED_SLOTS.filter((slot) => !all[slot].length),
    artifactTypes: artifactGroups(all.artifact).length, excluded, examples: [...examples.values()], memberships, trial: trialResult,
  }
}
