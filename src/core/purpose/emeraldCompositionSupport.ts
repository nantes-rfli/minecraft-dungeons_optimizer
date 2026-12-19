import support from '../../../research/runtime/emerald-composition-support.json' with { type: 'json' }

const claims = {
  selection: 'emerald.drop.selection',
  quantity: 'emerald.drop.quantity',
  lucky: 'emerald.lucky.generation',
} as const

function approved<K extends keyof typeof claims>(key: K) {
  const manifest = support as { schemaVersion?: number; revision?: string; claims?: { [P in K]?: unknown } } | null
  return manifest?.schemaVersion === 1 && manifest.revision === 'emerald-composition-v1' && manifest.claims?.[key] === claims[key]
    ? claims[key] : undefined
}

export const EMERALD_COMPOSITION_GRANTS = {
  selection: approved('selection'), quantity: approved('quantity'), lucky: approved('lucky'),
}
