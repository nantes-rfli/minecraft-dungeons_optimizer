import assert from 'node:assert/strict'
import support from '../research/runtime/loadout-purpose-support.json' with { type: 'json' }
import coverage from '../research/runtime/loadout-purpose-coverage.json' with { type: 'json' }
import bundleRecord from '../research/runtime/loadout-purpose-bundle.json' with { type: 'json' }
import { LOADOUT_PURPOSE_EFFECTS, LOADOUT_PURPOSE_REVISION } from '../src/core/purpose/loadoutPurposeSupport.ts'
import { CARD_EFFECT_GAME_VERSION, CARD_EFFECTS } from '../src/domain/equipmentCardEffects.ts'
import { PROMOTION_ARTIFACT_KINDS, type PromotionArtifact } from '../src/research/runtimePromotion.ts'
import { readPromotionPin } from './runtime-native-promotion.ts'

const paths = {
  runtime: 'src/core/purpose/purposeLoadouts.ts',
  'support-manifest': 'research/runtime/loadout-purpose-support.json',
  explanation: 'docs/loadout-purpose.md',
  coverage: 'research/runtime/loadout-purpose-coverage.json',
  regression: 'e2e/purpose-loadouts.spec.ts',
} as const

const dependencies = [
  'src/core/purpose/inventoryPurpose.ts',
  'src/core/purpose/inventoryPurposeSupport.ts',
  'src/core/purpose/cardEffects.ts',
  'src/core/purpose/cardEffectSupport.ts',
  'src/domain/equipmentCardEffects.ts',
  'src/data/equipmentCatalog.ts',
  'src/data/enchantmentCatalog.ts',
  'research/runtime/inventory-purpose-support.json',
]
const parentAttestation = 'research/runtime/inventory-purpose-bundle.json'
const productPaths = [...Object.values(paths), ...dependencies, 'src/core/purpose/loadoutPurposeSupport.ts',
  'src/screens/InventoryLoadoutPanel.tsx', 'src/screens/InventoryPurposePage.tsx',
  'src/screens/cardPurposePresentation.ts', 'src/inventory/storage.ts', 'src/inventory/gridPresentation.ts',
]

interface LoadoutPurposeBundle {
  readonly revision: string
  readonly surface: string
  readonly effectIds: readonly string[]
  readonly artifacts: Readonly<Record<keyof typeof paths, PromotionArtifact>>
  readonly review: {
    readonly gameVersion: string
    readonly decision: string
    readonly reviewer: string
    readonly implementer: string
    readonly reviewedAt: string
    readonly evidence: readonly PromotionArtifact[]
  }
  readonly regression: {
    readonly author: string
    readonly runner: string
    readonly harness: string
    readonly passedAt: string
    readonly testsPassed: number
    readonly testedArtifacts: readonly PromotionArtifact[]
  }
  readonly rollback: { readonly strategy: string; readonly note: string }
}

const sorted = (values: readonly string[]) => [...values].sort()
function validatePins(pins: readonly PromotionArtifact[], paths: readonly string[]) {
  assert.deepEqual(sorted(pins.map(({ path }) => path)), sorted(paths), 'Loadout purpose pin paths drift')
  for (const pin of pins) readPromotionPin(pin)
}

export function requireLoadoutPurposePromotion() {
  const effects = LOADOUT_PURPOSE_EFFECTS
  assert.equal(support.schemaVersion, 1, 'Unknown loadout purpose support schema')
  assert.equal(support.revision, LOADOUT_PURPOSE_REVISION, 'Loadout purpose support revision drift')
  assert.deepEqual(sorted(support.effectIds), sorted(effects), 'Loadout purpose effects must have active parent consumer grants')
  assert.deepEqual(coverage, {
    schemaVersion: 1, revision: LOADOUT_PURPOSE_REVISION, effectIds: effects,
    purposes: [...new Set(effects.map((id) => CARD_EFFECTS[id].purpose))].sort(),
    requiredSlots: ['melee', 'ranged', 'armor'], artifactCount: [0, 1, 2, 3],
    distinctArtifactTypes: true, selectedEnchantmentsOnly: true,
  }, 'Loadout purpose coverage drift')

  assert.equal(bundleRecord.schemaVersion, 1, 'Unknown loadout purpose bundle schema')
  const bundle = bundleRecord.bundle as LoadoutPurposeBundle | null
  if (!effects.length) {
    assert.equal(bundle, null, 'Withdraw the loadout purpose bundle with its grants')
    return 0
  }
  assert.ok(bundle && bundle.revision === LOADOUT_PURPOSE_REVISION && bundle.surface === '/purpose/inventory'
    && bundle.rollback.strategy === 'revert-commit' && bundle.rollback.note.trim(), 'Loadout purpose requires an atomic bundle')
  assert.deepEqual(sorted(bundle.effectIds), sorted(effects), 'Loadout purpose bundle and grants differ')
  const { review, regression } = bundle
  assert.ok(review.decision === 'accepted' && review.gameVersion === CARD_EFFECT_GAME_VERSION && review.reviewer.trim()
    && review.implementer.trim() && review.reviewer !== review.implementer && Number.isFinite(Date.parse(review.reviewedAt)),
  'Independent loadout purpose R3 required')
  validatePins(review.evidence, [paths.runtime, paths.explanation, ...dependencies, parentAttestation])
  for (const kind of PROMOTION_ARTIFACT_KINDS) {
    const pin: PromotionArtifact = bundle.artifacts[kind]
    assert.equal(pin.path, paths[kind], 'Loadout purpose artifact path drift')
    readPromotionPin(pin)
  }
  assert.ok(regression.harness === 'playwright-chromium' && regression.author.trim() && regression.runner.trim()
    && ![review.reviewer, review.implementer].includes(regression.author)
    && ![review.reviewer, review.implementer].includes(regression.runner)
    && Number.isFinite(Date.parse(regression.passedAt)) && Number.isSafeInteger(regression.testsPassed)
    && regression.testsPassed > 0, 'Independent loadout purpose Product regression required')
  validatePins(regression.testedArtifacts, productPaths)
  return effects.length
}
