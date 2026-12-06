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

[機械可読 AdoptionDecision](../research/runtime/deterministic-native-adoption.json) は認証済み build の証跡、claim と scope、独立 holdout・oracle・検証結果と契約レビュー、実装の pin を固定する。Native 契約の SHA-256 は独立した契約レビュアーが Native 結果の digest と共に承認する。契約レビュアーと Native 実行者はそれぞれ記録し、実装者・Product 回帰担当から独立させる。検証 artifact が evaluator と同じパスまたは digest を持つ場合は拒否する。CI の `npm run audit:runtime-promotion` は独立 oracle の保存結果と現行 evaluator を再照合する。認証と Native oracle の再実行には管理された原本が必要で、CI と配信物は SHA-256、合成入力、照合結果のみを扱う。

## Product への採用

R3 accepted だけで Product grant は開かない。別担当が、研究の入力・期待値・oracle を使わない Product regression で、入力境界、出力、説明、保存互換性と既存挙動を確認する。P3B では runtime、support manifest、説明、coverage、regression を1組にして SHA-256 を固定する。claim と版、契約、consumer、regression の対象と内容が一致する場合だけ有効にする。昇格を取り消す場合は bundle と Product grant を同じ変更で外す。既存 rollback は [Runtime Promotion](./runtime-promotion-pipeline.md) に従う。Limited Reuse の対象は承認済みの既存モデル範囲に限る。

## Boots of Swiftness

[Native oracle の独立検証記録](../research/native/boots-timing-adoption/boots-native-verification.md) は Windows x64 1.17.0.0 の同一 build について、Custom duration と通常 Cooldown getter を別々に追跡している。固定 holdout は A 13件、B 14件で、指定終端の binary32 が全件一致した。入力境界21件は別で検査する。[独立契約レビュー](../research/native/boots-timing-adoption/boots-native-contract-review.json) が入力・終端・consumer の契約をこの run と結ぶ。

製品の「計算ロジックと実装状況」ページで、Windows 既定経路を選び、確認済みの内部 ItemPower、有効な Positive Status Duration、cooldown multiplier、override を入力できる。各欄の秒数は Native 関数の返り値。実際の効果終了、再使用可能時刻、uptime、移動距離、装備構成からの有効属性は追加 Evidence が必要。装備単位の Runtime coverage と観測入力はこの2 claimで変化しない。

## Artifact の終端別計算

同じページの「その他の Artifact の条件付き時間計算」から、次の終端に限り秒数を計算できる。装備の選択を変えると、経路の確認と入力をクリアする。

| Artifact | 採用した終端と入力 |
| --- | --- |
| Gong of Weakening | 通常 cooldown getter の返り値。確認済みの有効 multiplier と秒単位の override。debuff spec の Duration には内部 ItemPower、Negative 側の Custom duration には適格な対象の有効属性も必要。 |
| Shadow Shifter | 初回発動で保存する cooldown 候補。確認済みの有効 multiplier と override。自己効果 spec の Duration は内部 ItemPower、Positive 側の Custom duration はそれに加えて所有者の有効属性が必要。 |
| Enchanter's Tome | 権限とタイマーマネージャーを確認できた維持開始経路のタイマー引数。内部 ItemPower。 |
| Totem of Shielding | 通常 cooldown getter の返り値と、解決済みの盾 Actor の効果タイマー入力。前者は有効倍率と override、後者は内部 ItemPower。 |

Gong と Totem の cooldown、Shadow の保存値の実行範囲は [独立 cooldown 照合](../research/native/additional-artifact-cooldown-adoption/artifact-cooldown-verification.md) を参照。Tome と Totem のタイマーは [独立 duration 照合](../research/native/additional-artifact-duration-adoption/artifact-duration-verification.md)、Gong と Shadow の spec と Custom duration は [独立 Status Duration 照合](../research/native/additional-artifact-duration-adoption/artifact-status-duration-verification.md) を参照。各 claim は個別の認証資料記録と Native 結果を参照する。同一 build の同じ資料で digest が矛盾した場合は監査で拒否する。Tome の通常 cooldown は、固有イベントから getter へ到達する経路の確認待ち。

実効終了、再使用、対象・命中、最終ダメージ、稼働率は別の Evidence を要する。追加した終端の計算結果は装備単位の Runtime coverage、Optimizer の採点、保存データに使用しない。

## Gong of Weakening の対象検索半径

同じ製品ページで、通常発動から対象検索に進む経路を確認できる場合に、検索関数へ渡す半径を計算する。入力する内部 ItemPower は、同じ Gong が保持する binary32 の16進8桁。正規値または符号付きゼロで、範囲は0〜100。表示 Power の換算は扱わない。

Cooked の基準半径500に Native の Power 係数を掛け、小数部を切り捨ててからゲーム内座標単位で返す。検索候補の選別、実際に効果がかかる対象、HP の変化、別経路の表示用半径には別の Evidence が必要。入力や経路を確認できない場合は Unknown、契約外なら Unsupported。

[独立 Native 照合](../research/native/gong-search-radius-adoption/gong-search-radius-verification.md) は、検索関数入口の XMM2 を事前固定28件で比較した。範囲の判定34件を照合し、そのうち3件は範囲外の原コードも実行した。

## Shadow Shifter の手動解除時の cooldown

同じ製品ページで、権限側で受理された手動解除について、同じ装備枠の cooldown provider に渡す秒数を計算する。解除処理後も有効な効果ハンドル、同一タイマーと所有者、装備枠の provider が必要。保存済み cooldown、解除処理後のタイマー残時間、解除処理後の有効 multiplier と override を入力する。

解除後に取り直した残時間が保存値の半分以上なら、現在の有効属性で再計算した通常 cooldown に対し、Cooked の40%短縮を binary32 で適用する。残時間が半分を下回る場合は、現在の通常 cooldown 全体が provider に渡る。未確認は Unknown、契約外の経路・属性・数値は Unsupported。解除が受理されるか、provider の処理後にいつ再使用できるか、実際の稼働率には別の Evidence が必要。

[独立 Native 照合](../research/native/shadow-manual-cancel-adoption/shadow-manual-cancel-verification.md) では、実際の provider 呼び出し直前の XMM1 と事前固定した19件が一致した。適用範囲33件を照合し、そのうち6件と補助1件は原コードも実行した。

## Enchanter’s Tome の保持対象と距離による解除

権限側の巡回が同じワールドの有効な保持対象1体を処理する場合に、その対象へ距離による解除を要求するか判定する。入力は、同じ Tome の所有者と保持対象のルート座標 X・Y。座標は符号付きの正規 binary32 または明示ゼロとし、入力と距離演算が有限の範囲を扱う。

取得距離1400と維持距離1500の大きい方を閾値にする。原命令と同じく XY の差・二乗・加算・平方根を binary32 で評価し、水平距離が1500を厳密に超えた場合にだけ同じ対象の解除を要求する。等しい場合は距離による解除要求なし。維持タイマーのコールバック、実際の効果解除、補充対象の取得は別の Evidence が必要。

[独立 Native 照合](../research/native/tome-distance-release-adoption/tome-distance-release-verification.md) では、事前固定した31件すべてで距離分岐の真偽が一致した。真の場合に解除要求へ同じ対象の弱参照が渡ること、偽の場合はその呼び出しがないことを実行で確認した。適用範囲30件も照合した。

## 確認済み Division による cooldown 倍率

同じ製品ページで、Boots of Swiftness、Gong of Weakening、Totem of Shielding、Shadow Shifter の有効 `ItemCooldownMultiplier` を計算できる。対象は、既定経路で確認した同一所有者の単一チャネル。チャネルの基準倍率、格納順の全 Division レコード、各レコードのスタック処理後 magnitude と確定した適格性、他の演算レコードが存在しないことを入力する。確認済みの空配列と除外済みのレコードも扱う。

Native は分母を1から始め、適格なレコードごとに加算と減算をそれぞれ binary32 に丸める。ゼロ分母には Native の比較分岐が1を使う。実際に到達したゼロ分母を適用条件の欠損と区別する。確認・入力の欠損は Unknown。負の分母と、非正規の非ゼロ値、オーバーフロー、ゼロへ丸められた非ゼロ商は Unsupported。

同じ所有者の有効 `ItemCooldownOverride` を秒で入力すると、採用済みの通常 getter または Shadow の初回保存値を併記する。装備名や Tier から基準倍率・適格性・配列・override を解決する処理、実戦での再使用時刻は別の Evidence が必要。Tome の通常 getter は引き続き保留する。

[独立 Native 照合](../research/native/qualified-item-cooldown-division-adoption/qualified-item-cooldown-division-verification.md) の事前固定入力では4装備の計44件が binary32 で一致し、適用範囲の108件も所定の状態を返した。

## 受理済み通常矢の拾得ボーナス

同じ製品ページで Hunter's Armor、Guard's Armor、Archer's Armor を選び、有効な単一ボーナス通知がある既定経路の在庫を計算できる。入力は通常矢スロット1に同一弾が装着され、物理拾得の元束書き込みと直後の更新が完了した時点の矢数。ボーナス書き込み前の中間値を入力する。条件を確認できる場合に、10本加算後の現在在庫を本数で返す。

明示の0本は有効。現在在庫と結果は非負の signed 32-bit 整数で扱う。受理、同一スロット・弾種、権限、有効な delegate、対象経路が未確認の場合は Unknown。別のスロット、初期・直接付与、履歴のある経路、入力範囲外は Unsupported。初期在庫・元束換算・実戦中の射撃可能数は個別の claim として扱う。Optimizer の矢数観測や保存データは従来の契約を適用する。

原資料の認証と個別 Cooked、公式 PAK 内の該当 Registry レコード、事前固定した独立 Native 実行は [通常矢の独立照合](../research/native/armor-arrow-pickup-adoption/armor-arrow-bonus-verification.md) を参照。 Archer の固有 ID 13 と親から継承した ID 8・11 の照合、登録済み ID 8 通知の再実行は [Archer の独立再検証](../research/native/armor-arrow-pickup-adoption/archer-arrow-bonus-independent-review.md) を参照。

## 回避リチャージの基準時間

同じ製品ページで、Plate Armor、Reinforced Mail、Full Metal Armor、Cauldron Armor、Stalwart Armor の回避リチャージに書き込む基準秒を計算できる。Plate と Reinforced は固有の ID 19 を使用し、他の3装備は個別に確認した Native 登録経路で ID 19 を継承する。

権限側の同じ所有者の `MovementAttributeSet.DodgeCooldown` に作用するのが適格な ID 19 の乗算1件だけで、単一チャネル・1スタックの場合を扱う。入力は、属性の基準値を更新する処理があればその更新後で、ID 19 を反映する前の基準秒。既定リチャージの対象属性を取得でき、基準時間を更新する書き込みが許可されたことも確認する。Native の乗算結果を既定の属性ベース duration 評価に渡し、後段の時間補正に入る前の基準秒を返す。

入力と出力は正の有限 normal binary32 に限定する。条件や値を確認できない場合は Unknown、外れた条件や数値は Unsupported。実際のリチャージの開始、残りチャージ、再回避可能時刻、Dynamo の使用頻度には別の Evidence が必要。

[独立 Native 照合](../research/native/armor-dodge-recharge-adoption/armor-dodge-recharge-verification.md) では、5装備それぞれの登録経路から ID 19 を確認した。事前固定の40件が書き込み値まで一致し、110件の適用範囲も照合した。適用範囲のうち30件は Native 側でも分岐と値を確認した。

## 防具の条件付き最大 HP

同じ製品ページで、Mercenary Armor、Hunter's Armor、Guard's Armor、Archer's Armor、Plate Armor、Reinforced Mail、Full Metal Armor、Cauldron Armor、Stalwart Armor の `MaxHealth` 書き込み値を計算できる。各装備の確認済みの個別 ID・親・既定 Power 効果を使用する。

内部 ItemPower は、SDK 22621 の参照 CRT、SSE2、MXCSR `0x1f80` で照合した268種類のビット列を指定する。入力する基準 HP は、権限側の同じ所有者で、属性の基準値を更新する処理がある場合は更新後、確認済みの MaxHealth 修飾を反映する前の値。既定 Power 効果の単一チャネル、1スタック、適格な乗算1件だけを対象とし、同じ所有者の `HealthAttributeSet+0x38` への実書き込みまでを扱う。

基準 HP・結果は正の有限 normal binary32。入力・経路確認の欠損は Unknown、未収録 Power、範囲外の数値、別バージョン・効果・書き込みは Unsupported。ゲーム内の現在 HP、表示の丸め、実測 HP ボーナスからの既存評価には別の証拠が必要。

[独立 Native 照合](../research/native/armor-max-health-adoption/armor-max-health-verification.md) では、個別の Power 効果を確認した9装備で事前固定72件が書き込みと一致した。適用範囲261件のうち63件は Native 側の範囲外条件も照合し、参照 CRT の Power 268種類も独立に再実行した。

## 遠隔武器の条件付き単発 damage

同じ製品ページで、Bow、Shortbow、Longbow、Power Bow の非チャージ・チャージと Heavy Crossbow の単射を計算できる。通常矢1本、陸上、`G=1`、イベントによるダメージ変更なしの経路で、装備と射撃モードの確認済み基準値を使う。

内部 ItemPower は参照 CRT で照合した268種類の binary32 ビット列を指定する。参照環境は Microsoft Windows SDK CPP 10.0.22621.1 の UCRT、SSE2、MXCSR `0x1f80`。Power 効果は基準1、既定 Custom 設定、単一チャネル・単一スタック・適格な乗算 modifier 1件を確認する。威力加算と6倍率の有効属性も、確認済みの binary32 ビット列を各欄に入力する。

返す値は Health 適用前の符号付き custom magnitude。既知の0はビット列の符号とともに表示する。欠損は Unknown、未収録の Power、別条件、不正な入力や非ゼロの非正規中間値は Unsupported。実際にロードされた CRT、対象の被弾適用・HP 減少、発射周期・DPS には別の Evidence が必要。Optimizer の観測値や保存契約はこの結果を使用しない。[参照計算と既存観測の境界](./ranged-final-native-integration.md)

独立検証では、単発計算の事前固定51件、適用範囲145件、SDK の内部 Power 268ビット列を照合した。公式 PAK 内の Cooked 46ファイルと、Microsoft 参照 SDK の2ファイルを個別に認証した。[独立 Native 照合](../research/native/ranged-custom-magnitude-adoption/ranged-magnitude-verification.md)

## 近接武器の条件付き一次 Lunge damage

Soul Knife と Eternal Knife の通常 Lunge が受理された一次対象1体に届く場合、Health 適用前の符号付き custom magnitude を計算できる。ガード、クリティカル、範囲・追加命中、イベントによる命中値の書き換えがないことを確認する。Eternal Knife は固定 Soul Siphon I が発動しなかった経路に限る。内部 ItemPower は、遠隔の参照 CRT と同じ SDK・SSE2・MXCSR で照合した268種類のビット列から指定する。既定の Power 効果の単一チャネル・単一スタック・適格 modifier 1件と、確認済みの有効属性7件を用いる。

明示した符号付きゼロは、終端ビットとともに表示する。入力や経路の確認が欠けていれば Unknown、未収録 Power、別の経路や不正な値は Unsupported。実際の HP 減少、ソウル獲得量、攻撃周期、DPS には別の Evidence が必要。

Truthseeker は、通常プレイヤーの新規付与で装備自身の固定 Committed I が1件だけ働く通常 Lunge に対応する。効果が読む同じ一次対象の有効 Health と MaxHealth を binary32 で指定する。Health は0からMaxHealthまで、MaxHealth は正の有限 normal。原コードは係数0.5を使って符号付きの基準命中を同じキーへ一度書き戻し、その後に加算と有効倍率を適用する。固定効果が重複する経路は対象外。Optimizer は従来どおり満HPの対象への観測値と時間経過に伴うHPモデルを使う。

Soul Knife と Eternal Knife の事前固定20件で返却ビットが一致した。適用範囲58件と Native 算術の範囲外4件、参照 Power 268種類を照合した。[2武器の独立 Native 照合](../research/native/melee-soul-knife-adoption/melee-primary-lunge-verification.md)

Truthseeker の事前固定7件は、同じ一次対象の HP、固定効果の書き込み、Health 適用前の返却を照合した。HP 0 は算術境界として扱う。[Truthseeker の独立 Native 実行](../research/native/melee-soul-knife-adoption/truthseeker-primary-lunge-oracle-result.json)
