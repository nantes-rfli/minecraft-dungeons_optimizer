import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import phase8c from '../research/runtime/phase8c-limited-dr-validation.json' with { type: 'json' }
import regressionArtifact from '../research/runtime/runtime-promotion-regression.json' with { type: 'json' }
import bundleArtifact from '../research/runtime/runtime-promotion-bundles.json' with { type: 'json' }
import { buildRuntimePromotionManifest, collectRuntimePromotionErrors, collectRuntimePromotionRegressionSourceErrors, PROMOTION_ARTIFACT_KINDS, type PromotionBundle } from '../src/research/runtimePromotion.ts'
import { resolveNativeProductRegressions, type NativeProductRegressionArtifact } from './native-product-regression-runs.ts'
import { loadNativeAdoptions, readPromotionPin } from './runtime-native-promotion.ts'
import { recoveryCompositionGrants } from './recovery-composition-promotion.ts'
import { damageCompositionGrants } from './damage-composition-promotion.ts'
import { cooldownCompositionGrants } from './cooldown-composition-promotion.ts'
import { soulCompositionGrants } from './soul-composition-promotion.ts'
import { emeraldCompositionGrants } from './emerald-composition-promotion.ts'
import { enchantCompositionGrants } from './enchant-composition-promotion.ts'
import { requireCardEffectPurposePromotion } from './card-effect-purpose-promotion.ts'
import { requireInventoryPurposePromotion } from './inventory-purpose-promotion.ts'
import { requireLoadoutPurposePromotion } from './loadout-purpose-promotion.ts'
import { requireDamageTrialPromotion } from './damage-trial-promotion.ts'
import { requireSharpnessPlanPromotion } from './sharpness-plan-promotion.ts'
import { requirePurposeEvaluationPromotions } from './purpose-evaluation-promotion.ts'

const root = fileURLToPath(new URL('..', import.meta.url))
const manifestArtifactPath = 'research/runtime/runtime-promotion-manifest.json'
const regressionArtifactPath = 'research/runtime/runtime-promotion-regression.json'

export function buildCurrentRuntimePromotionManifest() {
  const decision = phase8c.adoptionDecision
  const regressions = resolveNativeProductRegressions(regressionArtifact as NativeProductRegressionArtifact)
  const promotions = bundleArtifact as readonly PromotionBundle[]
  const candidates = [{
    targetId: 'defense.damage-taken-composition',
    targetKind: 'mechanic' as const,
    decisionRef: 'research/runtime/phase8c-limited-dr-validation.json#/adoptionDecision',
    outcome: decision.decision === 'adopt' ? 'accepted' as const : decision.decision === 'reject' ? 'rejected' as const : 'held' as const,
    gameVersion: phase8c.plan.gameVersion,
    valueStatus: 'known' as const,
    blockers: decision.blockers,
  }, ...loadNativeAdoptions(regressions, promotions)]
  return buildRuntimePromotionManifest({
    gameVersion: phase8c.plan.gameVersion,
    candidates: candidates.map((candidate) => {
      const index = regressions.findIndex((result) => result.targetId === candidate.targetId)
      const regression = regressions[index]
      assert(regression, `${candidate.targetId}: regression result missing`)
      return {
        ...candidate,
        regression: regression.status,
        regressionRef: `${regressionArtifactPath}#/targets/${index}`,
        regressionGameVersion: regression.gameVersion,
        regressionSourceRef: regression.sourceRef,
      }
    }),
    promotions,
  })
}

function report(manifest: ReturnType<typeof buildCurrentRuntimePromotionManifest>): string {
  const rows = manifest.candidates.map((candidate) => `| ${candidate.targetId} | ${candidate.targetKind} | ${candidate.outcome} | ${candidate.regression} | ${candidate.eligibility.status} | ${candidate.eligibility.reasons.join('<br>')} | [decision](../${candidate.decisionRef}) · [regression](../${candidate.regressionRef}) |`).join('\n')
  return `# Runtime Promotion Pipeline\n\nP3で固定した、parameter / mechanic単位のruntime昇格契約。正本は[machine-readable manifest](../research/runtime/runtime-promotion-manifest.json)。\n\n## Current state\n\nCandidate ${manifest.summary.candidates} · Eligible ${manifest.summary.eligible} · Promoted ${manifest.summary.promoted}。各対象のcoverageはatomic bundleのcoverage成果物で確認する。\n\n| Target | Kind | Adoption | Regression | Eligibility | Reasons | Sources |\n| --- | --- | --- | --- | --- | --- | --- |\n${rows}\n\n## Independent gates\n\n[決定論的 Native Evidence](./native-deterministic-evidence.md) は明示入力と終端ごとのR3採否を用いる。独立oracle・holdout・認証資料と現行evaluatorの一致は別に監査する。\n\nResearch AdoptionDecisionとProduct Regressionは独立したgateであり、acceptedになっただけではeligibleにならない。AdoptionDecisionがaccepted、対象版が一致、値が既知、Research blockerが空、独立したProduct regression sourceがpassedの場合だけeligibleになる。\n\n## Atomic promotion contract\n\neligibleになった対象は同じpromotion bundleで次の5成果物をすべて宣言し、それぞれのSHA-256を固定する。\n\n${PROMOTION_ARTIFACT_KINDS.map((kind) => `- \`${kind}\``).join('\n')}\n\n欠落、内容drift、decision参照の不一致、regression sourceとの不一致、非eligible対象のbundle、eligible対象のbundle未登録はauditで拒否する。rollbackは対象commitのrevertを基本契約とする。未検証値を0や1として登録せず、support分類やGap closeを自動推定しない。\n\n## First promotion procedure\n\n1. R3でparameter / mechanic単位のaccepted decisionを保存する。\n2. Product側のruntime変更とregressionを準備する。\n3. regressionを実行し、結果とprovenanceをmachine-readable regression sourceへ保存する。\n4. eligibilityを再評価し、全gateを通った対象だけをeligibleにする。\n5. eligible対象についてruntime、support manifest、利用者向け説明、coverage、regressionの5ファイルとSHA-256、support level、rollback noteを同じpromotion bundleへ登録する。\n6. \`npm run audit:runtime-promotion\`と関連audit、test、lint、buildを通す。\n7. P3Bの最初のeligible単位をreference implementationとして記録する。

## Independent Existing Limited Mechanic Reuse

This is a **separate conditional P4 path**, not a Promotion candidate or an exemption for new formulas. See [ADR 0002](./adr/0002-limited-runtime-reuse.md).

An already-Limited calculation may be reused for another source-backed equipment identity only after exact parameter/value/version, mechanic/channel/scope/inheritance, noninheritance of donor-only effects, and rejection of unverified interaction are reviewed. Explicit per-target Evidence classification, support manifest and positive/negative/preservation tests are required. An unclassified target cannot be evaluated. This path does **not** change R3 acceptance, P3B, Product regression, the five-hash promotion bundle, or Candidate/Eligible/Promoted totals. Outside the existing Limited model's boundary, use New Mechanic Promotion (A).
\n`
}

const manifest = buildCurrentRuntimePromotionManifest()
const purposeGrants = requirePurposeEvaluationPromotions() + enchantCompositionGrants().length + emeraldCompositionGrants().length + soulCompositionGrants().length + cooldownCompositionGrants().length + damageCompositionGrants().length + recoveryCompositionGrants().length
const cardEffectGrants = requireCardEffectPurposePromotion()
const inventoryPurposeGrants = requireInventoryPurposePromotion()
const loadoutPurposeGrants = requireLoadoutPurposePromotion()
requireSharpnessPlanPromotion(manifest)
requireDamageTrialPromotion(manifest)
const manifestText = `${JSON.stringify(manifest, null, 2)}\n`
const reportText = report(manifest)
const outputs = new Map([
  [manifestArtifactPath, manifestText],
  ['docs/runtime-promotion-pipeline.md', reportText],
])
assert.deepEqual(collectRuntimePromotionErrors(manifest), [])
assert.deepEqual(collectRuntimePromotionRegressionSourceErrors(manifest, regressionArtifact as NativeProductRegressionArtifact, regressionArtifactPath), [])
for (const promotion of manifest.promotions) for (const kind of PROMOTION_ARTIFACT_KINDS) {
  readPromotionPin(promotion.artifacts[kind])
}
if (process.argv.includes('--write')) for (const [file, contents] of outputs) fs.writeFileSync(path.join(root, file), contents)
for (const [file, contents] of outputs) assert.equal(fs.readFileSync(path.join(root, file), 'utf8'), contents, `${file} drift; run generate:runtime-promotion`)
console.log(`Runtime promotion audit passed: candidates ${manifest.summary.candidates}, eligible ${manifest.summary.eligible}, promoted ${manifest.summary.promoted}; atomic artifacts ${PROMOTION_ARTIFACT_KINDS.length}.`)
console.log(`Purpose evaluation audit passed: ${purposeGrants} Native consumer grants, ${cardEffectGrants} card effect grants, ${inventoryPurposeGrants} Inventory purpose grants, ${loadoutPurposeGrants} loadout purpose grants.`)
