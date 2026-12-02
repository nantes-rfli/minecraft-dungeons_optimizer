# Gong of Weakening の候補検索に渡す半径

Windows x64 `1.17.0.0`、ビルド `12688467_cert_bugfixpatch1_2022-11-23` の通常発動で、同じ装備個体・所有者・World に紐付いた検索経路を通る場合を対象とした。入力は装備個体 `+0x480` に保存される内部 ItemPower の binary32 word。終端は `0xb464d1` の original call から `0x8212d0` に入った時点の XMM2 下位32ビットで、単位は `native-distance`。候補列挙、対象適格性、弱体化の適用、表示用半径、実ゲーム結果は判定範囲外とする。

## 原本と入力

Mojang の Windows x64 リリース索引で対象 manifest を特定し、原 EXE と chunk 4 PAK のサイズと SHA-1 を照合した。保持された連続実行記録で原 EXE と復元イメージの対応を確認し、復元イメージを再ハッシュした。chunk 4 の stored header offset `142673920` と `142677388` から `BP_GongOfWeakeningInstance` の `.uasset`（3418 bytes）と `.uexp`（643 bytes）を読み、各エントリの SHA-1 と SHA-256 を照合した。 [原本・派生記録](authenticated-build.json)

Cooked class `BP_GongOfWeakeningInstance_C` は `/Script/Dungeons.GongOfWeakeningInstance` を継承し、CDO export package index 2 は `Default__GongOfWeakeningInstance` を継承元に持つ。strict parse で CDO の property stream の終端まで読み、`.uexp` の `[159,163)` にある `IntProperty WeakenRange` が 500 であることを確認した。Native reflection descriptor `0x4221ca8` の対応先は `+0x4f8`。original constructor `0xb18548` が書いた 400 を確認し、Cooked CDO の直列化に対応する段階で 500 を設定した。 [CDO と Native フィールドの記録](gong-search-radius-source-read.json)

`Codex armor_max_health_native_oracle` が holdout を `2026-12-02T06:13:47Z` に固定した。入力ファイルの SHA-256 は `fcd0b29552933968d69ff060fcb9b69b7aea0b2f811a57e3fa3ce0bb05d0d525`。`Codex native_promotion_merge_review` が固定済み入力、原本、既存 oracle を照合し、`2026-12-02T11:28:50.791Z` に独立実行を開始して `11:28:56.797Z` に完了した。 [固定入力](gong-target-search-radius-holdout.json) [独立実行記録](gong-target-search-radius-oracle-result.json)

## 実行経路

1. original setter `0xb02900` で内部 ItemPower を `+0x480` に保存した。`0xb06e38` から開始し、`0xb06e41` の original virtual dispatch が vtable `0x32f8f88` の `+0x6d8` を通って `0xb41260` に到達した。`0xb4126f` が同じ装備個体の内部 ItemPower を読んだ。
2. `0xb949d0` が `0xa3fa50`、`0xb8f610`、`0x753ef0` を実行し、正規化・非負範囲への clamp・binary32 の係数計算を行った。`0xb4129c` の `MULSS` が Cooked range 500 と係数の積を binary32 に丸めた。表示用 `0xb51f30` にもこの値が分岐した。
3. `0xb412f0` と `0xb412f9` で積を XMM2 に載せて `0xb46420` に移送した。`0xb46462` が値を保持し、`0xb464ba`、`0xb464be`、`0xb464c2` の `CVTTSS2SI`、`MOVD`、`CVTDQ2PS` を実行した。`0xb464d1` で装備個体、所有者、original functor を照合して original call を実行した。`0x8212d0` で XMM2 と return address `0xb464d6` を読み、検索本体の先頭命令の前で停止した。

エミュレータは Unicorn `2.1.4`、MXCSR は `0x1f80`。外部サービスの境界は original owner class、同じ owner の ASC、cue の副作用、準備済みの effect-spec と controller context に限定した。有効な World は利用時の明示条件で、検索内の World lookup `0x82135e` は終端より後にある。帰り先とサービス呼出し順を照合し、半径を供給する命令列と query call は original image で実行した。独立した有理数計算で binary32 の各中間値と終端の word を照合した。 [Oracle](gong-search-radius-oracle.py)

## 観測結果

採用範囲内の28件すべてで Native、有理数計算、Domain の終端 word が一致した。内部 ItemPower が正または負のゼロなら query の半径は 500。境界 `3f83f2e6` の native product `500.99993896484375` は 500、隣の `3f83f2e7` は 501。上限 `42c80000`（100）の native product `835.85595703125` は 835。

Domain は固定した34件で期待どおり Unknown または Unsupported を返し、5つの scope field を一つずつ省いた追加確認も Unknown になった。この39件に半径の返却はなかった。範囲外の raw 診断3件は正の subnormal `00000001` と負の normal `bf000000` が 500、上限直後の `42c80001` が 835 の query argument に達した。3件とも Domain は Unsupported を維持する。 [実行結果](gong-target-search-radius-oracle-result.json) [契約レビュー](gong-target-search-radius-contract-review.json)

## 再実行

`MCD_NATIVE_ROOT` に原 EXE、chunk 4 PAK、復元イメージ、連続実行記録、派生 PAK 索引を用意する。`MCD_RELEASE_INDEX` と `MCD_RELEASE_MANIFEST` には認証記録の publisher document を指定する。Python 3、TypeScript を実行できる Node.js、Unicorn `2.1.4` を使用し、別の出力先で同じ終端 word を照合する。

```sh
python3 -B research/native/gong-search-radius-adoption/gong-search-radius-oracle.py \
  --local-root "$MCD_NATIVE_ROOT" \
  --index "$MCD_RELEASE_INDEX" \
  --manifest "$MCD_RELEASE_MANIFEST" \
  --output-dir "$MCD_REPLAY_RESULTS"
```
