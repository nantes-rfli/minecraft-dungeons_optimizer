# Iteration record template

[AUTONOMOUS.md](../AUTONOMOUS.md) に従い、下の枠をPR本文へコピーして埋める。PR以前はセッション内の作業メモを使い、停止してPRがない場合は最終報告に残す。これは判断の記録であり、roadmapやEvidenceの正本を置き換えない。該当しない欄も理由を書く。

```markdown
## Human Progress Summary

- 全体では今どこか:
- 今回何を進めたか:
- なぜそれを選んだか:
- 3層のどこが変わったか:
- 何がblockされているか:
- 次に進む方向:

## Outcome and scope

- Work Unit / Track:
- Status: SELECTING | IMPLEMENTING | LOCAL_FIX_REQUIRED | VALIDATING | AWAITING_MERGE | STOPPED
- Baseline main SHA / final head SHA:
- Existing PR reconciliation / current main CI:
- Live PR state / resume action / remaining handoff tasks:
- Application consumer / Value unlocked / observable completion:
- Foundation + eligible population / exclusions and split rationale:

## Selection at baseline

- Inputs: canonical paths, audit commands/results, source locators, historical baseline reconciliation
- Coverage/blockers: meaning + denominator + source, without a combined percentage
- 前進量: 増える計算・総合候補、または削減する必須手動観測。Architecture・Evidence・UX作業では解消する主機能の障害と再現例。
- Evidence不足: 既存資料で確認できる範囲、追加Nativeが必要な終端、実ゲーム観測が必要な終端、利用可能な取得経路と打切り条件。

| Candidate / Track | Readiness | Evidence / dependency | Consumer / benefit | Cost / semantic risk | Decision |
| --- | --- | --- | --- | --- | --- |
| ... | ... | ... | ... | ... | ... |

- Why this candidate wins / rejected alternatives:
- Roadmap status / dependsOn・dependencyCondition充足の根拠:
- Laterを選ぶ場合のCurrent/Next比較・Application payoff・依存解消効果:
- 恒久的なstatus変更と正本更新 / bounded contributionとして変更しない理由:
- Relation breadth: continue or freeze, reason / reopen condition:
- Required evidence or human decision / resume condition:

## Implementation and review

- Changed source/generator/consumer/artifacts:
- Preservation baseline / stable identity / determinism:
- Self-review pass: source grounding; overclaim; Raw/Domain/Application boundaries;
  schema creep; duplicate truth; preservation; determinism; projection/evidence identity;
  test completeness; unrelated changes
- Findings → fix → revalidation → review result (or no findings and inspected scope):

## Validation and handoff

| Command / check | Result | Tested SHA / CI URL |
| --- | --- | --- |
| ... | ... | ... |

- CI run headSha matches final PR head / additional required checks:
- Site（merge gate外。Site影響の有無、merge後に実行可能なら反映結果、不可・失敗なら理由を記録）:
- Unresolved items / limitations:
- Next candidate and reason, to recompute after merge:
- Independent automated reviewer identity / reviewed final head / review URL (未実施ならpending):
- Merge gate: 各必須条件の結果と証跡（未確認はunknown。Site反映は対象外）:
- Live current main SHA / PR head SHA / behind count / mergeability:
- Unresolved significant findings / REQUEST_CHANGES / required threads:
- Expected head SHA / merge result or pending / stop/resume condition:
- PR URL:
- Merge確認後の人間向け報告: アプリで可能になったこと / 全体の進展 / 方針逸脱・残る重大リスク:
```
