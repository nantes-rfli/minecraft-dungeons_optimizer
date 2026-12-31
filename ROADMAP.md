# Roadmap

## Current Project Goal

装備の保持・構成・強化を判断できるOptimizerを完成させる。採用済みの根拠を使って計算できるゲーム効果・複合性能と総合Optimizerの対象を広げ、通常の装備情報から導出が証明された入力の再観測を省く。ResearchとProductは対象ごとに接続する。

旧Phase 0〜8と旧将来計画は[Historical Roadmap](./docs/historical-roadmap.md)へ凍結した。旧Phase番号・旧チェック数・旧percentageはCurrent / Next判断や現行進捗の分母に使用しない。

### 段階的な統合

2026年12月29日のArchitecture再評価に基づき、個体の保持理由、用途別構成、Enchantのポイント配分を製品の中心にする。Raw、Game Domain、Applicationの信頼境界を維持し、実際の機能に必要な個体投影、合法性、予算、条件、結果説明を順に共有する。

同型カード比較、条件付き単発、構成・予算を比較する経路を基盤として、計算の拡張を先に進める。

| Evidenceの段階 | 優先して確認する計算と境界 |
| --- | --- |
| 既存Evidenceの接続 | 採用済み・用途未接続のNativeとその終端を対応づける。単発damage、MaxHealth書込、資格・順序を固定したクールダウン計算は同じ入力・終端に限って再利用候補にする。総合対象外でFormal 3種が揃う装備は、既存Limitedの式、版、条件、固有効果の適用範囲が揃う対象を探す。新しい利用先は既存の採用手続きで審査する。 |
| 追加Native解析 | 攻撃周期、攻撃補正の実効writerと取得時点、固有効果の発動・消費を、既存の単発や構成計算につながる順で追う。追う終端と候補装備を限定し、採用済みNativeを照合点として再利用する。 |
| 独立した実ゲーム観測 | 次回攻撃の実受理、矢消費・命中との対応、入力とtick順、押出し後の接触など、実行時の状態に依存する入力を取得する。内部Powerの実個体への対応や実効属性は、利用先の要求する同じ版・個体・条件で照合する。 |

当面は、通常Bowの未チャージ単射で「命中1回」から「次の発射受理・矢消費・命中」までを同じ時刻基準でつなぐ証拠を優先する。[既存の発射・待機ゲート](docs/ranged-native-integration.md)の検証資産を再利用する。実行時の受理が未確定なら、1.17.0.0の同一個体・通常矢・単一対象で二連射の受理・消費・命中を対応づけた独立traceを取得する。入力時刻とtickが結び付かない場合は周期の採用を保留する。近接ではBoneclubとClaymoreの押出し後の接触が、[既存の完全コンボ評価](docs/observed-melee-combo-reuse.md)を拡張するための候補となる。

ArchitectureとEvidence管理の簡素化は、上記の計算・総合coverage・入力導出を直接解禁する範囲を選ぶ。UX・表示・軽微な高速化・補助機能は主機能を妨げる場合だけ扱う。採用・保存互換性・独立回帰・Full Validateと本人限定Site運用を維持する。選定・停止条件は[AUTONOMOUS](AUTONOMOUS.md)に従う。

## Current State

Work UnitのTrack・status・dependency・completion condition・next actionは `src/data/roadmap.ts` を正本とし、下のWork Unitsへ自動反映する。ROADMAP.md側では同じ進捗情報を手書きで重複管理しない。

runtime / Inventory / Evidence truth / optimizer scoreはRoadmap更新だけでは変更しない。現在のruntime coverageは各manifest / auditの生成summaryを参照する。

### Runtime coverage snapshot

<!-- runtime-support:start -->
Population 33 · Catalog runtime 28 / 33 · Full 19 · Limited 9 · Research-only 5 · Broad Power 22 · Power-limited 6
<!-- runtime-support:end -->

<!-- artifact-support:start -->
Artifacts · Audited source population 45 · Catalog runtime 3 / 45 · Full 2 · Limited 1 · Research-only 42
<!-- artifact-support:end -->

近接武器は監査82種中11種（既存Full 4 / 単体対象Limited 7。うち固定built-in対応2種）に対応。Attack Profileのreadiness件数とは別に数える。

Armorは監査母集団73件中13件、Armor Enchantは41件中7件をLimited runtime対応。Rangedは7/71種・11 weapon/modeと3 Enchantを、モードごとの観測入力付きLimited runtime対応。カテゴリごとに意味と母集団が異なるため、横断の総合percentageは表示しない。

<!-- roadmap-data:start -->
## Work Units

Generated from `src/data/roadmap.ts`. Do not edit this block directly.

### Research Track

Optimizerが使用するparameter / mechanicの根拠を取得・検証し、採用判断可能な状態にする。Runtime実装そのものはこのTrackの完了条件に含めない。

#### Done

- **R1 — Research Infrastructure**: Source Harvest、Gap Map、Priority、game-file artifact、Research Quest、Evidence Repository、validation / auditを再現可能にする。
  - Unlocks: R2, R3
  - Completion: checked-in artifactから監査を再実行でき、raw traceとadoption decisionをruntimeから分離できる。

#### Current

- **R2 — Evidence Acquisition**: 総合の計算、装備追加、必須観測の削減を止めている終端を確認し、既存資料で検証できる範囲から進める。不足は追加Native解析または独立実ゲーム観測で埋める。
  - Depends on: R1
  - Unlocks: R3
  - Completion: 対象parameterごとにversion・conditions・unit・run identityを備えた独立Evidenceを保存できる。
  - Next: 通常Bowの未チャージ単射で、連続2回の発射受理・通常矢消費・命中を同じ時刻基準で束縛できる独立証拠の取得経路を確認する。条件を確定できた場合に既存の単発計算との接続を審査する。

#### Next

- **R3 — Evidence Validation / Adoption**: 実ゲーム観測または認証済み決定論的Native Evidenceをsemantic / version / conflict / holdout gateで評価し、claim単位のAdoptionDecisionを確定する。
  - Depends on: R2
  - Entry condition: 対象parameter / mechanicについて独立Evidenceが取得済み
  - Unlocks: P3B
  - Completion: accepted / rejected / heldと理由が再現可能で、未検証値を昇格対象にしない。

- **R4 — Targeted Deep Research**: 計算の解禁に必要な攻撃周期、攻撃補正の実効writer、固有効果の発動・消費に対象を絞ってNativeを追加解析する。実行時の状態が必要な終端は独立した実ゲーム証拠へつなぐ。
  - Depends on: R2, R3
  - Entry condition: R2 / R3で追加のnative調査が必要と判断された対象に限る
  - Completion: 対象の問い、停止条件、runtime relevanceを先に固定し、推測値を生成せず結論を記録する。

#### Blocked

- **R3B — Limited DR Adoption Decision**: 固定済みの独立holdout gateでLimited DRの採用可否を判断する。
  - Depends on: R2
  - Unlocks: P3B
  - Completion: 1.17.0.0、同一incoming hit、全8条件、3独立run×各10 hit以上を取得し、gateを変えず再監査できる。
  - Next: 独立raw traceの取得を待つ。

#### Later

- **R5 — Evidence Maintenance / Version Drift**: source revision、game version、conflict、採用済みEvidenceのdriftを追跡する。
  - Depends on: R1
  - Completion: drift検出と再検証条件がparameter単位で記録される。

### Product Track

採用可能なEvidenceを計算へ接続し、総合coverageと手動観測なしで成立する評価を広げる。Research全体の完了を待たず、対象ごとの依存が揃った単位を扱う。

#### Done

- **P1 — Catalog / Inventory Foundation**: runtime未対応の監査済み装備を所持品とResearch対象として保持し、Optimizer候補へ混ぜない。
  - Unlocks: P2, P4
  - Completion: 保存・JSON移行・装備カテゴリ入力が既存回帰を維持する。

- **P2 — Evidence-aware Runtime Boundary**: Full / Limited / Research-onlyとEvidence Statusを分離し、Unknown / Estimatedを0や1へ代替しない。
  - Depends on: P1
  - Unlocks: P3
  - Completion: 利用者がEvidence適用方針と制限理由を確認できる。

- **P3 — Runtime Promotion Pipeline Foundation**: parameter単位のeligibility、manifest更新、説明、coverage、regressionを一つの反復可能な変更として扱う。
  - Depends on: P2
  - Unlocks: P3B, P4
  - Completion: 未検証値を昇格せず、対象0件を表現し、最初のeligible単位にatomic bundleと内容hashを必須化して安全に受け入れられる。

- **P3B — First Eligible Runtime Promotion**: R3でacceptedになった最初の1 parameter / mechanicをEnd-to-Endで昇格し、reference implementationにする。
  - Depends on: P3, R3
  - Entry condition: 対象parameter / mechanicがR3でaccepted
  - Unlocks: P4
  - Completion: 同一変更でruntime、manifest、説明、coverage、regressionが同期し、既存挙動を保護する。
  - Next: Boots of Swiftnessの2つの条件付き終端計算をreference implementationとし、追加claimを個別に審査する。

#### Current

- **P4 — Runtime Coverage Expansion**: 採用済みNativeの新しい評価先への接続、複合性能の計算、総合Optimizerの装備・mechanic拡張を優先する。既存Limitedは対象別Reuse審査で展開する。
  - Depends on: P3
  - Entry condition: A（新規式・未採用値・未検証interaction）: 対象のR3 accepted/P3B/独立Product regression/atomic bundle必須。B（既存Limitedモデル再利用）: Identity、対象parameterのsource・version、channel/scope/inheritance、非継承とinteraction拒否、個別Evidence宣言、manifest、正負・保存テストを承認済み。適用範囲外はAに戻す。
  - Completion: 利用者の構成判断を変えられる計算・新規成立装備・削減入力を確かめる。両経路ともsourceからruntime・support manifest・説明・coverage・regressionを一致させ、Unknown/Unclassifiedを数値化せず、LimitedをVerifiedへ自動変更しない。
  - Next: 未接続の採用済みNativeとFormal 3種が揃う総合対象外から、同じ終端のまま接続できる計算または最小の追加Evidenceで成立する装備群を選ぶ。単発damage・周期・実効入力の境界ごとに判定する。

#### Next

- **P5 — Recommendation / Optimizer Quality**: 所持個体の保持判断、目的に合う構成、Enchantのポイント配分を順に改善する。既存の総合得点は承認済み条件の比較に使う。
  - Depends on: P2
  - Completion: 合法な構成と費用、使える条件、保留理由を示し、仮追加・個体必須・同時除外・旧保存を代表事例と独立回帰で検証できる。
  - Next: 成立した新しい戦闘性能または通常の装備情報から導ける入力を、所持品の比較・構成選択・強化に接続する。

#### Later

- **P6 — Product UX / Public-use Readiness**: 既存UX・表示・軽微な高速化・補助機能は、計算・比較・探索が実利用で成立しない原因を解消する場合に扱う。
  - Depends on: P1, P2
  - Completion: 主要フローがaccessibility・performance・E2E基準を満たし、公開判断は別途明示される。

### Future Candidates

- **Optimizer Engine Generalization**: Dungeons 1で実証後、必要になった境界だけを段階的に分離する。
- **用途別の個体価値と代替**: 共通の所持個体・条件・予算と既存の仮追加・集合除外を用途に接続し、比較可能な範囲の代替を示す。
- **Public Availability**: 本人実利用でCoverageとUXが十分に有用だと確認できた時点で再判断する。
- **Minecraft Dungeons II / other future game support**: 新しいゲーム要件が具体化した時点でResearchまたはProductへ正式移行する。
<!-- roadmap-data:end -->

## Cross-track Handoff

```text
A — New Mechanic Promotion:
Research Evidence → R3 accepted → P3B + independent Product regression
  → atomic promotion bundle → Optimizer Runtime

B — Existing Limited Mechanic Reuse:
audited Identity + source-bound target parameter + version + semantic match
  → explicit per-target Limited reuse approval + parameter Evidence classification
  → preservation/positive/negative regressions + support manifest
  → Optimizer Runtime (Limited only)

Both → Coverage / Recommendation (unsupported/unknown combinations rejected)
```

handoffはparameter / mechanic単位で行う。Aは従来どおりP3Bが必須であり、Bは既存Limited計算式の同一意味・同一適用範囲内だけを追加対象にする。Track全体の完了、Full / Limited分類、既存runtimeであることのいずれからもEvidence Statusを推定しない。BはR3 acceptedやVerifiedを主張せず、未検証interactionは引き続き拒否する。

## Document Links

- [Historical Roadmap](./docs/historical-roadmap.md)
- [Architecture / Separation Design](./docs/catalog-evidence-runtime-separation.md)
- [Evidence Model ADR](./docs/adr/0001-external-evidence-model-redesign.md)
- [Research workflow / Personal Research Quest](./docs/phase7-personal-research-quest.md)
- [Evidence intake and validation](./docs/phase8-evidence-intake.md)
- [Runtime Promotion boundary / limitations](./docs/runtime-limitations.md)
- [Runtime Promotion pipeline contract](./docs/runtime-promotion-pipeline.md)
- [Coverage and limitations](./docs/combined-evidence-coverage.md)

## Update Rules

- Work Unitの変更は `src/data/roadmap.ts` だけを編集し、`npm run generate:roadmap` でこの文書へ反映する。
- CIの `npm run audit:roadmap` でWork Unitsのdriftとdependency graphを検証する。
- Research / Productは個別にDone / Current / Next / Blocked / Laterを管理する。
- Historical Phaseを現行進捗へ戻さず、作業量の異なるTrackを合算percentageにしない。
- 未対応効果を0点としてOptimizerへ登録しない。runtime / Evidence truthを変える変更はRoadmap更新と分離する。
