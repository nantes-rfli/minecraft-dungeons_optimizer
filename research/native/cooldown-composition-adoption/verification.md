# Cooldown Composition の独立 Native 照合

対象は Windows x64 1.17.0.0、build `12688467_cert_bugfixpatch1_2022-11-23`。Native 実行者は Codex /root/enchant_product_implementer、独立 Product evaluator の実装者とは別担当である。2026-12-21 03:58:15 UTCに [holdout.json](holdout.json) を固定し、commit `4d185c640dfe9f4dcf8050c19a4f4662d6f475d5` に保存した。原命令の実行前に入力と適用契約を固定した。公開研究と一致する不可避の Level 1～9 および定数カタログの入力は公開域の原本再構成と記録し、未使用 Level 10～12、小数境界、組合せ・資格・override は独立入力にした。先行研究の evaluator や再生ハーネス、Product の evaluator を読み込んでいない。

[source-proof.json](source-proof.json) に、公式 release index と manifest の接続、実行ファイルの size/SHA-1/SHA-256、認証済み復元 image と receipt、使用 PAK 0・4・5、および23メンバーの元位置・header・サイズ・SHAを記録した。既存の低層 Probe/UAssetAPI で、Named Artifact 8種・Celerity・ItemCooldownDecrease・Guard's Armor の Cooked 11 package を再読し、binary equality を確認した。英語 Game.locres の実際の ItemType 名称と文字列の位置も再取得した。参照 SDK 10.0.22621.1 の UCRT および forwarder の SHA-256、PE reader の SHA-256、powf の export RVA 34630h を照合。Unicorn 2.1.4 で SDK SSE2 path を有効にし、MXCSR 0x1f80 に固定した。原資料や抽出した素材は同梱しない。

## 固定照合結果

| 終端 | Known | Unknown | Unsupported |
| --- | ---: | ---: | ---: |
| Celerity Level の倍率・spec divisor・通常カード整数 | 12 | 2 | 5 |
| 名指し Artifact の Native 基準時間とカード整数 | 8 | 1 | 2 |
| Native cooldown 説明の表示有無・数値引数・formatter 分岐 | 20 | 1 | 6 |
| 有資格 Division 合成と名指し通常 getter | 51 | 5 | 12 |
| 合計 | 91 | 9 | 25 |

125ケースの結果は [oracle-result.json](oracle-result.json) にある。Known とした値・binary32・分岐は原命令と実際の SDK 命令から取得した。明示された適用条件や入力の欠損は Unknown、別版・範囲外・追加条件は Unsupported とする。対象外の Native 対照3件は別に格納した。

## Celerity と標準 Guard property

Celerity の Cooked CDO は native class Celerity を継承し数値上書きはない。ID94、Native object/functor、説明 formatter の pointer、適用 vtable を照合した。入力 Level 1～12 を `a7a940` へ供給し、0.85f と Native の丸め済み指数を実 SDK powf に渡す。CPU の入力 base/exponent bits、q の返却 bits、`a71ab0..a71af5` が実際に書いた同じオブジェクトの spec divisor を別々に採取した。

Level I～III は `a64252 → c87a30` で負の説明符号を照合し、`c87afa..c87b16` の整数を読み取った。短縮説明値は18%、29%、38%である。合算された Level 4～12 に通常枠カード表示を適用する契約は持たない。

Guard's Armor は公開画面の表記と公式 Locres/Cooked の raw ItemType `CowardsArmor` が対応する。Native 登録の `153364..15336b`、`153457..15345f` が property array に ID6 と ID8 を書くことを確認した。Armor property ID6 は enum `EArmorPropertyID::ItemCooldownDecrease` である。BP_ItemCooldownDecrease から native ItemCooldownDecreaseGameplayEffect への import と、数値の追加上書きがないことを再読した。native の +128 初期値0.6fと `936421..936445` による divisor bits `3fd55555` の spec 書込みを取得した。

Celerity と Guard はそれぞれ同一属性 ItemCooldownMultiplier と実 op=2 (Division) を用いる。Celerity の適用と effect definition は key global RVA `44ac388` で対応し、Guard 側の適用と definition は RVA `449aa38` で対応する。両 effect の key を勝手に同一視せず、解決済みの別の1-stack レコードとして順序付き channel へ渡す。Native の有効化・解除・所有者/資格の成立自体は外部境界。

## Native 基準秒数と説明引数

| ItemType | Native 基準秒数 | カードの整数引数 |
| --- | ---: | ---: |
| Boots of Swiftness | 5 | 5 |
| Harvester | 4 | 4 |
| Lightning Rod | 2 | 2 |
| Corrupted Seeds | 10 | 10 |
| Gong of Weakening | 20 | 20 |
| Totem of Shielding | 20 | 20 |
| Enchanters Tome | 15 | 15 |
| Shadow Shifter | 5 | 5 |

Named Artifact の CDO は ItemIdName と serialized ItemId が raw ItemType と一致した。Corrupted Seeds は raw ItemType `CorruptedSeeds` と英語表示用 localization key `CorruptedSeeds_Unique1` の関係を同じ Native 登録（152ff9、1530ad、1530bb）で確認した。catalog builder の literal writer または x64 float parameter transport、`b6500d → b1b5ab → 6df440` の格納・読取を実行した。Harvester、Lightning Rod は `b672d0..b67344` の transport も照合した。

カード表示可否は `af4aad → b66880` で base>0 の条件を実行する。基準8件は全て `b4c480 → c86b40` の整数 formatter に進み、`%i` の実引数を取得した。明示 +0 の場合は行を出さず、負数・負ゼロは別契約なので Product raw input から拒否する。

小数は整数に固定して返らない。Native は `b4c4af..b4c4cb` で round-to-nearest-even の中間候補を整数化して float に戻し、元 float と比較する。整数と一致する場合のみ `c86b40`、不一致時は `c86d40` の小数 formatter へ進む。後者は元の binary32 値を binary64 に変換して `%.1f` の実引数として渡す。独立した小数境界・正の最小 normal/subnormal・中間丸め整数0となる値でも、実際には小数 branch へ進んだ。ここで取得するのは `%i`/ `%.1f` とその数値引数であり、外部の文字列 formatter による最終表示のロケール・丸め文字列は終端の外である。テンプレートは `{0} cooldown`。

## Division と普通 getter

すべて同一 owner の解決済み ItemCooldownMultiplier channel、基準1、1 stack、他の演算レコードなしを要求した。資格と順序を明示し、合算済み Celerity object は最大1、標準 Guard property は最大1。Native `3d2510 → 3d30e0` の各 stack 後 divisor、資格、各 record 後の分母 bits、最終の分子と分母 bits、実際の multiplier を採取した。独立固定ケースでは順序を変えた7組の最終 bits はすべて一致した。両順序で中間分母を採取している。

別記の `supplementalOrderSensitivity` は固定ケース実行後の公開域も含む追加の原本再構成で、独立 holdout 件数には含めない。Boots に対して全12 Level・両順序を Native で実行した。Level 9 のみ Guard 先頭と Celerity 先頭に1 ulp の差を再現した。multiplier は `3e6a83cf` と `3e6a83d0`、getter は `3f929261` と `3f929262`。他の11 Level はこの構成では同値だった。

通常 getter の実行には明示した owner/class/ASC、resolve済みの同一 ItemType record、attribute descriptor、冷却 multiplier と override の binary32 値を供給した。実際の `aecae0` は所属する named item の catalog lookup、Artifact subtype、同一 ASC の通常2属性読取、基準との乗算、正の小さい override のみを採用する分岐、return までを実行する。結果直前の caller terminal で停止し provider/timer を起動しない。

- Boots、Harvester、Corrupted Seeds、Gong、Totem は各 CDO の native class vtable +6d8、実 dispatch site（AE6070、B413CC、AE7936、B41318、B44EED）から ordinary activation path の `ae8c90 → aecae0` を実行し、AE8D12で停止した。
- Lightning Rod と Enchanters Tome は targeting 操作の終了側である。native class の +6d8=833A80、+730=B62680/B06830、`b626c6 / b06846 → 862b00` を照合した。継承 ctor `82628b` が +489=1 と設定する。関係する外部処理の後、targeting-end continuation `862d85` の flag branch と actual getter call `862daf → aecae0` を実行し、862DB4で停止した。終了した操作からの取得値であり、最初の発動開始・成功・消費との因果を仮定しない。
- Shadow Shifter は native 基準カードのみを本契約に含め、通常発動 getter の集合には含めない。旧採用の initial candidate store は別の終端である。

正の override と等値/直前/直後、正の最小 subnormal、資格 false、明示0、各 Artifact 名を照合した。override 採用 branch（AECC70）、整数秒に丸める前の getter bits を実際に記録した。別 owner、実際の有効化時刻、共通ロック、同型 Artifact、実戦での受理・再使用・消費は本契約の外である。

## 再生

管理された原本のある環境で、リポジトリ直下から実行する。

```sh
python3 -B research/native/cooldown-composition-adoption/oracle.py \
  --local-root /path/to/local-game-data \
  --repo . \
  --holdout research/native/cooldown-composition-adoption/holdout.json \
  --output-dir /tmp/cooldown-native-replay
cmp research/native/cooldown-composition-adoption/source-proof.json /tmp/cooldown-native-replay/source-proof.json
cmp research/native/cooldown-composition-adoption/oracle-result.json /tmp/cooldown-native-replay/oracle-result.json
```

同じ固定入力で完全2回実行し、source proof と結果を byte 照合した。Native 実行時刻、凍結 commit、各 SHA-256 は [r3-replay-attestation.json](r3-replay-attestation.json) を参照する。
