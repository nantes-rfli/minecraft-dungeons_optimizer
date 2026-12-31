import snapshot from '../../research/source-harvest/snapshots/dungeons-tools-2026-09-06.json' with { type: 'json' }

export type MeleeIntrinsicOwnershipEvidence = Pick<typeof snapshot, 'schemaVersion' | 'targetGameVersion' | 'claims' | 'sources'>

export function buildMeleeIntrinsicOwnershipEvidence(
  source: MeleeIntrinsicOwnershipEvidence = snapshot,
): MeleeIntrinsicOwnershipEvidence {
  return {
    schemaVersion: source.schemaVersion,
    targetGameVersion: source.targetGameVersion,
    claims: source.claims.filter(({ entityId, property }) =>
      entityId.startsWith('melee-weapon:') && property === 'intrinsicMechanicOwnership'),
    sources: source.sources.filter(({ id }) => id.startsWith('external-dungeons-tools:melee-weapon:')),
  }
}
