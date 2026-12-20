import support from '../../../research/runtime/soul-composition-support.json' with { type: 'json' }

const claims = {
  capture: 'soul.composition.capture', siphon: 'soul.composition.siphon', gathering: 'soul.composition.gathering',
  gate: 'soul.composition.artifact-gate', affector: 'soul.composition.affector',
} as const
export const SOUL_COMPOSITION_SURFACE = '/purpose/inventory'

function approved<K extends keyof typeof claims>(key: K) {
  const manifest = support as { schemaVersion?: number; revision?: string; claims?: { [P in K]?: unknown } } | null
  return manifest?.schemaVersion === 1 && manifest.revision === 'soul-composition-v1' && manifest.claims?.[key] === claims[key]
    ? claims[key] : undefined
}

export const SOUL_COMPOSITION_GRANTS = {
  capture: approved('capture'), siphon: approved('siphon'), gathering: approved('gathering'),
  gate: approved('gate'), affector: approved('affector'),
}
