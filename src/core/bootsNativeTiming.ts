import support from '../../research/runtime/artifact-native-timing-support.json' with { type: 'json' }
import { BOOTS_TIMING_SCOPE, calculateBootsNativeTiming, type BootsTimingRequest } from '../domain/bootsNativeTiming.ts'

export { BOOTS_TIMING_SCOPE }
const claims: Partial<Record<'customDuration' | 'cooldownGetter', string>> = support.claims
const inactive = { state: 'unknown', reason: 'claim-not-promoted' } as const

export function calculateBootsTiming(request: BootsTimingRequest) {
  const result = calculateBootsNativeTiming(request)
  return {
    customDuration: claims.customDuration ? result.customDuration : inactive,
    cooldownGetter: claims.cooldownGetter ? result.cooldownGetter : inactive,
  }
}
