# Shadow Shifter の手動解除で枠に渡すクールダウン秒数

Windows x64 `1.17.0.0`、ビルド `12688467_cert_bugfixpatch1_2022-11-23` の Shadow Shifter を検証した。対象は authority role 3 の手動解除で前段の受理を通過し、既知の装備個体と枠、所有者の ASC、有効な retained effect とタイマーを確認できる場合の binary32 秒数。観測点は original call `0xb62a29` の直前の XMM1 下位32ビット。枠の provider 呼出し後の状態と再使用可能時刻は観測範囲外とする。

## 原本と入力

Mojang の Windows x64 リリース索引から対象 manifest を選択し、原 EXE と chunk 0 PAK のサイズおよび SHA-1 を照合した。復元イメージは保持された連続実行記録から原 EXE との対応を確認した。PAK 索引の locator と stored header を照合し、二つの Cooked member を原 PAK から取り出した。各段階の SHA-256 と locator は [認証記録](authenticated-build.json) に格納した。

`BP_ShadowSplinterInstance` の Cooked CDO は `/Script/Dungeons.ShadowSplinterInstance` を継承する。CDO の property stream は終端まで解析した。`PercentageDurationRemainingToCancel` は original reflection `0x426cd10` の `+0x4fc` に対応し、constructor `0xb19784` の `3f000000` を継承する。`PercentageOfTotalCooldownRefunded` は `0x426cce8` の `+0x500` に対応し、Cooked CDO export package index 2 の `.uexp` `[159,163)` に `3ecccccd` がある。通常 getter の base 5 は Native catalog `0x16e908` 由来。 [CDO と反射フィールドの記録](shadow-manual-cancel-source-read.json)

独立 holdout は `2026-12-02T05:50:14Z` に観測値を含めず固定した。SHA-256 は `4c320313a44eb160c8ad2fccedeef3a9292b47ce69397e699c24a1e687c17d01`。 [固定入力](shadow-shifter-manual-cancel-holdout.json)

## 実行経路

1. original authority 比較 `0xb43819` から開始し、`0xb43829` の最初の判定を実行した。受理経路では `0xb43838` の Shadow virtual slot `+0x680` から `0xb5ef80` に入る。受理経路の fixture は、最初のタイマー残量に保存済みの候補秒数を設定して前段の受理を成立させた。Domain のタイマー入力は cleanup 後の二度目の残量を表す。
2. original `0xb01ed0` の cleanup で同じ owner ASC のサービス境界を通過する。そこで明示的な cleanup 後のタイマー状態を結び付けた。`0xb5ef8e/97` は retained effect handle `+0x530` と非零 timer handle `+0x508` を検査する。`+0x528` の retained effect ASC は provider 呼出し後の解除用で、getter はそれより前に owner から ASC を取得する。
3. `0xb5efa4` から二度目の `0xb4b710` に入り、original `0x2306900` で TimerManager entry と handle の一致を確認した。`0x2312bc0` はタイマー値と時刻の差を native binary32 に変換する。`0xb4b797/a4/a7` は残量を `F(saved * 0.5)` と比較し、等しい場合も true を返す。`0xb5efa9` がこの結果を転送する。
4. `0xb629e0 -> 0xaecae0` は同じ owner ASC の `ItemCooldownMultiplier` と `ItemCooldownOverride` を現在の capture から読み、`F(5 * multiplier)` を再計算する。正の override がその積より小さい場合は override を使用する。二度目の timer 比較が true なら `0xb629f1/f9` で `F(C * F(1 - F(0.4)))` を実行する。false なら `C` をそのまま使用する。
5. native `0xb028e3` で紐付けた枠の interface を `item+0x4b8` から読み、保存済みの24バイトの context をコピーする。`0xb62a1d` が XMM1 に最終引数を移す。`0xb62a29` の provider vslot `+0x40` は original `0xb62ad0` を指す。検証は call の直前で停止し、XMM1 の値、枠と item の対応、コピーされた context を照合した。

`F` は binary32 の最近接偶数丸め。Unicorn `2.1.4` で original Windows x64 mapped image を実行し、MXCSR を `0x1f80` に固定した。結び付けた外部状態は、World、装備枠、registry、cleanup 後のタイマー状態、明示的な同一 owner ASC の有効な capture。タイマーの解決、残量の変換と比較、通常 getter、返還演算、XMM1 への移送を原命令で実行し、独立した有理数モデルで各 binary32 word を照合した。 [再実行コード](shadow-manual-cancel-oracle.py)

## 観測結果

19件すべてで Native、独立した有理数モデル、Domain の terminal word が一致した。固定した33件の Domain guard でも Unknown または Unsupported が一致した。等価点 `N01` は `409e244f`、直下 `N02` は再計算した全額 `4103c8ec`、直上 `N03` は再び `409e244f`。`N12/N13` で負と正のゼロを確認し、`N15/N16` で subnormal な比較閾値を通した。 [Native 実行結果](shadow-shifter-manual-cancel-oracle-result.json)

raw 診断は7回。`G21` は getter の積が `7f800000` でも有限 override `3f900000` を選んで terminal `3f2ccccd` に到達する。`G22/G23` の raw terminal はそれぞれ subnormal `004ccccd`、infinite `7f800000`。この3例の Domain 状態は Unsupported。`G26` の active effect handle sentinel と補助 `G27` の零 timer handle は cleanup 後に早期終了し、`G28` は最初の比較で手動解除に入らない。`G27` で解除用 `+0x528` だけを空にすると、getter 用に結び付けた owner ASC から計算し、raw terminal に達した。Domain の受理条件には解除用 ASC の確認も含まれる。 [契約レビュー](shadow-shifter-manual-cancel-contract-review.json)

## 再実行

ローカルに保持した原 EXE、chunk 0 PAK、復元イメージ、連続実行記録と派生 PAK 索引を `local-root` に用意する。`index` と `manifest` には認証記録の publisher document を指定する。Python 3.11 以降、Node.js の TypeScript 実行環境と Unicorn `2.1.4` を使用する。別出力先で再実行すると、新たな実行時刻と同じ terminal word を確認できる。

```sh
python3 -B research/native/shadow-manual-cancel-adoption/shadow-manual-cancel-oracle.py \
  --local-root "$MCD_NATIVE_ROOT" \
  --index "$MCD_RELEASE_INDEX" --manifest "$MCD_RELEASE_MANIFEST" \
  --output-dir "$MCD_REPLAY_RESULTS"
```
