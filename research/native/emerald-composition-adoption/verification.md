# Emerald Native 独立照合

Windows x64 1.17.0.0、build `12688467_cert_bugfixpatch1_2022-11-23` の指定終端を対象とする。Product evaluator と別の Native 実行者が開発資料の境界から事前に `holdout.json` を選び、commit `130b925e849eeead9037604e5187d13793344de9`（2026-12-18 05:15:12 UTC 入力確定）で保存した。開発側の Python evaluator・入力実行ハーネスは読み込まず、認証済み image の命令を独立の Unicorn 実行で再生する。期待する整数列は開発式から転記せず、Native の実際の返却値・書込み・呼び出しを採録する。

## 原本と素材

[source-proof.json](source-proof.json) は公式 release index と manifest の接続、配布 EXE の size・SHA-1・SHA-256、復元 image の receipt、使用した PAK 0・5 の manifest 認証、PAK index と該当 member の位置・header・digest を記録する。Ingame map と Prospector、Looting、EmeraldDivination の Blueprint を PAK から直接読み、既存の pinned Probe/UAssetAPI の parse と binary equality を確認した。原本や抽出素材は同梱しない。

`ItemDropChanceActor_2.Drops` の順序、Exclusive、Min/Max Probability、Min/Max Amount、TimeToMaxSeconds を抽出した。Prospector・Looting の native parent と `DropRateIncreasePerLevel=1.0`、EmeraldDivination の native parent と `PercentageToSpawn` の 0.05f 上書きを確認した。Native の反射オフセット、カテゴリ enum、vtable 接続、constructor の ID と初期値、乱数整数入力に共通する IAT と binary32 変換定数を別途実行または原命令から照合した。Unicorn 2.1.4・MXCSR 0x1f80 を使用する。

## 事前固定した照合結果

| 検証終端 | 既知 | Unknown | Unsupported |
| --- | ---: | ---: | ---: |
| Ingame の順序付きドロップ種別・消費抽選数 | 26 | 5 | 7 |
| Emerald 1レコードの数量 | 105 | 2 | 4 |
| Lucky Explorer の通知単位 carry・生成要求・成功戻り | 6 | 3 | 5 |

[oracle-result.json](oracle-result.json) に各固定 ID の結果を保存した。Unknown と Unsupported の判定は適用契約の入力範囲を検査する。必要な抽選値が不足した2ケースでは、実際の Native 実行が次の整数抽選に到達した時点で停止した。対象外の数値・状態・role・特別な経路は既知の空結果に置き換えない。

### 選択

- 命令 `858170 → 857f50` の返す ordered records を原配列から読む。カテゴリ Food/Consumable/Arrow/Emerald は生成レコード種別 0/1/3/4 に対応する。比較命令 `858025` と `a68412` が読む binary32 閾値と抽選値の bit 列を、順序とともに記録した。
- 事前履歴なし、最大履歴、明示された valid 履歴を確認した。後者は Food の係数が 0〜1 の有限数、最終時刻と現在時刻が 0〜2000 の整数かつ未来の最終時刻を持たない範囲である。選択側の時刻書き込みも trace で記録する。連続実戦で履歴が固定されるという仮定は置かない。
- 同じ装備に集約済みの Level 7 を渡す場合と、別装備の Level 4・3 を渡す場合を異なる装備状態として実行した。固定抽選列では前者だけが種別4を選択し、前者は5個、後者は6個の抽選を消費した。装備内集約の根拠は既採用の別 claim に依存する。3件の Prospector がすべて成功した対照では3通知あっても種別4は1件だった。
- Food、Consumable、Arrow の先行当選と Looting の追加当選後には Prospector 追加抽選を行わない対照を確認した。先行当選に加えて基礎 Emerald 抽選で当選する場合は2レコードを生成した。
- 外部サービスには world、同じ owner、装備・Enchant列挙、固定済み領域への vector 確保、個体状態解決、整数乱数の指定値を渡した。成功通知は記録のみとして同期再入しない。Native が基礎閾値と追加閾値を算出し、各比較・反復・排他条件・レコード内容を決める。
- 追加の対照では role 2 と disabled が0抽選で停止し、Emerald 除外フラグが3抽選で停止した。同一 owner が解決できない対照でも基礎 Emerald が当選し得た。これらの分岐は Product の許可対象に含めない。

### 数量

`af5df0` の Native return まで実行した。選択済み type 4、Min 1、Max 5 を明示し、実際の世界設定取得サービスへ profile の a=1〜3、b=1〜7 を供給する。21 profile の5数量帯すべてに事前固定した105件の個別抽選を実行した。さらに profile (1,1) で0〜32767の全整数入力を同じ完全 getter に通したところ、出力1〜5の件数は6554、6553、6554、6553、6554だった。数量を難度の UI 名称に対応づける根拠は本契約の外にある。

### Lucky Explorer

`a6c290 → a79210` の正の owner 通知の持越し更新と判断を実際に実行した。初期 carry は0、Tier I〜III、各増分1〜1000の整数、通知は最大64個。生成要求 `a79427` と `a7946b` には明示した Emerald 型・同じ world・同じ owner・1単位を渡すことを検査した。位置用の外部乱数は7021と28181に固定し、生成成功戻りは合成 actor、任意の表示用 component は非存在とした。原命令の生成成功/失敗分岐、反復回数、carry 書込みは置き換えない。

正の増分通知ごとに抽選は1個だけ消費される。Tier III の成功時は要求が5件で、すべて非nullの戻りを受けた。失敗生成の対象外対照では4件目の戻りがnullになり、同じ通知ではそこで反復を打ち切っていた。実際の actor 生成・歩数から通知数への変換・取得・残高は別境界である。

## 再生

管理された原本を持つ環境でリポジトリ直下から実行する。

```sh
python3 -B research/native/emerald-composition-adoption/oracle.py \
  --local-root /path/to/local-game-data \
  --repo . \
  --holdout research/native/emerald-composition-adoption/holdout.json \
  --output-dir /tmp/emerald-native-replay
cmp research/native/emerald-composition-adoption/oracle-result.json /tmp/emerald-native-replay/oracle-result.json
cmp research/native/emerald-composition-adoption/source-proof.json /tmp/emerald-native-replay/source-proof.json
```

同じ固定入力で2回実行し、結果と原本照合記録は byte 一致した。実行時刻、commit、各 SHA-256 は [r3-replay-attestation.json](r3-replay-attestation.json) を参照する。

独立整数入力が一様分布であること、抽選列の時系列独立性、実際の kill 帰属、全選択レコードの後段通過、受取人、通知頻度、取得率、残高差や秒間効率は確定していない。これらを条件付き生成量へ使う場合は明示条件とし、未知入力を数値に置き換えない。
