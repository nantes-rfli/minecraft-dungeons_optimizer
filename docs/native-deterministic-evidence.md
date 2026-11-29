# R3 決定論的 Native Evidence

R3 は claim ごとに採否を記録する。決定論的 Native 処理の採用は、[承認された設計案](./native-deterministic-evidence-proposal.md) の範囲に限る。

| Claim の種類 | 確定できる内容 | 検証経路 |
| --- | --- | --- |
| 公式資料の事実 | 装備 ID、固定効果の所有権、Tier、設定値、参照 | 既存の Formal Identity / Value / Relation。出典、版、継承と上書きを個別に確認する。 |
| 決定論的 Native 処理 | 認証した build、明示入力および経路における型・単位付きの終端出力 | 検証可能な入力契約、完全な処理経路、独立 oracle と事前固定 holdout。 |
| 実ゲーム依存 | 実際に適用された有効属性・対象・順序・時刻・ダメージ・資源差 | 同じ版と条件の独立実ゲーム Evidence。実測の origin を calibration と holdout で分ける。既存 DR の採用基準を維持する。 |

## 受入条件

1. Claim ID、ゲーム版、配布 build、platform、装備 ID、経路を固定する。入口と終端、入力名・型・単位・範囲、出力・型・単位、Product consumer を宣言する。
2. 出版元の release index から配布 manifest へのつながりと各原本の照合を記録する。原本と復元 image、Cooked entry、CRT や FP 条件などの派生・外部資料は個別に SHA-256 と provenance を固定する。過去資料の真正性を継承するのは照合済みのパスまたはレコードに限る。
3. 親の既定値、Cooked override、dispatch、全関連分岐、属性と入力の処理順、外部依存、実際の終端をつなぐ。境界外の有効値は明示入力とする。製品が実ゲームに依存する有効値を供給する場合は、別の実ゲーム claim で採用する。
4. 別担当が認証した原本を読み、独立評価実装または指定終端まで実行する Native oracle を使う。開発に用いたケースと起源を分け、実行前に入力・比較方法・合否を固定する。境界内の bit/値比較、境界外の拒否、欠損入力を検証する。研究の期待値の転記、同じ evaluator の多重実行、意味のある分岐や計算を置換した stub は採用証拠として扱わない。外部サービスを fixture に固定する場合は、置換範囲と明示入力を記録する。
5. Unknown は成立条件や入力が未確認の場合に返す。Unsupported は版、入力値、対象、経路が契約外の場合に返す。矛盾、出典の撤回、版や内容の drift が出たら採否を held に戻し、下流の promotion と対応表示を撤回する。原因が未解決の期間は数値結果を公開しない。

[機械可読 AdoptionDecision](../research/runtime/deterministic-native-adoption.json) は認証済み build の証跡、claim と scope、独立 holdout・oracle・検証結果と契約レビュー、実装の pin を固定する。Native 契約の SHA-256 は Native 検証担当が結果の digest と共に承認する。検証 artifact が evaluator と同じパスまたは digest を持つ場合は拒否する。CI の `npm run audit:runtime-promotion` は独立 oracle の保存結果と現行 evaluator を再照合する。認証と Native oracle の再実行には管理された原本が必要で、CI と配信物は SHA-256、合成入力、照合結果のみを扱う。

## Product への採用

R3 accepted だけで Product grant は開かない。別担当が、研究の入力・期待値・oracle を使わない Product regression で、入力境界、出力、説明、保存互換性と既存挙動を確認する。P3B では runtime、support manifest、説明、coverage、regression を1組にして SHA-256 を固定する。claim と版、契約、consumer、regression の対象と内容が一致する場合だけ有効にする。昇格を取り消す場合は bundle と Product grant を同じ変更で外す。既存 rollback は [Runtime Promotion](./runtime-promotion-pipeline.md) に従う。Limited Reuse の対象は承認済みの既存モデル範囲に限る。

## Boots of Swiftness

[Native oracle の独立検証記録](../research/native/boots-timing-adoption/boots-native-verification.md) は Windows x64 1.17.0.0 の同一 build について、Custom duration と通常 Cooldown getter を別々に追跡している。固定 holdout は A 13件、B 14件で、指定終端の binary32 が全件一致した。入力境界21件は別で検査する。[独立契約レビュー](../research/native/boots-timing-adoption/boots-native-contract-review.json) が入力・終端・consumer の契約をこの run と結ぶ。

製品の「計算ロジックと実装状況」ページで、Windows 既定経路を選び、確認済みの内部 ItemPower、有効な Positive Status Duration、cooldown multiplier、override を入力できる。各欄の秒数は Native 関数の返り値。実際の効果終了、再使用可能時刻、uptime、移動距離、装備構成からの有効属性は追加 Evidence が必要。装備単位の Runtime coverage と観測入力はこの2 claimで変化しない。
