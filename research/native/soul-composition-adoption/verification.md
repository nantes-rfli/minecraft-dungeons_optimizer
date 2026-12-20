# Soul Composition の独立 Native 検証

対象は Windows x64 1.17.0.0、配布 build `12688467_cert_bugfixpatch1_2022-11-23`。独立 Native 実行者は Codex /root/enchant_product_implementer、Game Domain/Optimizer 実装者とは別担当である。開発研究の公開入力・期待値から別の初期値、uint32 seed、装備列、同枠/別枠タグと数量を設計し、2026-12-20 04:54:39 UTC に [holdout.json](holdout.json) を確定、commit `3a7d99ffc702b78317a011442c0792a80e12a625` で実行前に保存した。開発側の Python 実行ハーネス・製品 evaluator・E2E を読み込まず、同じ Windows 命令を独立の Unicorn 2.1.4 環境で再生した。MXCSR 0x1f80。未知入力に既定値を補わない。

## 原資料の再認証

[source-proof.json](source-proof.json) は pinned 公式 release index から manifest への接続、原 EXE の manifest size・SHA-1・SHA-256、復元 image と reconstruction receipt、使用した公式 PAK 0・4・5、PAK index、67メンバーの格納 header・offset・size・SHA-1・SHA-256を再照合した記録である。Enchantment、Armor property と ItemInstance の33 Cooked package すべてで pinned Probe/UAssetAPI の binary equality を検査した。英語 Game.locres の ItemType namespace と正規名称・文字列の元位置も公式 PAK 0 から再取得した。

各 Native ItemType の登録コード内の名前参照と Gathering 用 builder の +9c writer を対応付け、+90 カタログへの copy・getter・寄与値を実行した。28 Gear ItemInstance CDO の ItemIdName と serialized ItemId も原型の ItemType key と一致した。Sword の Steel Instance はこれらの個別宣言を持たないため、Native の Sword ItemType 登録と公式 Locres 名称を identity とする明示境界を用いた。Enchant/Boost の Cooked parent と override は個別に照合した。原本・復元 image・抽出した素材は同梱しない。

## Holdout 結果

| 固定終端 | Known | Unknown | Unsupported |
| --- | ---: | ---: | ---: |
| G×M capture・残量加算・clamp・整数読取 | 17 | 2 | 5 |
| Siphon seed・判定・要求個数 | 16 | 2 | 5 |
| 装備・Enchant・Armor property の有資格寄与 | 72 | 2 | 8 |
| 名指し Artifact の通常使用条件 | 28 | 3 | 7 |
| 解決済み affector 整数値と生成・適用要求数 | 12 | 2 | 3 |
| 合計 | 145 | 11 | 28 |

[oracle-result.json](oracle-result.json) に事前固定した184件の結果を格納した。Known は actual Native terminal の整数列・binary32 値を取得した。Unknown/Unsupported は事前固定した適用契約の入力 guard を照合した。別契約の Native 対照3件は昇格対象から外した。比較は同じ holdout ID での status、指定された出力 value、float 出力の bit 列を使う。

### 同一 owner の G×M snapshot と残量

Native capture definition の +0x100（Source, snapshot）と +0x101（Target, snapshot）書込み、各属性の reflection、attribute descriptor の identity を再確認した。明示的な G と M を同じ spec の解決済み aggregator の値として渡し、snapshot flag の異なる囮を除外する `a14220 → 3d4120 → a142ca` を実行した。個々の適用で `3d2510/3d30e0` の加算後値を `3c9c1f..3c9c4f → 7ceaf0` の実際の属性 vtable へ渡し、Souls+50 の float 書込みと `a22097` の正値整数化を取得した。

整数・半整数だけでなく、非整数の実効値、異なる可能な上限、上限直前、大きい値、反復小加算、既知の0と適用0回を照合した。各適用の clamp 前候補、書込み後残量、整数読取を個別に記録する。次回の計算には実際の float 残量を使う。source/target の ASC 解決、snapshot の実際の発生と受理は明示的な外部条件である。

### Siphon

BP_SoulSiphon の原型初期値、Cooked override の基数1・確率0.2f、共通 vtable を照合した。既に適格な callback に tier I～III と独立に選んだ seed 全32bitを渡し、`ac93b0..ac9411` の更新後整数、低23bitと strict 比較の分岐を取得した。閾値直前・直後、異なる上位9bit、最大 uint32 seed を使用した。Native 分岐は低23bit 1677721 まで当選、1677722 から落選。role3 と SoulComponent が揃う場合の `ac94d3..ac94f6` の要求数は Tier I/II/III に1/3/5。成功抽選でも role2 または component 欠落の場合は実際の要求数0だった。

ここで seed の分布、同一 stream の供給、抽選間独立性、命中から適格 callback の発生率を確定しない。装備カテゴリ・対象/射体の適格性は別の既知境界として要求する。実際の spawn、配達、受理も別の条件である。

### 有資格寄与の全対象

[holdout.json](holdout.json) に列挙した33 source は native catalogue の基準29 ID（+1が27、初期化0の通常 Sword/Bowが2）、Siphon と近接/遠距離 Anima の各 +1、Soul Gathering Boost の1.5倍である。通常 Sword/Bow は `b1c17c..b1c1e7` の0初期化、各登録経路の対応する0上書きなしと、別領域に作用する helper の code window、カタログ getter のゼロ分岐を検査した。Named Artifact の閾値は Harvester と Lightning Rod の2種だけを別途実行した。

公式 Locres は一部の見た目資料の variant 順と一致しない。例として Eternal Knife は `SoulKnife_Unique2`、Truthseeker は `SoulKnife_Unique1`。全対象の exact raw key は source-proof の ItemType と Cooked 記録に示す。装備に適格な一回の効果しか成立しないという条件入力であり、実際の保存済み enchantment/instance の合法性は上流で確認する。

Eternal Knife は base の +1 と固定 Siphon I の効果 +1 を独立に数え、同じ固定効果を二度足さない。固定 I の Native record も再生した。近接と遠距離 Anima は別 ID。Boost は `BP_SoulGatheringBoost` の宣言が `PropertyColorPrio` のみであること、継承された数値1.5fの書込みと乘算 op 1 を照合した。catalog/Enchant は同じ Gathering SetByCaller key、加算 op 0、Boost は別の multiplier key である。Gathering と multiplier は有資格・不適格を明示した1 stack・1 channel の actual Native aggregator を実行して得た。

同一 ID の複数、複数近接/遠距離、4種以上の Artifact は適用範囲外とした。Corrupted Pumpkin 等の raw native ItemType の実装と現在の所持/入手可能性は別である。防具の固定 Boost の実際の個体解決は上流の条件。Verdant Robe は Native base catalogue +1 候補に対して公表値 +2 の由来が未解決であり、対象としない。

### 名指し Artifact の通常使用条件

実際の Harvester (40) と Lightning Rod (15) のカタログ値、native class の +638 判定 vtable と +6b8 閾値 getter、各 slot provider への `Cooldown.Slot1..3` キー書込み、item の同じ slot ポインタと owner の対応を検査した。明示 role3・同じ owner・通常分岐に限り、`aecd90 → c124e0` を実行した。ユニークな64bitキー3件を単一 hash bucket の連鎖へ入れ、対象と下位32bitだけ同一で上位が異なる正カウントの囮キーを先頭に置いた。

各3枠と各閾値の直下・一致・直上、別枠の正カウント、対象枠の0と正のカウントを照合した。対象枠の正カウントは魂 getter を呼ぶ前に偽になる。対象枠が空なら explicit current Soul の float を Native の整数読みへ渡し、カタログ閾値との実比較を記録した。Lightning Rod の bypass true が0残量・自身の正タグでも true/false フラグを返す別対照は通常使用判定から除外する。role、所有者、同型装備合法性、実際の発動受付、タイマー、魂消費をこの終端の結果から導かない。

### soulCountMul と反復数

解決済み有効 entry が明示された整数1/2の場合に限って `8478c0 → a30a34` の実際の map ID 13 lookup と整数乗算、保存値、`a26c0c..a26c65` で同じ ASC/spec へ向かう要求数を取得した。先頭に別 ID の囮を置いた。entry がない対照は `8478f2` の危険な dereference の直前で停止し、数値を返さない。実ゲーム中の設定値、初期化完了、設定変更の適用、受理を仮定しない。

## 再現

管理された同じ原本のある環境でリポジトリ直下から以下を実行する。

```sh
python3 -B research/native/soul-composition-adoption/oracle.py \
  --local-root /path/to/local-game-data \
  --repo . \
  --holdout research/native/soul-composition-adoption/holdout.json \
  --output-dir /tmp/soul-native-replay
cmp research/native/soul-composition-adoption/source-proof.json /tmp/soul-native-replay/source-proof.json
cmp research/native/soul-composition-adoption/oracle-result.json /tmp/soul-native-replay/oracle-result.json
```

同じ holdout の完全再実行2回で原本照合記録と結果は byte 一致した。実行時刻、凍結 commit、SHA-256 は [r3-replay-attestation.json](r3-replay-attestation.json) を参照する。魂の実際の消費、連続発動、実効獲得頻度、時間経過、別の owner/writer、Anima の実回復量、他 artifact の使用判定は本採用の外である。
