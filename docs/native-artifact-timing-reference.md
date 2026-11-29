# 公式配布 1.17.0.0 の Artifact 時間参照計算

Boots of Swiftness、Gong of Weakening、Shadow Shifter、Enchanter’s Tome、Totem of Shielding の5件について、内部 ItemPower を与えると Native が各消費先へ渡す秒数を計算できる。対象の確定した属性があれば、カスタム duration 関数の返り値や cooldown 候補も求められる。計算は Native-derived の Domain 参照として公開し、Optimizer の採点、Inventory の保存値、Formal の serialized Value からは独立させる。

## 実行

以下の JSON を保存し、`npm run calculate:artifact-native-timing -- /path/to/input.json` を実行する。Node.js 22 以降の TypeScript 実行に対応する版を使用する。

```json
{
  "artifactId": "boots-of-swiftness",
  "gameVersion": "1.17.0.0",
  "build": "12688467_cert_bugfixpatch1_2022-11-23",
  "context": "windows-x64-reviewed-default-artifact-path",
  "internalPowerBits": "3f800000",
  "statusDurationMagnitude": 1.25,
  "cooldown": { "multiplier": 0.6, "overrideSeconds": 0 }
}
```

この入力では自己 GE spec が 1.5 秒、明示した owner の Positive Status Duration を使う custom 計算が 1.875 秒、通常 getter の cooldown 候補が 3 秒。実効時間と次の成功入力は `unknown` を返す。CLI は対象外の要求、算出可能な段階がない要求、JSON の読込エラーを終了コード 2 で表す。

| Artifact | Power 係数を掛ける前の秒数と書き込み先 | cooldown の基準秒数と出力 |
| --- | --- | --- |
| Boots of Swiftness | 1.5、自己の効果 spec。owner の Positive Status Duration は別入力 | 5、通常の候補値 |
| Gong of Weakening | 5、適格な敵のデバフ spec。target の Negative Status Duration は別入力 | 20、通常の候補値 |
| Shadow Shifter | 10、自己の Shadow 効果 spec。owner の Positive Status Duration は別入力 | 5、初回発動時に保存する候補値。別タイマーの未補正10秒やキャンセル返還と区別する |
| Enchanter’s Tome | 8、装備者の対象維持タイマー。付与 GE の lifetime policy は Infinite | 15、通常の候補値 |
| Totem of Shielding | 5、生成した盾 Actor の効果タイマー。別の 10 秒は破棄待ち設定 | 20、通常の候補値 |

Totem の正式な参照先は `BP_TotemOfShieldingShield_C`。交差する projectile と発射元の関係を調べる処理があり、監査 JSON の `/entries/38/targeting/note` に残る radial blast、近距離 mob の push/slow は対象説明として棄却する。projectile ごとの消失・被保護者への命中、滞在率は未確定。既存 Raw manifest が参照する監査 JSON は履歴照合のため保持する。

計算は版・配布 build・5種類の default 経路に限定する。Power は内部 binary32 の8桁16進 bits、有限の正規値またはゼロ、0–100。表示 Power の逆算は行わない。別の数値入力は明示した JSON 数値を一度 binary32 に丸め、範囲外・非有限・非ゼロからゼロへの underflow は対象外とする。status の capture を実装したのは Boots、Gong、Shadow の正の入力。cooldown は明示した実効 multiplier と override が両方必要で、通常 getter が正の小さい override を採用する。明示した multiplier 0 の getter 出力は 0 秒になりうる。slot の cooldown GE、タグの有無や即時再使用まで意味しない。

製品で採用した Boots の2出力と適用範囲は [R3 決定論的 Native Evidence](./native-deterministic-evidence.md) に記載する。この CLI は5種の研究用参照を返す。

基準値と書き込み先は [Native Domain record](../research/domain/artifact-native-timing.json) を参照。2026-11-14 の [2,219件の再生](../research/native/coverage-20261114/artifact-replay.json) のうち、API の Power 範囲に入る Boots fixture 12件と bit 単位で比較する。後続研究 `4e7d4dd` では、公的 manifest の EXE・全47 PAK、15パッケージ、RVA と個別の算術を独立再実行済み。公式資料・局所再生・合成イベント列は出力段階ごとに扱う。[Mojang配布マニフェスト](https://piston-meta.mojang.com/v1/packages/be87f824e3d0be9ad76131d649d14c2878d39fa7/manifest.json)

実効結果を出すには qualified modifier、効果・タグ・対象の受理、再適用・解除、コールバックと入力順が必要。Armor と Cool Down enchant の合成、移動距離、被弾量、Soul 支払い、味方対象選択と projectile 結果はこの API の適用範囲外。R3 または P3B の昇格済み結果を返す経路は持たない。
