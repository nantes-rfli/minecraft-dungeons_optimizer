import support from '../../../research/runtime/recovery-composition-support.json' with { type: 'json' }
const claims = { request: 'recovery.composition.request', apply: 'recovery.composition.health-write', sequence: 'recovery.composition.ordered-events' } as const
function granted<K extends keyof typeof claims>(key: K) {
  const manifest = support as { schemaVersion?: number; revision?: string; claims?: { [P in K]?: unknown } } | null
  return manifest?.schemaVersion === 1 && manifest.revision === 'recovery-composition-v1' && manifest.claims?.[key] === claims[key] ? claims[key] : undefined
}
export const RECOVERY_COMPOSITION_GRANTS = { request: granted('request'), apply: granted('apply'), sequence: granted('sequence') }
