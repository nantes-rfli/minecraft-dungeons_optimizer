/** Scoped Native endpoints for Windows x64 1.17.0.0 and finite-event Soul comparisons. */
export const SOUL_COMPOSITION_SCOPE = {
  gameVersion: '1.17.0.0', build: '12688467_cert_bugfixpatch1_2022-11-23', platform: 'windows-x64',
} as const

export type SoulUnavailable = { readonly status: 'unknown' | 'unsupported'; readonly reason: string }
export type SoulResult<T> = { readonly status: 'known'; readonly value: T } | SoulUnavailable
const known = <T>(value: T): SoulResult<T> => ({ status: 'known', value })
const unknown = (reason: string): SoulUnavailable => ({ status: 'unknown', reason })
const unsupported = (reason: string): SoulUnavailable => ({ status: 'unsupported', reason })
const absent = (value: unknown) => value === undefined || value === null
const plain = (value: unknown, fields: readonly string[]): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
  && Reflect.ownKeys(value).every((key) => typeof key === 'string' && fields.includes(key))
const numberIn = (value: unknown, low: number, high: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= low && value <= high
const integer = (value: unknown, low: number, high: number): value is number => Number.isInteger(value) && numberIn(value, low, high)
const half = (value: unknown, low: number, high: number): value is number => numberIn(value, low, high) && Number.isInteger(2 * value)
const f = Math.fround
const increment = (gathering: number, multiplier: number) => f(f(gathering) * f(multiplier))
const targetAffordable = (souls: number, threshold: number) => Math.trunc(f(souls)) >= threshold

export function soulCaptureNative(input: unknown): SoulResult<{ perApplication: number; balances: number[]; integerCounts: number[] }> {
  if (!plain(input, ['gathering', 'multiplier', 'start', 'maximum', 'applications'])) return unsupported('invalid-capture-input')
  const { gathering, multiplier, start, maximum, applications } = input
  if ([gathering, multiplier, start, maximum, applications].some(absent)) return unknown('missing-capture-input')
  if ([gathering, multiplier, start, maximum].some((value) => Object.is(value, -0))) return unsupported('signed-zero-capture-input')
  if (!numberIn(gathering, 0, 16) || !numberIn(multiplier, 0, 4) || !numberIn(maximum, 0, 1000)
    || !numberIn(start, 0, maximum) || !integer(applications, 0, 10000)) return unsupported('capture-range')
  const perApplication = increment(gathering, multiplier)
  const cap = f(maximum)
  let balance = f(start)
  const balances: number[] = []
  const integerCounts: number[] = []
  for (let index = 0; index < applications; index++) {
    balance = Math.min(cap, f(balance + perApplication))
    balances.push(balance)
    integerCounts.push(Math.trunc(balance))
  }
  return known({ perApplication, balances, integerCounts })
}

const STREAM_MULTIPLIER = 0x0bb38435
const STREAM_INCREMENT = 0x3619636b
const LOW23_SIZE = 0x800000
const LOW23_MASK = LOW23_SIZE - 1
const SIPHON_WIN_STATES = 1677722
const nextSoulSeed = (seed: number) => (Math.imul(STREAM_MULTIPLIER, seed) + STREAM_INCREMENT) >>> 0
const isSiphonSuccess = (seed: number) => (seed & LOW23_MASK) < SIPHON_WIN_STATES

export function soulSiphonNative(input: unknown): SoulResult<{ nextSeed: number; low23: number; success: boolean; requested: number }> {
  if (!plain(input, ['tier', 'seed', 'role', 'soulComponent'])) return unsupported('invalid-siphon-input')
  const { tier, seed, role, soulComponent } = input
  if ([tier, seed, role, soulComponent].some(absent)) return unknown('missing-siphon-input')
  if (!integer(tier, 1, 3) || !integer(seed, 0, 0xffffffff) || (role !== 2 && role !== 3)
    || typeof soulComponent !== 'boolean') return unsupported('siphon-range')
  const nextSeed = nextSoulSeed(seed)
  const success = isSiphonSuccess(nextSeed)
  return known({ nextSeed, low23: nextSeed & LOW23_MASK, success, requested: success && role === 3 && soulComponent ? 2 * tier - 1 : 0 })
}

export const SOUL_ARTIFACTS = { harvester: 40, 'lightning-rod': 15 } as const
export type SoulArtifact = keyof typeof SOUL_ARTIFACTS
const isArtifact = (value: unknown): value is SoulArtifact => typeof value === 'string' && Object.hasOwn(SOUL_ARTIFACTS, value)

export function soulArtifactGateNative(input: unknown): SoulResult<{ canUse: boolean; checkedSouls: boolean }> {
  if (!plain(input, ['artifact', 'slot', 'souls', 'cooldownCounts', 'role', 'owner', 'bypass'])) return unsupported('invalid-gate-input')
  const { artifact, slot, souls, cooldownCounts, role, owner, bypass } = input
  if ([artifact, slot, souls, cooldownCounts, role, owner, bypass].some(absent)) return unknown('missing-gate-input')
  if (!isArtifact(artifact) || !integer(slot, 1, 3) || !numberIn(souls, 0, 1000) || role !== 3 || owner !== true || bypass !== false
    || !Array.isArray(cooldownCounts) || cooldownCounts.length !== 3) return unsupported('gate-range')
  for (let index = 0; index < cooldownCounts.length; index++) {
    if (!Object.hasOwn(cooldownCounts, index) || absent(cooldownCounts[index])) return unknown('missing-tag-count')
    if (!integer(cooldownCounts[index], 0, 1000)) return unsupported('invalid-tag-count')
  }
  if (cooldownCounts[slot - 1] > 0) return known({ canUse: false, checkedSouls: false })
  return known({ canUse: targetAffordable(souls, SOUL_ARTIFACTS[artifact]), checkedSouls: true })
}

export function soulAffectorNative(input: unknown): SoulResult<number> {
  if (!plain(input, ['count', 'multiplier'])) return unsupported('invalid-affector-input')
  const { count, multiplier } = input
  if ([count, multiplier].some(absent)) return unknown('missing-affector-input')
  if (!integer(count, 0, 10000) || (multiplier !== 1 && multiplier !== 2)) return unsupported('affector-range')
  return known(count * multiplier)
}

// Contributions refer to one qualified, separately attached effect each.
export const SOUL_GATHERING_CONTRIBUTIONS = {
  sword: 0, bow: 0, 'moon-daggers': 1, 'soul-fists': 1, 'soul-knife': 1, 'eternal-knife': 1, truthseeker: 1,
  'soul-scythe': 1, 'frost-scythe': 1, 'jailors-scythe': 1, 'skull-scythe': 1,
  'soul-bow': 1, 'bow-of-lost-souls': 1, 'nocturnal-bow': 1, 'shivering-bow': 1,
  'soul-crossbow': 1, 'feral-soul-crossbow': 1, 'soul-hunter-crossbow': 1, voidcaller: 1,
  'corrupted-beacon': 1, 'corrupted-pumpkin': 1, harvester: 1, 'lightning-rod': 1, 'shadow-shifter': 1,
  'soul-healer': 1, 'soul-lantern': 1, 'tome-of-duplication': 1, 'torment-quiver': 1, 'totem-of-casting': 1,
  'soul-siphon': 1, 'anima-conduit-melee': 1, 'anima-conduit-ranged': 1, 'soul-gathering-boost': 0,
} as const
export type SoulContribution = keyof typeof SOUL_GATHERING_CONTRIBUTIONS
const meleeContributions: readonly SoulContribution[] = ['sword', 'moon-daggers', 'soul-fists', 'soul-knife', 'eternal-knife',
  'truthseeker', 'soul-scythe', 'frost-scythe', 'jailors-scythe', 'skull-scythe']
const rangedContributions: readonly SoulContribution[] = ['bow', 'soul-bow', 'bow-of-lost-souls', 'nocturnal-bow', 'shivering-bow',
  'soul-crossbow', 'feral-soul-crossbow', 'soul-hunter-crossbow', 'voidcaller']
const artifactContributions: readonly SoulContribution[] = ['corrupted-beacon', 'corrupted-pumpkin', 'harvester', 'lightning-rod',
  'shadow-shifter', 'soul-healer', 'soul-lantern', 'tome-of-duplication', 'torment-quiver', 'totem-of-casting']
const isContribution = (value: unknown): value is SoulContribution => typeof value === 'string' && Object.hasOwn(SOUL_GATHERING_CONTRIBUTIONS, value)

export function soulGatheringNative(input: unknown): SoulResult<{ gathering: number; multiplier: number }> {
  if (!plain(input, ['contributions'])) return unsupported('invalid-gathering-input')
  if (absent(input.contributions)) return unknown('missing-contributions')
  if (!Array.isArray(input.contributions) || input.contributions.length > 16) return unsupported('contribution-range')
  const ids = new Set<SoulContribution>()
  let gathering = 0
  let multiplier = 1
  for (let index = 0; index < input.contributions.length; index++) {
    const contribution = input.contributions[index]
    if (!Object.hasOwn(input.contributions, index) || absent(contribution)) return unknown('missing-contribution')
    if (!Array.isArray(contribution) || contribution.length !== 2) return unsupported('invalid-contribution')
    for (let field = 0; field < 2; field++) if (!Object.hasOwn(contribution, field) || absent(contribution[field])) return unknown('missing-contribution-field')
    const [id, qualified] = contribution
    if (!isContribution(id) || typeof qualified !== 'boolean' || ids.has(id)) return unsupported('contribution-range')
    ids.add(id)
    if (qualified) {
      gathering += SOUL_GATHERING_CONTRIBUTIONS[id]
      if (id === 'soul-gathering-boost') multiplier = 1.5
    }
  }
  const count = (group: readonly SoulContribution[]) => group.filter((id) => ids.has(id)).length
  if (count(meleeContributions) > 1 || count(rangedContributions) > 1 || count(artifactContributions) > 3) return unsupported('contribution-slot-limit')
  return known({ gathering, multiplier })
}

export const SOUL_RANDOM_MODES = ['successes', 'seed', 'population'] as const
export type SoulRandomMode = typeof SOUL_RANDOM_MODES[number]
export interface SoulScenario {
  readonly kills: unknown
  readonly opportunities: unknown
  readonly start: unknown
  readonly maximum: unknown
  readonly affector: unknown
  readonly randomMode: unknown
  readonly successes?: unknown
  readonly seed?: unknown
  readonly target: unknown
  readonly cooldown: unknown
}
export interface SoulSuccessPopulation {
  readonly successes: readonly { readonly count: number; readonly weight: number }[]
  readonly stateCount: number
  readonly mode: SoulRandomMode
}
export interface ValidatedSoulScenario {
  readonly kills: number
  readonly opportunities: number
  readonly start: number
  readonly maximum: number
  readonly affector: 1 | 2
  readonly target: SoulArtifact
  readonly cooldown: boolean
  readonly population: SoulSuccessPopulation
}

/** All starting low-23-bit states, equal weight, uninterrupted draws of this stream.
 * The odd increment and multiplier ≡1 mod 4 give one full power-of-two cycle.
 */
function countSuccessWindows(opportunities: number): SoulSuccessPopulation['successes'] {
  if (opportunities === 0) return [{ count: 0, weight: LOW23_SIZE }]
  const histogram = new Uint32Array(opportunities + 1)
  let first = 0
  let last = 0
  let total = 0
  for (let i = 0; i < opportunities; i++) {
    last = nextSoulSeed(last) & LOW23_MASK
    total += Number(isSiphonSuccess(last))
  }
  for (let i = 0; i < LOW23_SIZE; i++) {
    histogram[total] = histogram[total]! + 1
    first = nextSoulSeed(first) & LOW23_MASK
    total -= Number(isSiphonSuccess(first))
    last = nextSoulSeed(last) & LOW23_MASK
    total += Number(isSiphonSuccess(last))
  }
  return Array.from(histogram, (weight, count) => ({ count, weight })).filter(({ weight }) => weight > 0)
}

export function prepareSoulScenario(input: unknown): SoulResult<ValidatedSoulScenario> {
  if (absent(input)) return unknown('missing-scenario-input')
  if (!plain(input, ['kills', 'opportunities', 'start', 'maximum', 'affector', 'randomMode', 'successes', 'seed', 'target', 'cooldown']))
    return unsupported('invalid-scenario-input')
  const { kills, opportunities, start, maximum, affector, randomMode, successes, seed, target, cooldown } = input
  if ([kills, opportunities, start, maximum, affector, randomMode, target, cooldown].some(absent)) return unknown('missing-scenario-input')
  if (Object.is(start, -0)) return unsupported('signed-zero-scenario-input')
  if (!integer(kills, 0, 10000) || !integer(opportunities, 0, 10000) || !half(maximum, .5, 300) || !half(start, 0, maximum)
    || (affector !== 1 && affector !== 2) || !isArtifact(target) || typeof cooldown !== 'boolean') return unsupported('scenario-range')
  let population: SoulSuccessPopulation
  if (randomMode === 'successes') {
    if (!absent(seed)) return unsupported('unexpected-seed')
    if (absent(successes)) return unknown('missing-successes')
    if (!integer(successes, 0, opportunities)) return unsupported('successes-range')
    population = { successes: [{ count: successes, weight: 1 }], stateCount: 1, mode: randomMode }
  } else if (randomMode === 'seed') {
    if (!absent(successes)) return unsupported('unexpected-successes')
    if (absent(seed)) return unknown('missing-seed')
    if (!integer(seed, 0, 0xffffffff)) return unsupported('seed-range')
    let current = seed
    let count = 0
    for (let i = 0; i < opportunities; i++) {
      current = nextSoulSeed(current)
      count += Number(isSiphonSuccess(current))
    }
    population = { successes: [{ count, weight: 1 }], stateCount: 1, mode: randomMode }
  } else if (randomMode === 'population') {
    if (!absent(seed) || !absent(successes)) return unsupported('unexpected-random-input')
    population = { successes: countSuccessWindows(opportunities), stateCount: LOW23_SIZE, mode: randomMode }
  } else return unsupported('random-mode')
  return known({ kills, opportunities, start, maximum, affector, target, cooldown, population })
}

export interface SoulCompositionEvaluation {
  readonly stateCount: number
  readonly readyStates: number
  readonly balanceMin: number
  readonly balanceMax: number
  readonly balanceHalfUnitsSum: bigint
  readonly gathering: number
  readonly multiplier: 1 | 1.5
  readonly siphonTier: 0 | 1 | 2 | 3
  readonly perApplication: number
}

/** Half-unit domain: each increment and capped balance is exactly representable
 * in binary32, so repeated unchanged additions can be counted without rounding
 * the accumulator to the integer read used only at the Artifact gate.
 */
export function evaluateSoulComposition(scenario: ValidatedSoulScenario, gathering: number, multiplier: 1 | 1.5,
  siphonTier: 0 | 1 | 2 | 3): SoulResult<SoulCompositionEvaluation> {
  if (!integer(gathering, 0, 16) || (multiplier !== 1 && multiplier !== 1.5) || !integer(siphonTier, 0, 3)) return unsupported('scenario-contribution-range')
  const perApplication = increment(gathering, multiplier)
  let balanceMin = scenario.maximum
  let balanceMax = 0
  let balanceHalfUnitsSum = 0n
  let readyStates = 0
  const targetThreshold = SOUL_ARTIFACTS[scenario.target]
  for (const { count, weight } of scenario.population.successes) {
    const attempts = scenario.affector * (scenario.kills + (siphonTier ? (2 * siphonTier - 1) * count : 0))
    const balance = Math.min(scenario.maximum, scenario.start + perApplication * attempts)
    balanceMin = Math.min(balanceMin, balance)
    balanceMax = Math.max(balanceMax, balance)
    balanceHalfUnitsSum += BigInt(balance * 2) * BigInt(weight)
    if (!scenario.cooldown && targetAffordable(balance, targetThreshold)) readyStates += weight
  }
  return known({ stateCount: scenario.population.stateCount, readyStates, balanceMin, balanceMax, balanceHalfUnitsSum,
    gathering, multiplier, siphonTier, perApplication })
}
