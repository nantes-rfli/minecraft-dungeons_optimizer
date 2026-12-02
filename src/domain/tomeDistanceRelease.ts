import { ADDITIONAL_ARTIFACT_TIMING_SCOPE } from './additionalArtifactNativeTiming.ts'

export const TOME_DISTANCE_RELEASE_SCOPE = {
  ...ADDITIONAL_ARTIFACT_TIMING_SCOPE,
  artifactId: 'enchanters-tome',
  context: 'windows-x64-tome-authority-single-tracked-target-distance-sweep',
} as const
export const TOME_DISTANCE_RELEASE_TERMINAL = 'tome-tracked-target-distance-release-flag'
export const TOME_DISTANCE_RELEASE_FIELDS = ['ownerX', 'ownerY', 'targetX', 'targetY', 'distanceSweepContextConfirmed'] as const

type TomeDistanceReleaseField = (typeof TOME_DISTANCE_RELEASE_FIELDS)[number]
export type TomeDistanceReleaseRequest = Readonly<Partial<
  Record<keyof typeof TOME_DISTANCE_RELEASE_SCOPE | TomeDistanceReleaseField, unknown>
>>

const F = Math.fround
const minNormalF32 = 2 ** -126
const releaseDistance = 1500

function supportedPosition(value: unknown) {
  if (typeof value !== 'number') return undefined
  const rounded = F(value)
  if (Number.isFinite(rounded) && (Math.abs(rounded) >= minNormalF32 || value === 0)) return rounded
}

export function calculateTomeDistanceReleaseNative(request: TomeDistanceReleaseRequest) {
  if (Object.entries(TOME_DISTANCE_RELEASE_SCOPE).some(([name, value]) => {
    const actual = request[name as keyof typeof TOME_DISTANCE_RELEASE_SCOPE]
    return actual !== undefined && actual !== value
  }) || (request.distanceSweepContextConfirmed !== undefined && request.distanceSweepContextConfirmed !== true)) {
    return { state: 'unsupported', reason: 'outside-reviewed-tome-distance-sweep' } as const
  }
  if (Object.keys(TOME_DISTANCE_RELEASE_SCOPE).some((name) => request[name as keyof typeof TOME_DISTANCE_RELEASE_SCOPE] === undefined)
    || TOME_DISTANCE_RELEASE_FIELDS.some((name) => request[name] === undefined)) {
    return { state: 'unknown', reason: 'missing-tome-distance-sweep-inputs' } as const
  }

  const ownerX = supportedPosition(request.ownerX)
  const ownerY = supportedPosition(request.ownerY)
  const targetX = supportedPosition(request.targetX)
  const targetY = supportedPosition(request.targetY)
  if (ownerX === undefined || ownerY === undefined || targetX === undefined || targetY === undefined) {
    return { state: 'unsupported', reason: 'position-outside-reference-domain' } as const
  }

  const dy = F(targetY - ownerY)
  const dx = F(targetX - ownerX)
  const distance = F(Math.sqrt(F(F(dy * dy) + F(dx * dx))))
  if (!Number.isFinite(distance)) return { state: 'unsupported', reason: 'distance-outside-reference-domain' } as const
  return { state: 'known', terminal: TOME_DISTANCE_RELEASE_TERMINAL, removalRequested: distance > releaseDistance } as const
}
