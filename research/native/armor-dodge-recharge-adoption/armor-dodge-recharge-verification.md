# ID 19 回避リチャージ基準秒の独立 Native 照合

公式 Windows x64 版 1.17.0.0 の Plate Armor、Reinforced Mail、Full Metal Armor、Cauldron Armor、Stalwart Armor が対象。適格な ID 19 のみが作用する同一所有者の既定リチャージ経路で、Native `0x3a8cbc` が retained active effect の `+0x70` に書く binary32 の基準秒を照合した。

2026-11-30 20:47:12 JST に5件の holdout と判定基準を固定した。2026-12-01 09:05:12 JST の最終再実行で、装備ごとに8件、計40件の出力が独立計算とビット単位で一致した。現行 Domain は40件の Native 出力と一致し、110件のガードを所定の状態に分類した。ガードのうち30件では、適用外の原書き込みまたは迂回も Native で観測した。各契約レビューは、固定された契約と該当装備の最終実行結果を SHA-256 で結ぶ。

## 配布資料と装備の結び付け

Mojang リリース索引と manifest を照合し、Shipping EXE および PAK 0・4・5 の長さと SHA-1 を manifest と比較した。復元像は EXEとの対応を記録した再構成レシートと SHA-256 を再照合した。公式 PAK 内で12個の Cooked ファイルについて、個別のエントリー位置・保存ヘッダー・保存バイトの SHA-1・展開後 SHA-256 を確認した。厳密な CDO パーサーで各装備の `ItemIdName` と `ItemId.SerializedId`、Cooked 親、対象値を差し替えるプロパティがないことを確認した。公式 Registry の照合範囲は `BP_DodgeCooldownIncrease` の1レコード。旧抽出物との比較もこのレコードの全パース済みフィールドに限定した。 [認証済み配布資料](./authenticated-build.json) · [読取り記録](./armor-dodge-recharge-source-read.json)

| 装備 | Native 固有・継承経路 |
| --- | --- |
| Plate Armor | 実カタログの `0x15c876/0x15c881` から固定レコード書き込み `0xb64991` まで走らせ、独立した ID 19 を確認。 |
| Reinforced Mail | `0x16c689/0x16c694` から同じ固定レコード書き込みを通り、独立した ID 19 を確認。 |
| Full Metal Armor | `0x15cd05` が Plate を選ぶ。独自 ID 9 の生成と Plate からの ID 19 転送を実命令で確認。 |
| Cauldron Armor | Cooked の親は Full Metal。Native の `0x15cacb` が直接 Plate を選び、ID 19 を転送する。 |
| Stalwart Armor | `0x16c907` が Reinforced を選び、固定レコードを転送する。固有 Potion Enchantment は別経路。 |

## 実行境界

1. 元コンストラクターの `0x91bb6f` と `0x91bb96` が倍率 2.0 と ID 19 を設定する。`DodgeCooldown` の同一 FName 構成を効果定義 `0x91bc66` と SetByCaller 書き込み `0x934eef` で確認した。元の所有者 role 3 判定、自己 ASC への virtual 呼び出し、SetByCaller の保存と読取り、Multiplicative の1スタック計算を実行した。ゲームのオブジェクト解決と適用済み状態、FName の登録値とアロケーターはスコープに合わせた合成データで明示的に束縛した。
2. `0x3d1130` の元命令で、単一チャネルの Multiplicative レコードに算出済みの倍率を書き込んだ。既定 Recharge コンストラクターから効果種別、対象・非スナップショットの `MovementAttributeSet.DodgeCooldown` 記述子と mode 0、係数1・前後オフセット0・曲線なしを読み取った。同じ所有者 ASC の既存 aggregator を `0x3a8b05 → 0x3ac060 → 0x369400 → 0x3ac0e0 → 0x3b1250` の元捕捉経路で保持した。
3. コールバック適用後と宣言した入力基準秒を aggregator に置き、元の更新ゲート `0x3a8c0f` から、捕捉処理 `0x3a9c70 → 0x3ab6e0`、適格レコードの評価 `0x3d2c60 → 0x3d31e0 → 0x3d30e0`、既定 Duration の加算・乗算・加算を順に走らせた。出力を、独立した binary32 の正確な2倍と比較した。採用範囲の実行は書き込み直後で止め、後段の時間補正やリチャージ処理を呼び出していない。
4. 診断では、locked が書き込みを迂回することを確認した。±0 は `00000000`、負の入力は負の値を書き込み、その後に正の時間処理を迂回した。最小 subnormal の出力は `00000002`、最初の正の overflow の出力は `7f800000`。製品で採用した入力と出力は正の有限 normal 値に限る。実際にリチャージが完了する時刻、再回避の成功、他効果との組合せは別の証拠を要する。

## 再現

認証済みの手元資料を各引数に指定する。結果は終端のビット列と照合メタデータのみで、配布資料そのものは含まれない。

```sh
python3 -B research/native/armor-dodge-recharge-adoption/armor-dodge-recharge-oracle.py \
  --index "$RELEASE_INDEX" --manifest "$MOJANG_MANIFEST" --local-root "$MCD_LOCAL" \
  --output-dir "$OUT_DIR"
```
