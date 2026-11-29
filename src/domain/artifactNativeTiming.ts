import model from '../../research/domain/artifact-native-timing.json' with { type: 'json' }

export const ARTIFACT_NATIVE_TIMING_REFERENCE = {
  gameVersion: model.gameVersion,
  build: model.build,
  context: model.context,
} as const

type ArtifactId = keyof typeof model.profiles

export interface ConditionalArtifactTimingInput {
  readonly artifactId: ArtifactId
  readonly gameVersion: string
  readonly build: string
  readonly context: string
  readonly internalPowerBits?: string
  readonly statusDurationMagnitude?: number
  readonly cooldown?: {
    readonly multiplier: number
    readonly overrideSeconds: number
  }
}

const F = Math.fround
const minNormalF32 = 2 ** -126
const bitsView = new DataView(new ArrayBuffer(4))

function fromBits(bits: number) {
  bitsView.setUint32(0, bits, true)
  return bitsView.getFloat32(0, true)
}

const powerDivisor = fromBits(0x4127b7b8)
const durationRate = F(18 * fromBits(0x3e1c9c9c))

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function normalOrZero(value: number) {
  return Number.isFinite(value) && (value === 0 || Math.abs(value) >= minNormalF32)
}

function toSupportedFloat32(value: unknown) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return
  const rounded = F(value)
  if (normalOrZero(rounded) && (rounded !== 0 || value === 0)) return rounded
}

function unknown(reason: string) {
  return { state: 'unknown' as const, reason }
}

function unsupported(reason: string) {
  return { state: 'unsupported' as const, reason }
}

function seconds(value: number, consumer: string) {
  return { state: 'known' as const, seconds: value, consumer }
}

function durationInput(bits: unknown, profile: (typeof model.profiles)[ArtifactId]) {
  if (bits === undefined) return unknown('missing-internal-item-power-bits')
  if (typeof bits !== 'string' || bits.length !== 8 || !/^[a-fA-F0-9]{8}$/.test(bits)) {
    return unsupported('expected-eight-hex-digits-of-internal-item-power')
  }
  const power = fromBits(Number.parseInt(bits, 16))
  if (!normalOrZero(power) || power < 0 || power > 100) {
    return unsupported('internal-item-power-outside-reference-range')
  }
  const normalized = F(F(power - 1) / powerDivisor)
  const scaled = F(normalized * durationRate)
  const scalar = F(F(Math.max(0, scaled) * F(0.25)) + F(1))
  return seconds(F(profile.durationBaseSeconds * scalar), profile.durationConsumer)
}

function customDuration(duration: ReturnType<typeof durationInput>, capture: string | null, value: unknown) {
  if (capture === null) return unsupported('no-status-duration-capture-in-this-reference')
  if (duration.state !== 'known') return duration
  if (value === undefined) return unknown('missing-effective-status-duration-magnitude')
  const magnitude = toSupportedFloat32(value)
  if (magnitude === undefined || magnitude <= 0) {
    return unsupported('status-duration-magnitude-outside-positive-reference-domain')
  }
  const result = F(magnitude * duration.seconds)
  if (!normalOrZero(result) || result <= 0) return unsupported('status-duration-product-outside-reference-domain')
  return seconds(result, capture)
}

function cooldownCandidate(value: unknown, profile: (typeof model.profiles)[ArtifactId]) {
  if (value === undefined) return unknown('missing-effective-cooldown-inputs')
  if (!isRecord(value)) return unsupported('invalid-effective-cooldown-inputs')
  if (value.multiplier === undefined || value.overrideSeconds === undefined) {
    return unknown('missing-effective-cooldown-multiplier-or-override')
  }
  const multiplier = toSupportedFloat32(value.multiplier)
  const override = toSupportedFloat32(value.overrideSeconds)
  if (multiplier === undefined || multiplier < 0 || override === undefined) {
    return unsupported('cooldown-attributes-outside-reference-domain')
  }
  const product = F(profile.cooldownBaseSeconds * multiplier)
  if (!normalOrZero(product)) return unsupported('cooldown-product-outside-reference-domain')
  return seconds(override > 0 && override < product ? override : product, profile.cooldownContext)
}

/** Conditional Native reference only. The results stop at named inputs/writes and are not Optimizer evidence. */
export function calculateConditionalArtifactTiming(request: unknown) {
  const runtimePromotion = model.runtimePromotion
  if (!isRecord(request)) return { ...unsupported('invalid-reference-request'), runtimePromotion }
  const { artifactId, context, gameVersion, build } = request
  if ([artifactId, context, gameVersion, build].some((value) => value === undefined)) {
    return { ...unknown('missing-artifact-version-build-or-context'), runtimePromotion }
  }
  if (typeof artifactId !== 'string' || !Object.hasOwn(model.profiles, artifactId)
    || context !== model.context || gameVersion !== model.gameVersion || build !== model.build) {
    return { ...unsupported('outside-reviewed-artifact-build-or-context'), runtimePromotion }
  }
  const profile = model.profiles[artifactId as ArtifactId]
  const initialDuration = durationInput(request.internalPowerBits, profile)
  const statusDuration = customDuration(initialDuration, profile.customDurationCapture, request.statusDurationMagnitude)
  const cooldown = cooldownCandidate(request.cooldown, profile)
  return {
    state: 'reference' as const,
    runtimePromotion,
    evidenceStatus: 'derived' as const,
    gameVersion,
    build,
    artifactId,
    nativeClass: profile.nativeClass,
    durationInput: initialDuration,
    customStatusDuration: statusDuration,
    cooldownCandidate: cooldown,
    effectiveDuration: unknown('effect-state-and-delivery-not-established'),
    nextAcceptedUse: unknown('cooldown-state-and-input-order-not-established'),
  }
}
