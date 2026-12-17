# Enchant の列挙・集約・強化判定の独立 Native 照合

対象は Windows x64 1.17.0.0、build `12688467_cert_bugfixpatch1_2022-11-23`、基準 main `4171dd3de4b65386053f35eb11686c522147c02a`。この記録は [決定論的 Native Evidence](../../../docs/native-deterministic-evidence.md) の R3 審査に渡す原命令の実行証跡です。採否は独立した契約レビューと現行 evaluator の照合待ちです。

## 入力の固定と由来

公開済みの Astra 資料 `research/native/resource-composition-20261216/` の JSON 10点を、同資料の `verify.py` でローカル原本からバイト一致で再現しました。この結果は開発用の回帰です。

Sol High が新たに作成した [holdout](holdout.json) の合成入力と合否条件を、原命令の初回実行前にコミット `5ba8771fa908774777b8bbbe5f1668ecb49d2288` で固定しました。SHA-256 は `5048fe2dead2be0ed91a889e33334217e6161c83d52cc6a90da64bf2b6e7c380` です。Astra の JSON、期待値、再生コードは、この oracle の入力にも依存にも含めていません。Native 実行担当は Sol High です。

[独立 oracle](oracle.py) は [既存の配布 build の認証記録](../melee-soul-knife-adoption/authenticated-build.json) に固定した配布 EXE、復元 image と復元 receipt を照合します。Unicorn 2.1.4 で原命令を実行し、分岐、整数、オブジェクトの並び、書き込み、コールバック先の引数を比較しました。ファイル、受信者、Tier、属性値などを実ゲームから観測したという主張は含みません。

## 実行結果

| 入口と終端 | 一致 | 確認した内容 |
| --- | ---: | --- |
| `b45dc0` の入力から列挙配列の返却 | 4/4 | 通常 → 固有 → 金色。通常は source 2、固有は 1、金色は元の値。金色フラグが偽なら供給レコードは無視。各行の ID、Level、source、投資値と順序が一致。 |
| 通常 context の `9b4100` から既存 Level 再書き込み・新規 Level/source 書き込み・拒否 | 9/9 | 既存効果の ID と装備個体が一致し、登録タグが Stacking のときだけ合算。Prospector の 1＋3＋2 は同じ個体に Level 6 の1オブジェクト。別個体は別オブジェクト。同一 ID の特殊フラグによる拒否と Tier 0 のスキップも確認。 |
| `aece90` の真偽と `af0910` の画面データ書き込み | 9/9 | 3位置ずつの排他、Tier III 上限、ポイントの境界、対象位置のみの更新。Powerful・金色フラグがともに有効な II→III は5点必要で、残り4点で拒否、5点で受理。すべての行の更新後バイトを比較。 |
| Oracle 呼出側の入力境界 | 13/13 | 欠損5件は unknown、契約外7件は unsupported、明示的な非金色で金色レコード欠損1件は supported。 |

登録タグの抽出と書き込み分岐を 14 ID で確認しました。Prospector、Looting、Sharpness、Cool Down、Leeching は Stacking。Soul Siphon、近接・遠距離 Anima Conduit、Supercharge、Lucky Explorer、Power、Critical Hit、Infinity、Guarding Strike はこの経路で Stacking を選びません。新規側への分岐だけでは、同名の候補を同じ個体に合法的に入れられるか、同時に発動できるかは確定しません。

詳細は [実行結果](oracle-result.json) に記録しました。画面の判定では owner と候補9位置を境界入力とし、ポイントの無効化グローバルを 0 に設定しています。列挙には解決済みカタログ、配列確保・解放・コピーを供給します。効果処理の解除・再適用コールバックは呼出先・順序・Level を記録して無作用で戻ります。新規処理はクラス・オブジェクト確保を境界入力とし、その後の Level、個体、source の書き込みまでを実行します。回収・再付与の成功、既存効果の失効、候補生成、実際の通貨決済、永続保存は追加照合が必要です。

## Inventory の接続条件

[現行の所持装備構成探索](../../../docs/loadout-purpose.md) は装備枠、ID、個体の一意性、既知の同名重複制約を適用します。Inventory v6 の各候補群には候補 ID と、選択済みなら ID と Tier が入ります。負の例も含めて個体 Tier・枠・金色の既知性を保ち、未選択位置は利用者が確認した候補だけを対象にします。仮想の強化には同じ個体の候補位置、現在の選択、必要ポイント区分、有効な金色フラグ、利用可能ポイントの裏付けを要します。確実に確認できた範囲で、選択済みのまま使う構成と仮想強化した構成を比較できます。

エメラルド用途では枠単位のカード比較が終わる前の候補集合を使う必要があります。Astra の公開対照を Python 標準ライブラリの独自計算で照合しました。適格判定100回、数量プロファイル (1,1)、毎回の履歴を固定、後段通過・生成成功、15bit の整数抽選を独立一様と仮定した場合、Prospector III 防具を同伴すると Diamond Pickaxe と Sword の期待生成単位数は履歴なしで 55.76981040 対 62.36344188、最大履歴で 47.39102080 対 44.06373500 でした。この対照は公開ケースの算術照合です。実際の回収量、残高、乱数分布や連続プレイの履歴推移の採用証拠には含めません。

新しい要求値を製品に使うには、[R3 と P3B](../../../docs/runtime-promotion-pipeline.md) に従い、独立した契約レビュー、別担当の Product 回帰、consumer ごとの atomic bundle を確定します。

## 再現

リポジトリ直下から Python 3.11 以降と管理された原本を指定します。

```sh
r=research/native/enchant-composition-validation
python3 -B "$r/oracle.py" --local-root /path/to/local-game-data > /tmp/mcd-enchant-oracle.json
cmp "$r/oracle-result.json" /tmp/mcd-enchant-oracle.json
```
