import support from '../../../research/runtime/damage-composition-support.json' with { type: 'json' }
const claims = {
  coefficient: 'damage.composition.coefficient', hit: 'damage.composition.signed-hit', card: 'damage.composition.neutral-card',
  inverse: 'damage.composition.card-inverse', guardian: 'damage.composition.guardian-supercharge',
} as const
function approved<K extends keyof typeof claims>(key: K) {
  const manifest = support as { schemaVersion?: number; revision?: string; claims?: { [P in K]?: unknown } } | null
  return manifest?.schemaVersion === 1 && manifest.revision === 'damage-composition-v1' && manifest.claims?.[key] === claims[key] ? claims[key] : undefined
}
export const DAMAGE_COMPOSITION_GRANTS = { coefficient: approved('coefficient'), hit: approved('hit'), card: approved('card'),
  inverse: approved('inverse'), guardian: approved('guardian') }
