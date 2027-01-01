# Shadow Shifterの対象別captureを複製する処理

基準mainはPR #298後の `42fe868f38a1fe002d99494ab6cbf910fcbb1eb8`。同じ認証済みWindows x64 1.17.0.0を使い、通常近接の対象間で攻撃側のShadow効果が変わる場合に、既に取得したcaptureと次のcaptureがどう振る舞うかを調べました。

## 対象ごとに適用を渡す先

[プレイヤーASCの既存同定](../armor-hp-final-path.md)と同じイメージで、Base/Playerのinterface slot `+0x10` が `0x7b9f50` に一致し、既定ASCのconstructorが `0x33f5530` を設定することを照合しました。通常近接の `0x9ce15e` で呼ぶ攻撃側ASCの `+0x588` は、既定クラスでは `0x3635a0` に解決します。この関数は受け取った今回の対象ASCを `0x36360c` で受け手に切り替え、`0x363615` で対象側の `+0x590` にspecの適用を渡します。

対象側のインスタンス、実行時のclass、適用時の状態やcallbackが確定するまで、この呼出しに副作用がないとは判断できません。前後にある攻撃者の登録先への通知やattack componentのlistenerも、対象間の状態変化を確認する範囲に残ります。既定ASCの `+0x590` が `0x362ce0` を指すのは静的な照合結果です。任意の対象にその実装を割り当てる根拠にはなりません。

## 元のNativeコードで再現したケース

前回はsnapshotを作る呼出しの直前までを検証しました。今回は明示した入力を使い、`0x3d94b0` の集約器copyと `0x3d30e0` の単一チャネル計算を実行しました。基準値1、通常に使われる疎なチャネル1つ、適格性が決まった乗算行は最大1件です。1体目のcapture後に、同一sourceの入力行だけを変更して2体目を取得し、両方をもう一度読みました。

| 2回のcaptureに明示した状態 | 1回目の乗算値 | 2回目の乗算値 |
| --- | ---: | ---: |
| 両方で8の行が適格 | 8 | 8 |
| 1回目の後に行を取り除く | 8 | 1 |
| 2回目で8の行が不適格 | 8 | 1 |
| 2回目で適格な行を2.5に変更 | 8 | 2.5 |
| 1回目は行なし、2回目で8の行が適格 | 1 | 8 |
| 1付近の隣接するbinary32値 `3f800001 → 3f800002` | `3f800000` | `3f800002` |

Nativeがsourceとは別の格納先に値をコピーし、1回目のcaptureが後からの状態変更で書き換わらないことを6件で確認しました。1は行なし・不適格の入力や丸め境界で実際に得た値です。実際の効果が未確認の場合の代替値には使いません。また、2回とも8になることだけで同じeffect handleとは判定できません。

独立検証の事前予測では、最後の隣接2値が保存値のまま計算結果にも出ると仮定しました。実際は保存値が両方とも保たれ、計算結果の1回目だけが1に丸められました。乗算行が1件で基準値が1のとき、Nativeは `0x3d316a` の加算、`0x3d316f` の減算で `F(F(1 + magnitude) − 1)` を求めます。Fはbinary32の最近接・偶数丸めです。`3f800001` を足す場合は内側の加算で2に丸められます。保存値のコピーとチャネルでの再計算は別の検証箇所です。

## 再現と次の採用条件

認証済みイメージを用い、元命令でcaptureのcopy・チャネル演算を実行します。Unicornで既知の割当入口に試験用メモリを供給し、参照SDKの既知の `memcpy`・`memset` を結び付けました。callback、効果の適格化、実環境のCRT、対象側のHPやHUDはこのfixtureの外です。[機械可読結果](target-capture-evidence.json)

```sh
python3 -B research/native/shadow-melee-capture-review/replay_target_capture.py \
  "$MCD_SHADOW_IMAGE" "$MCD_REFERENCE_UCRT" > /tmp/mcd-shadow-target-capture.json
cmp /tmp/mcd-shadow-target-capture.json research/native/shadow-melee-capture-review/target-capture-evidence.json
```

実際の複数対象攻撃へ接続するには、同じ攻撃・同じ攻撃側ASCで、対象適用とcallbackを挟んで同じShadow効果ハンドルが各captureで適格かを独立証拠で確認します。実行時の対象側ASCとcallbackが未確定の間は、攻撃全体の倍率やDPS、Optimizerの数値に接続しません。この段階の成果は、比較する入力と観測箇所を限定した研究です。
