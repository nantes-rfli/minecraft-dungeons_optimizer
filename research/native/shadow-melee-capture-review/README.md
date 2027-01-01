# Shadow Shifterの近接補正を取り込む時点

対象は認証済みWindows x64 1.17.0.0、build `12688467_cert_bugfixpatch1_2022-11-23` の通常近接処理です。基準mainは `9cbe776d1cb69154b81777e1dc81a246f3426f74`。この調査では、1回の近接攻撃で複数対象を処理する場合に、Shadowの補正をどの時点で読み、通常の不可視解除がどこに位置するかを確認しました。

## 確認できた処理

- Shadowの自己効果は `Magnitude` を書き込んでから適用へ渡します。通常の初期値は `0xb19769` のbinary32 `41000000`（8）です。後継のCooked GameplayEffectはNativeの `ShadowSplinterGameplayEffect` を継承し、CDOの上書きは `UIData` のみです。効果のNative側（`0xb20f20`）と近接計算のcapture設定（`0x7a200b`）が同じ `MeleeAttackDamageMultiplier` のgetterを参照します。効果側の `Magnitude` と書き込み側の名前は同一です。[既存の認証記録](../additional-artifact-duration-adoption/authenticated-shadow-build.json) · [Cooked CDO](../additional-artifact-duration-adoption/artifact-status-duration-cdo-provenance.json)
- 近接側は呼出中に保持した同一sourceのASCを、各対象の `0x9cdae1 → 0x9befa0 → 0x3a0ba0` に渡して、その回のspecを初期化します。captureの設定値 `0x100`（source、snapshot有効）は `0x7a205f`。構築時のsource captureは `0x3a0dbd → 0x3b8c60 → 0x3ac150 → 0x369400 → 0x3ac0e0` に進みます。ここで現在の集約器をコピーする呼出しと、参照のまま扱う呼出しを分けます。対象ごとにcaptureを作るため、1体目の値を全対象へそのまま使う根拠はありません。
- 各対象の処理には `0x9cdd4e`、`0x9ce15e`、`0x9ce46f`、`0x9ce4ea` の呼出しがあり、次の対象へは `0x9ce70f → 0x9cd5e0`。通常末尾の不可視解除要求はこの反復から出た後にあり、role 3とcomponentの条件を通る場合に `0x9ce8c8 → 0x7d1450` で `StatusEffect.Invisible` を指定します。この末尾の解除要求では「1体目の直後に必ず解除される」と説明できません。

## 計算に渡す際の境界

[追試](target-application.md)では、対象ASCに適用を渡す箇所と、既に作ったcaptureが対象間の入力変更に対して保持されることを確認しました。

次に証明する入力は、同じ攻撃の対象1と対象2でそれぞれのsnapshot時点に**適格なShadow効果が実際に有効か**です。対象間のcallbackや属性の変化を含む実行は未検証です。両方のsnapshotで有効と確認できる経路に限り、両方で補正を扱う設計に進めます。動的な効果の有効性を装備名から補完することと、対象間で欠けた値を1または8に固定することには証拠がありません。

この結果の終端はsource captureの構築経路です。対象の選ばれ方、別攻撃や射撃での効果、実HP差、HUD表示、再使用やDPSは保留です。今回の調査では採用、Promotion、Optimizerへの数値供給を行っていません。

## 再現

[検証結果](evidence.json)は、既存の認証記録に一致するローカルイメージから生成しました。Capstoneでwriter、capture、反復、解除の指示点と参照を照合し、Unicornでcaptureの分岐断片だけを実行しています。snapshot有効の別々のdescriptor 2件と、参照の対照1件について、選んだ呼出し位置と渡す引数を確認しました。汎用specの実行、集約器コピーの本体、callback、近接攻撃全体はこの実行の範囲外です。

リポジトリ直下でCapstone 5.0.6とUnicorn 2.1.4を利用できる環境を使用します。入力は[認証記録](../shadow-manual-cancel-adoption/authenticated-build.json)に一致する既存イメージです。ファイルのSHA-256が異なる場合は検証を止めます。

```sh
python3 -B research/native/shadow-melee-capture-review/check.py "$MCD_SHADOW_IMAGE" > /tmp/shadow-melee-evidence.json
cmp /tmp/shadow-melee-evidence.json research/native/shadow-melee-capture-review/evidence.json
```
