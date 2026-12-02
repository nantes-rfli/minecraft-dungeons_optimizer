import { ADDITIONAL_ARTIFACT_TIMING_SCOPE } from './additionalArtifactNativeTiming.ts'

export const GONG_SEARCH_RADIUS_SCOPE = {
  ...ADDITIONAL_ARTIFACT_TIMING_SCOPE,
  artifactId: 'gong-of-weakening',
  context: 'windows-x64-gong-ordinary-target-search',
} as const
export const GONG_SEARCH_RADIUS_TERMINAL = 'gong-target-search-radius-argument'
export const GONG_SEARCH_RADIUS_FIELDS = ['internalPowerBits', 'searchContextConfirmed'] as const

type GongSearchRadiusField = (typeof GONG_SEARCH_RADIUS_FIELDS)[number]
export type GongSearchRadiusRequest = Readonly<Partial<
  Record<keyof typeof GONG_SEARCH_RADIUS_SCOPE | GongSearchRadiusField, unknown>
>>

const F = Math.fround
const word = new DataView(new ArrayBuffer(4))

function fromBits(bits: number) {
  word.setUint32(0, bits)
  return word.getFloat32(0)
}

const powerDivisor = fromBits(0x4127b7b8)
const powerRate = F(18 * fromBits(0x3e1c9c9c))

export function calculateGongSearchRadiusNative(request: GongSearchRadiusRequest) {
  if (Object.entries(GONG_SEARCH_RADIUS_SCOPE).some(([name, value]) => {
    const actual = request[name as keyof typeof GONG_SEARCH_RADIUS_SCOPE]
    return actual !== undefined && actual !== value
  }) || (request.searchContextConfirmed !== undefined && request.searchContextConfirmed !== true)) {
    return { state: 'unsupported', reason: 'outside-reviewed-gong-search-context' } as const
  }
  const { internalPowerBits, searchContextConfirmed } = request
  if (Object.keys(GONG_SEARCH_RADIUS_SCOPE).some((name) => request[name as keyof typeof GONG_SEARCH_RADIUS_SCOPE] === undefined)
    || internalPowerBits === undefined || searchContextConfirmed === undefined) {
    return { state: 'unknown', reason: 'missing-gong-search-inputs' } as const
  }

  if (typeof internalPowerBits !== 'string' || internalPowerBits.length !== 8 || !/^[\da-f]+$/i.test(internalPowerBits)) {
    return { state: 'unsupported', reason: 'expected-eight-hex-digits-of-internal-item-power' } as const
  }
  const power = fromBits(Number.parseInt(internalPowerBits, 16))
  if (!Number.isFinite(power) || power > 100 || (power !== 0 && power < 2 ** -126)) {
    return { state: 'unsupported', reason: 'internal-item-power-outside-reference-range' } as const
  }

  const normalized = F(F(power - 1) / powerDivisor)
  const scaling = Math.max(0, F(normalized * powerRate))
  const divisor = F(1 + F(scaling * F(0.33)))
  const factor = F(1 + F(F(0.75) - F(F(0.75) / divisor)))
  // The target query converts the Float radius to int32 and back before the call.
  const radius = F(Math.trunc(F(500 * factor)))
  return { state: 'known', terminal: GONG_SEARCH_RADIUS_TERMINAL, radius } as const
}
