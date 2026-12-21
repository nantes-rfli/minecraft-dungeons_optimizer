import support from '../../../research/runtime/cooldown-composition-support.json' with { type: 'json' }

const claims = {
  level: 'cooldown.celerity.level', card: 'cooldown.artifact.native-base',
  formatter: 'cooldown.artifact.description-argument', composition: 'cooldown.artifact.division-composition',
} as const
export const COOLDOWN_COMPOSITION_SURFACE = '/purpose/inventory'

function approved<K extends keyof typeof claims>(key: K) {
  const manifest = support as { schemaVersion?: number; revision?: string; claims?: { [P in K]?: unknown } } | null
  return manifest?.schemaVersion === 1 && manifest.revision === 'cooldown-composition-v1' && manifest.claims?.[key] === claims[key]
    ? claims[key] : undefined
}
export const COOLDOWN_COMPOSITION_GRANTS = {
  level: approved('level'), card: approved('card'), formatter: approved('formatter'), composition: approved('composition'),
}
