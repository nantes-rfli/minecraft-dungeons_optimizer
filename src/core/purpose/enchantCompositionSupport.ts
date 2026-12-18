import support from '../../../research/runtime/enchant-composition-support.json' with { type: 'json' }

const expectedClaims = {
  enumeration: 'enchant.equipment.enumerated-records',
  aggregation: 'enchant.equipment.normal-context-aggregation',
  selection: 'enchant.selection.next-normal-tier',
} as const

function approvedClaim<K extends keyof typeof expectedClaims>(key: K) {
  const value = support as { schemaVersion?: unknown; revision?: unknown; claims?: { [P in K]?: unknown } } | null
  if (value?.schemaVersion === 1 && value.revision === 'enchant-composition-v1' && value.claims?.[key] === expectedClaims[key]) {
    return expectedClaims[key]
  }
}

export const ENCHANT_COMPOSITION_GRANTS = {
  enumeration: approvedClaim('enumeration'),
  aggregation: approvedClaim('aggregation'),
  selection: approvedClaim('selection'),
}
