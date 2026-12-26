# Runtime Promotion Pipeline

P3で固定した、parameter / mechanic単位のruntime昇格契約。正本は[machine-readable manifest](../research/runtime/runtime-promotion-manifest.json)。

## Current state

Candidate 68 · Eligible 66 · Promoted 66。各対象のcoverageはatomic bundleのcoverage成果物で確認する。

| Target | Kind | Adoption | Regression | Eligibility | Reasons | Sources |
| --- | --- | --- | --- | --- | --- | --- |
| defense.damage-taken-composition | mechanic | held | not-run | ineligible | adoption-held<br>regression-not-run<br>blocker:insufficient-independent-holdout:baseline<br>blocker:insufficient-independent-holdout:armor-35<br>blocker:insufficient-independent-holdout:iron-hide<br>blocker:insufficient-independent-holdout:guarding-strike<br>blocker:insufficient-independent-holdout:armor-iron<br>blocker:insufficient-independent-holdout:armor-guarding<br>blocker:insufficient-independent-holdout:iron-guarding<br>blocker:insufficient-independent-holdout:armor-iron-guarding<br>blocker:no-eligible-independent-raw-trace | [decision](../research/runtime/phase8c-limited-dr-validation.json#/adoptionDecision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/0) |
| artifact.boots-of-swiftness.custom-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/0/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/1) |
| artifact.boots-of-swiftness.cooldown-getter | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/1/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/2) |
| artifact.gong-of-weakening.ordinary-cooldown-getter | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/2/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/3) |
| artifact.totem-of-shielding.ordinary-cooldown-getter | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/3/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/4) |
| artifact.shadow-shifter.initial-cooldown-candidate | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/4/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/5) |
| artifact.enchanters-tome.maintenance-timer-rate | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/5/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/6) |
| artifact.totem-of-shielding.shield-actor-timer-input | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/6/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/7) |
| artifact.enchanters-tome.ordinary-cooldown-getter | mechanic | held | not-run | ineligible | adoption-held<br>value-unknown<br>regression-not-run<br>blocker:missing-tome-specific-ordinary-getter-dispatch | [decision](../research/runtime/deterministic-native-adoption.json#/claims/7/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/8) |
| artifact.shadow-shifter.self-effect-spec-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/8/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/9) |
| artifact.shadow-shifter.custom-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/9/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/10) |
| artifact.gong-of-weakening.target-debuff-spec-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/10/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/11) |
| artifact.gong-of-weakening.custom-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/11/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/12) |
| armor.hunter-s-armor.ordinary-arrow-pickup-bonus | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/12/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/13) |
| armor.guard-s-armor.ordinary-arrow-pickup-bonus | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/13/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/14) |
| armor.archer-s-armor.ordinary-arrow-pickup-bonus | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/14/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/15) |
| artifact.boots-of-swiftness.qualified-item-cooldown-division | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/15/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/16) |
| artifact.gong-of-weakening.qualified-item-cooldown-division | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/16/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/17) |
| artifact.totem-of-shielding.qualified-item-cooldown-division | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/17/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/18) |
| artifact.shadow-shifter.qualified-item-cooldown-division | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/18/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/19) |
| ranged.bow.single-projectile-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/19/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/20) |
| ranged.shortbow.single-projectile-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/20/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/21) |
| ranged.longbow.single-projectile-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/21/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/22) |
| ranged.power-bow.single-projectile-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/22/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/23) |
| ranged.heavy-crossbow.single-projectile-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/23/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/24) |
| armor.plate-armor.id19-dodge-recharge-base-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/24/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/25) |
| armor.reinforced-mail.id19-dodge-recharge-base-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/25/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/26) |
| armor.full-metal-armor.id19-dodge-recharge-base-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/26/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/27) |
| armor.cauldron-armor.id19-dodge-recharge-base-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/27/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/28) |
| armor.stalwart-armor.id19-dodge-recharge-base-duration | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/28/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/29) |
| armor.mercenary-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/29/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/30) |
| armor.hunter-s-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/30/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/31) |
| armor.guard-s-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/31/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/32) |
| armor.archer-s-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/32/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/33) |
| armor.plate-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/33/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/34) |
| armor.reinforced-mail.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/34/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/35) |
| armor.full-metal-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/35/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/36) |
| armor.cauldron-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/36/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/37) |
| armor.stalwart-armor.max-health-property-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/37/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/38) |
| melee.soul-knife.ordinary-primary-lunge-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/38/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/39) |
| melee.eternal-knife.ordinary-primary-lunge-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/39/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/40) |
| melee.truthseeker.ordinary-primary-lunge-custom-magnitude | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/40/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/41) |
| artifact.shadow-shifter.manual-cancel-cooldown-provider-argument | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/41/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/42) |
| artifact.gong-of-weakening.target-search-radius-argument | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/42/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/43) |
| artifact.enchanters-tome.tracked-target-distance-release-request | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/43/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/44) |
| enchant.equipment.enumerated-records | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/44/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/45) |
| enchant.equipment.normal-context-aggregation | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/45/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/46) |
| enchant.selection.next-normal-tier | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/46/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/47) |
| emerald.drop.selection | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/47/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/48) |
| emerald.drop.quantity | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/48/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/49) |
| emerald.lucky.generation | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/49/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/50) |
| soul.composition.capture | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/50/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/51) |
| soul.composition.siphon | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/51/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/52) |
| soul.composition.gathering | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/52/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/53) |
| soul.composition.artifact-gate | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/53/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/54) |
| soul.composition.affector | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/54/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/55) |
| cooldown.celerity.level | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/55/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/56) |
| cooldown.artifact.native-base | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/56/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/57) |
| cooldown.artifact.description-argument | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/57/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/58) |
| cooldown.artifact.division-composition | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/58/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/59) |
| damage.composition.coefficient | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/59/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/60) |
| damage.composition.signed-hit | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/60/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/61) |
| damage.composition.neutral-card | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/61/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/62) |
| damage.composition.card-inverse | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/62/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/63) |
| damage.composition.guardian-supercharge | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/63/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/64) |
| recovery.composition.request | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/64/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/65) |
| recovery.composition.health-write | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/65/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/66) |
| recovery.composition.ordered-events | mechanic | accepted | passed | eligible |  | [decision](../research/runtime/deterministic-native-adoption.json#/claims/66/decision) · [regression](../research/runtime/runtime-promotion-regression.json#/targets/67) |

## Independent gates

[決定論的 Native Evidence](./native-deterministic-evidence.md) は明示入力と終端ごとのR3採否を用いる。独立oracle・holdout・認証資料と現行evaluatorの一致は別に監査する。

Research AdoptionDecisionとProduct Regressionは独立したgateであり、acceptedになっただけではeligibleにならない。AdoptionDecisionがaccepted、対象版が一致、値が既知、Research blockerが空、独立したProduct regression sourceがpassedの場合だけeligibleになる。

## Atomic promotion contract

eligibleになった対象は同じpromotion bundleで次の5成果物をすべて宣言し、それぞれのSHA-256を固定する。

- `runtime`
- `support-manifest`
- `explanation`
- `coverage`
- `regression`

欠落、内容drift、decision参照の不一致、regression sourceとの不一致、非eligible対象のbundle、eligible対象のbundle未登録はauditで拒否する。rollbackは対象commitのrevertを基本契約とする。未検証値を0や1として登録せず、support分類やGap closeを自動推定しない。

## First promotion procedure

1. R3でparameter / mechanic単位のaccepted decisionを保存する。
2. Product側のruntime変更とregressionを準備する。
3. regressionを実行し、結果とprovenanceをmachine-readable regression sourceへ保存する。
4. eligibilityを再評価し、全gateを通った対象だけをeligibleにする。
5. eligible対象についてruntime、support manifest、利用者向け説明、coverage、regressionの5ファイルとSHA-256、support level、rollback noteを同じpromotion bundleへ登録する。
6. `npm run audit:runtime-promotion`と関連audit、test、lint、buildを通す。
7. P3Bの最初のeligible単位をreference implementationとして記録する。

## Independent Existing Limited Mechanic Reuse

This is a **separate conditional P4 path**, not a Promotion candidate or an exemption for new formulas. See [ADR 0002](./adr/0002-limited-runtime-reuse.md).

An already-Limited calculation may be reused for another source-backed equipment identity only after exact parameter/value/version, mechanic/channel/scope/inheritance, noninheritance of donor-only effects, and rejection of unverified interaction are reviewed. Explicit per-target Evidence classification, support manifest and positive/negative/preservation tests are required. An unclassified target cannot be evaluated. This path does **not** change R3 acceptance, P3B, Product regression, the five-hash promotion bundle, or Candidate/Eligible/Promoted totals. Outside the existing Limited model's boundary, use New Mechanic Promotion (A).

