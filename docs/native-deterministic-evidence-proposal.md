# R3 での決定論的 Native 証拠の採用案

基準は PR #251 統合後の `90da586839b5c6ef50ca43085b36879143cf1a91`。この文書は設計案で、Evidence 採用条件の変更にはユーザー承認と独立レビューが必要。

## 現行契約との差分

[Formal Identity](./formal-identity-evidence-v1.md)、[Value](./formal-value-availability-v2.md)、[Relation](./formal-serialized-relation-v2.md) は、公式資料の Identity、設定、参照を、個別の出典と適用範囲で確定できる。対象固有の固定効果所有権と Tier も、明示された参照・登録経路が揃う場合はその範囲で確定できる。実際に適用された効果の所有権、発動、実効値は別 claim になる。[モデル整合](./game-data-model-alignment.md) の empirical protocol を求める ownership は、後者を指すよう明文化する。

[R3](../ROADMAP.md) は claim 単位の独立 Evidence と semantic / version / conflict / holdout gate を定めている。[Evidence Intake](./phase8-evidence-intake.md) のレコードは観測コンテキストと origin を要求する。決定論的な Native の写像をどの入力境界・照合で R3 accepted にできるかは定義されていないため、局所処理の再現ができても、新規 Runtime mechanic としては保留される。R3B が事前に固定した DR の8条件、各3独立 run、各10 hit 以上の規則は該当 DR claim に適用する。[DRの事前基準](./phase8c-limited-dr-validation.md)

| 対象 | 採用できる出力 | 確認方法 |
| --- | --- | --- |
| 公式資料の事実 | 装備ID、固定所有権・Tier、明示された設定値、クラス・関数と参照 | 公式成果物に到達できる locator、版、完全な参照解決、上書きと継承の確認。既存 Formal 経路を使う。 |
| 決定論的な Native 処理 | 指定したビルド・経路・入力における式、演算順序、型、単位、丸め、分岐、終端出力 | 下記の証拠を必須にした R3 の claim 種別を追加する。 |
| 実ゲーム依存 | 適用された有効属性、実際の時刻・順序、選択された対象、ゲーム上の HP や資源差 | 版・個体・環境・順序と依存状態が揃う独立実ゲーム観測。原観測の origin を calibration と holdout の間で分ける。 |

## 決定論的 claim に必須の証拠

1. **対象と終端。** claim ID、版、配布 build、プラットフォーム、入口、判定または writer、止める終端、型・単位・条件・許容範囲、利用する Product consumer を先に宣言する。後段に依存する出力は別 claim にする。
2. **資料の真正性。** 出版元の index と manifest のつながり、各原本の照合結果、原本・派生物の SHA-256、導出方法、CDO の個別 package と locator を固定する。復元 image、実際に計算に使う CRT と FP 条件、外部依存も別々に記録する。公式 EXE が一致しても未照合の PAK 抽出物や SDK DLL を認証済みにしない。独立審査者が認証済み原本を直接読み取るか、管理された原本に対して独立再現を実行する。成果物には digest と provenance のみを記録する。
3. **経路の完全性。** 親クラス既定と cooked override、dispatch、全関連分岐、取得属性と入力の順序、演算と状態遷移、名付けた終端への接続を確認する。未解明の writer が境界内の出力を変え得る場合は held。境界の外から受ける値は明示入力とし、表示値への代入や中立値の補完を行わない。実ゲーム状態に依存する入力を製品が決定・提供する場合は、その値に別途実ゲーム Evidence が必要。
4. **独立検証。** 同じ認証済み原本を読み取ることを明示し、実装者と別の担当者が別 reader、別評価実装または Native 実行と独立 oracle で確認する。開発に使ったケースから切り離し、合否・比較方法・fixture の hash を事前固定した holdout で正例・負例・境界を検証する。原分岐を通らない stub や、研究側と同じ期待値のコピーを採用根拠にしない。実ゲーム origin の独立性は実ゲーム claim 側で別途評価する。
5. **入力境界。** 必要な情報が未取得なら Unknown、確認済みの値・版・装備・対象・状態が適用範囲外なら Unsupported。適用条件を検証できないシナリオは Optimizer で算出しない。入力版ドリフト・資料撤回・矛盾が出た場合は当該 claim を保留へ戻す。

## 採用例と拒否例

| 条件付きで審査する例 | 拒否する出力・条件 |
| --- | --- |
| Boots の内部 Power と owner の有効 duration 属性から custom 計算結果を返す。さらに callback 配信、適用成否、タグ数、イベント順を入力できる別 claim で受理可否を再生する。 | 名目終了時刻から、実際の最初の再入力成功、実移動距離、任意の複数効果での uptime を推定する。 |
| Hunter/Guard の通常 slot 1。受理済み pickup、変換後の束、事前在庫、容量、適格 handler がすべて提供された場合に限り、追加矢の資源遷移を審査する。 | startup、alternate ammo、pickup 頻度、全資源への適用や Guard の実戦 CDR を同時に確定する。 |
| Ranged の単発通常矢で既知の内部 Power、照合済み math provider、明示した capture と対象条件から指定の custom magnitude を返す。 | 表示 Power、推定 CRT、属性の無指定を許して、最終 HP・DPS・cycle 観測の代わりに使う。 |
| Plate/Reinforced の DodgeCooldown の所有者と qualified 属性への書き込み、要件を満たす実効値引数からの算術を個別審査する。 | 11装備の全被弾を一律に0.7倍し、Shield/Barrier や別の receiver をまたぐ HP 差を算出する。 |

## Product regression と Runtime Promotion

R3 で accepted にする単位を `version / build / input contract / output / consumer` まで固定する。P3B ではその decision と別に、独立した Product 回帰で units、入力境界、組み合わせの拒否、表示・説明、保存互換性、既存結果を検証する。runtime・support manifest・説明・coverage・regression の5成果物と SHA-256 を一つの bundle に揃える。[Runtime Promotion](./runtime-promotion-pipeline.md)

現行の [promotion スクリプト](../scripts/audit-runtime-promotion.ts) は DR の単一候補に固定され、regression 参照文字列だけから独立性を立証できない。採用案が承認された後に、claim ごとに method、oracle、fixture、結果、独立レビューと実体の hash を保持する複数候補対応を設計する。Product 回帰の合格から Evidence を逆算しない。Limited Reuse は既存の正確な計算範囲に限り、新しい資源遷移、効果時間、合成、出力の採用に使わない。[Limited Reuse](./adr/0002-limited-runtime-reuse.md)

品質上の主なリスクは、終端の取り違え、公式 build と派生物の混同、同じ evaluator の二重利用、適用条件の宣言漏れ、Explicit input が実観測値に見えること。終端名と consumer の固定、原本ごとの照合、oracle と fixture の来歴、入力検証と説明の保存を review 要件にする。最初の候補は Boots の custom duration と通常 cooldown 候補に絞り、実ゲームの適用時間や再使用を出力に含めない。承認を得てから R3 decision の提案に進む。

## 2026-11-29 の原資料照合

独立担当者が Mojang の公開 JSON を再取得し、index から manifest への長さと SHA-1、Shipping EXE と全47 PAKのサイズ・SHA-1の48件、手元原本の SHA-256 を再計算した。復元 image が示す番号は `12688467:HEAD:cc0cfb975`。PAK の再読と既存の復号記録を接続した `DefaultGame.ini` に `ProjectVersion=1.17.0.0` がある。独立担当者は研究 `4e7d4dd` の `SHA256SUMS` 13件、15 package の30 Cookedファイル、Native path、147件の局所比較、合成時系列を再現した。局所比較は不一致0件、独立実ゲーム観測は0件。[リリース索引](https://piston-meta.mojang.com/v1/products/dungeons/f4c685912beb55eb2d5c9e0713fe1195164bba27/windows-x64.json) · [配布manifest](https://piston-meta.mojang.com/v1/packages/be87f824e3d0be9ad76131d649d14c2878d39fa7/manifest.json)

| 過去成果で使った資料 | 公式 PAK から個別の digest を照合した結果 |
| --- | --- |
| 11/14 部分集合 | Artifact 4/4、Armor 4/4、Melee Chains 4/4 |
| 11/21 Chains | Cooked 4/4。INI は同じ既存復号記録と格納バイトを接続 |
| 10/31 Ranged | 23 package の46/46。11/01 の Native damage は同じ EXE と復元 image に接続。候補 UCRT は SDK 参照版 |
| Armor HP の Mercenary / Player | 2/2 と2/2 |
| 11/23 Armor | Arrow 24/24、MissChance 28/28、DR 2/2 |
| 11/26 Artifact | 30/30 と INI |

重複排除後は136パス中135が一致した。旧 QuickBMS の `AssetRegistry.bin` と公式 PAK の同名ファイルは大きさも SHA-256 も異なる。両ファイルを独立に読み、対象の Chains、IncreasedArrowBundleSize、ItemCooldownDecrease、MoveSpeedAura、RangedDamageBoost、MissChance、SuperbDamageAbsorption の7レコードはデコードされた全フィールドが一致した。旧 offset は公式側より140 bytes後方であり、七つのレコードの意味上の一致が確認範囲となる。未照合 package、全 Structural 検索の不存在、実ゲームでのロード成否、Switch 版、実際の provider/FP 条件にはこの照合を継承しない。[歴史資料の照合結果](../research/native/artifact-effective-timing-review/historical-pak-matches.txt) · [Asset Registry の差分と一致範囲](../research/native/artifact-effective-timing-review/registry-comparison.txt)

## 横断再評価と追加調査の条件

| 範囲 | 現在確定できる情報 | 製品採用で残る最小の境界 |
| --- | --- | --- |
| Boots、共通 duration / cooldown / stacking | Power 係数、入力秒数、positive capture、枠別タグと同一対象の更新。宣言した Armor と Cool Down の qualified Division の演算順も再生済み | 既定経路の計算出力は[参照API](./native-artifact-timing-reference.md)で利用可能。実効 timer 配信・slot の初回入力・移動量にはイベント順と有効属性が要る。装備一覧から qualification や CRT は決めない。 |
| Gong | CDO の倍率2、範囲500、基準5秒、対象への vulnerability と対象自身が攻撃者のときの weakening writer | 命中・対象選択・免疫・実効属性と、攻撃チャネル別の最終 consumer が必要。 |
| Shadow Shifter | Soul40、近接倍率8の writer、初回 cooldown 候補と手動解除の返還、通常近接解決末尾の Invisible 解除。空の対象配列でも通常末尾で解除 | 複数 hit と射撃の damage snapshot、キャンセル経路、実際の Soul・HP 差を切り分ける。 |
| Enchanter’s Tome | 最大2対象、取得1400・維持1500、選択経路、owner タイマーと Infinite GE | 対象別に選択された enchant ID・Tier と、攻撃／移動 consumer の実効値。 |
| Totem of Shielding | 盾 Actor、effect timer と破棄 timer、発射者関係と projectile overlap。既存監査の押し出し記述に訂正根拠 | projectile ごとの impact と保護対象の被弾、設置範囲への滞在。 |
| Hunter / Guard / Archer | 固定特性と BP、通常拾得と初期付与と再付与、保存・履歴・GetCount。Archer の移動 aura writer と開始／終了 delegate | 現行 Ranged は補給なし。通常矢の受理済み単一遷移は個別 R3 候補。Guard の cooldown 合成、Archer の移動 aura の対象と解除順、装備全体の効果確認が必要。 |
| Plate / Reinforced、被弾無効化11装備 | 固定 ID 3 と MissChance の receiver・抽選条件・通常 projectile の Health modifier のキャンセル。Plate/Reinforced は別に DodgeCooldown の自己属性 writer | 現行の単一 DR と異なる離散 mechanic。タグ、受理、抽選、Shield/Barrier を含む実行順が必要。残る9装備は追加固有効果も個別に審査する。 |
| Armor DR 合成・HP | qualified aggregator と丸め順、MaxHealth の初期設定候補500、Mercenary / Player の原資料 | DR の承認済み R3B holdout は0。HP は有効な base、internal Power、適用修飾、実際の math provider とロード済み経路が必要。 |
| Melee / Ranged | 既存の固定所有権と完全コンボ条件、Power scalar、Ranged の条件付き単発値と期限計算を build 単位で位置付けられる | 部分的な名目時間で完全攻撃列や shot cycle は代用できない。弱点は効果・対象・資源・実効 capture と後段 HP。既存 Limited の観測を外せる完全一致は未発見。 |

Astra Ultra に回すのは、消費先がまだ特定できない経路に絞る。優先は Shadow の複数 hit／射撃で8倍が読まれる snapshot、続いて Shielding の主要 projectile subclass が仮想処理後にどの終端へ進むか。初期矢在庫を製品で算出する場合だけ、汎用 pickup 入口へ初期化時の Arrow が到達する経路を解析する。既に閉じた Power scalar、Boots のタイマー配置や矢束の通常受理経路を再解析しない。独立実ゲーム観測の不足は、この引き継ぎの Native 課題に含めない。
