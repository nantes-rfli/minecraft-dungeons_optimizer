# Enchanter’s Tome の保持対象に対する距離解除要求

Windows x64 `1.17.0.0`、ビルド `12688467_cert_bugfixpatch1_2022-11-23` の Enchanter’s Tome を検証した。authority 側で通常の sweep が進行しており、有効な weak handle で参照される既存対象が1件ある場合を対象とする。同じ World の所有者と対象に有効な root があり、継承元の tick 処理後の X、Y 座標を入力する。終端は `0xb051ce` の実 AL をゼロ拡張した距離による解除要求の真偽値。新規対象の補充、解除処理の本体、効果残存時間は終端より後の範囲にある。

## 原本と既定値

Mojang のリリース索引から対象 manifest を特定し、原 EXE と chunk 4 PAK のサイズ、SHA-1、SHA-256 を照合した。連続実行記録の SHA-256 と原 EXE から復元イメージへの対応を確認し、復元イメージを再ハッシュした。chunk 4 の stored header offset `603265024` と `603268479` から Tome instance の `.uasset`（3405 bytes）と `.uexp`（585 bytes）を取り出して検証した。 [原本と派生記録](authenticated-build.json)

`BP_EnchantersTomeInstance_C` は `/Script/Dungeons.EnchantersTome` を継承する。CDO export package index 2 の template は `Default__EnchantersTome`。公式 member を strict parse して CDO property stream の終端まで確認した。Cooked export の6つのプロパティに `TargetRange` と `TargetBreakRange` の上書きはなく、関数 export は0件。Native reflection descriptor `0x4214258` と `0x4214230` はそれぞれ `+0x56c` と `+0x570` を指す。original constructor の `0xad8a0d` と `0xad8a17` を実行して 1400（`44af0000`）と 1500（`44bb8000`）の書き込みを確認した。 [CDO と Native フィールドの照合](tome-distance-release-source-read.json)

独立 verifier の `Codex native_promotion_merge_review` が入力と判定境界を観測前に固定した。通常の vslot dispatch を確認した時点で、最初の固定版にあった実行手順「timer dispatch」の記述だけを訂正し、値、順序、分類を保って `2026-12-02T11:47:30.622Z` に再固定した。SHA-256 は `e51fce0aaae3f8d84de5f1c6f91938081c7cfb448144cc99130c53546613c065`。原本再認証を含む本実行は `2026-12-02T11:51:40.641Z` に開始し、`11:51:45.506Z` に終了した。 [固定入力](tome-tracked-target-distance-release-holdout.json) [実行結果](tome-tracked-target-distance-release-oracle-result.json)

## 原命令の経路

1. `0x1d5c890` で global object table のフラグと vslot `+0x140` の World を検査した。original World 解決と `0x1d5c8fe` の call を実行し、Tome vtable `0x32c9760` の `+0x420` から `0xb05080` に入った。authority role 3 と通常 sweep が進行中であることは入力条件として与えた。この経路には、別の maintenance timer 設定 `0xb007db` で登録されるコールバック `0x848810` は含まれない。
2. `0xb050ac` の inherited tick と、同じ World の原 World 解決を実行した。item `+0x558` にある同じ weak handle を `0xb050da` と `0xb05163` から原 validity 関数 `0x1257c70` で検査し、どちらも返り値 1 を確認した。item `+0x108` の owner は original class check を通過した。`0xb051a1` の original resolver `0x1256770` は同じ object table entry から保持対象を解決した。
3. `0xb051a6` と `0xb051af` が `MAXSS(1400, 1500)` で比較閾値を求めた。`0xb051be` の call は `0x1d4cb00` に対象と owner を渡した。両 actor の root は `+0x158`、root 内の位置は `+0x1a0`。X、Y 座標を一度 binary32 に丸めて root に置いた。原命令が Y と X のそれぞれで `SUBSS` と `MULSS` を実行し、`ADDSS` で加算し `SQRTSS` で距離を求めた。
4. `0xb051c3` の `COMISS` と `0xb051c6` の `JBE` を実行した。比較時点の水平距離が 1500 を超えると `0xb051c8` が AL を1にし、等しい場合を含む内側では `0xb051cc` が AL を0にする。`0xb051ce` で AL を読み取った。
5. 1のときは `0xb05200` と `0xb05207` が index と serial をコピーし、original `0xb0525e` の call が `0xaf0560` に同じ Tome と同じ weak handle を渡した。入口でこれらと return address `0xb05263` を照合して停止した。0のときは、この距離分岐による call を通過せず、補充処理直前の `0xb052e5` で停止した。

Unicorn `2.1.4` と MXCSR `0x1f80` を使用した。明示した World、class cache、object table、actor root を用意した。実行時に結び付けたサービスは true 経路の `0xff3310` が要求する32バイトのローカル weak-handle バッファだけで、以降の書き込みと call は原命令で進んだ。独立した有理数モデルが最近接偶数丸め、平方根の丸め、終端フラグを照合した。 [Oracle](tome-distance-release-oracle.py)

## 結果

採用範囲の31件すべてで、実 AL、有理数モデル、Domain の判定が一致した。固定ガード30件と、scope の構成項目を一つずつ省いた追加確認5件では、期待する Unknown または Unsupported を返した。いずれも解除要求の真偽値を返さなかった。 [契約レビュー](tome-tracked-target-distance-release-contract-review.json)

X 軸で 1500 の直下は0、ちょうど1500も0、直上の binary32 `1500.0001220703125` は1。9対12の斜めの座標でも境界を通過する。1400の直上は0で、保持中の比較では `TargetBreakRange` が閾値となる。Z の大きな差を持つ2件でも、XY が境界ちょうどなら0、直上なら1。正常な入力同士から生じる subnormal の差や平方は原命令で観測した。差、平方、加算でそれぞれ overflow する3件では raw Native が距離を正の無限大として解除要求の入口に達し、Domain は Unsupported とした。 [ステージ別観測](tome-tracked-target-distance-release-oracle-result.json)

## 再実行

`MCD_NATIVE_ROOT` に原 EXE、chunk 4 PAK、照合用 Cooked コピー、復元イメージ、連続実行記録、派生 PAK 索引を用意する。`MCD_RELEASE_INDEX` と `MCD_RELEASE_MANIFEST` には認証記録の publisher document を指定する。Python 3、TypeScript 実行に対応した Node.js、Unicorn `2.1.4` を使用し、別の出力先で終端の word を照合する。

```sh
python3 -B research/native/tome-distance-release-adoption/tome-distance-release-oracle.py \
  --local-root "$MCD_NATIVE_ROOT" \
  --index "$MCD_RELEASE_INDEX" --manifest "$MCD_RELEASE_MANIFEST" \
  --output-dir "$MCD_REPLAY_RESULTS"
```
