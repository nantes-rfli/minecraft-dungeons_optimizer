# 回復合成の独立Native照合

Windows x64 1.17.0.0、build `12688467_cert_bugfixpatch1_2022-11-23`。Leeching、近接Anima Conduit、遠距離Anima Conduitの回復要求と、受理済みの単一加算によるHealth書込みを確認した。指定順の計算は、同じ所有者への個別の通知と書込みを直列に適用する。

## 事前固定入力

[入力](holdout.json)は `2026-12-26T04:26:19.923868Z` に固定し、`b110f0c9842d7f0671d7413fcf9c1f1526cc64de` でこのファイルだけをコミットした。SHA-256は `8e6b8fa213af72ee35dbf069680ebdf5569fba8d6872418623f2f8e4dc240982`。入力と分類は原命令を実行する前に選び、数値の期待値は保存していない。開発元の公表入力を再構成した13件の数値は、未使用入力とは分けて確認した。独立Native担当はProductの実装とブラウザー回帰を参照していない。

| 終端 | 未使用の数値・分岐 | 公表入力再構成 | Unknown | Unsupported |
| --- | ---: | ---: | ---: | ---: |
| 回復要求 | 34 | 9 | 6 | 18 |
| 回復適用 | 20 | 2 | 3 | 12 |
| 順序付きイベント列 | 17 | 2 | 6 | 12 |
| 合計 | 71 | 13 | 15 | 42 |

2回の完全再生で、141件の分類が固定入力と一致し、84件の既知出力と中間値、原本証跡がバイト単位で一致した。57件のguardのうち、Leechingの正規範囲を外れる名目量1件と、受回復倍率の積が非正規値または0へunderflowする2件は原命令を実行して判定した。他のguardは入力契約の検査。倍率0や、有限な加算が元のHealth値へ正当に丸まる場合は既知のまま扱う。

## Native経路

- **Leeching**では仮想テーブルからID12のcallback `a67440` を確認した。所有者と被撃破候補のHealthComponentが解決した箇所 `a67534` から、実行した `9a1db0 → 99c180` の正規のRole 3 cache読み取りで対象現在Healthが0以下の分岐を通る。Role 3かつ所有者が満タン未満の場合の通知 `ef2830` を観測し、その通知は入力を書き換えない条件に固定した。満タンでは通知が省略されるが、対象が適格なら要求は続く。Tier setter `a74c20` と `a7a4f0` の係数、被撃破候補の指定MaxHealthとの積、`a675e9 → 3ca070` の同一キー書込み、所有者ASCへの `a6777e` の呼出し直前までを照合した。
- **Anima Conduit**では `Soul.Absorb` の名前参照、`a2c5c2` の実際のcallback登録ポインタと近接ID16・遠距離ID61のconstructorを確認した。近接の既定値0.02fと遠距離Cooked上書き0.04f、共通per-level 0.02fを照合。解決済み所有者の `a2babe` からRole 3と満タン判定を実行した。満タン未満の場合、`a2bb3f → 9890d0` で生存と権限を確認し、同じ現在Healthを2回読み、`9891fe..989215` で連続するbinary32の加算、min、減算を実行する。`9893fe → 3ca070` の同一キー書込みと、所有者ASCへの `98950b` の呼出し直前までを照合した。
- **受理済み回復**では `7d0460` と `7c1800` が返したReceiveHealingMultiplierとHealthのdescriptor、`79eb9c` のtarget snapshot `0x101`、両効果の加算op `0` の元の書込みを確認した。`7b0090` が `3d4120` で実際に取得した倍率、同じキーの値と積を読み取り、32bit上位語だけ異なる囮が先にある場合も所定の記録を選んだ。`3d2510 → 3d30e0` の適格1件・1stackでは現在Healthへの加算を実行した。`3c9c1f..3c9c4f → 7cebc0 → 7ac8b0 → 1230d67` で、上限処理後の同じHealthオブジェクトの `+0x34` の実際の書込みを確認した。下限制御 `+0x4c`、`+0x6c` と `[44b0938]` は明示的に0とした。
- **順序**は各要求・受理済み書込みの原命令を入力順に反復し、直前の書込みビットを次の現在Healthへ渡す。任意の観測イベントには外部から同じ所有者の現在Healthを指定する。実際の被弾や他の回復処理を推定する経路は含まれない。明示したイベントIDは重複を拒否する。

Nativeは、指定された所有者・対象・ASCとMaxHealthを供給する小さなsynthetic fixtureおよび初期化済みspecを使う。オブジェクト割当て、context作成・転送、効果クラスの初期化、通知副作用、ゲームのevent配送はfixtureの境界に置く。各判定、係数、最終のcast、回復前上限と倍率、加算とHealthフィールド書込みは原命令を使う。実際のGAS受理、敵発見、帰属、同じSoul通知からの複数発火、実戦のHealth、回復率、死亡復活は適用範囲外。

## 出所と原本照合

公式release indexと配布manifestの対応、Shipping EXE、復元imageと照合済み復元receipt、PAK 0・4・5全体を確認した。対象Cookedメンバー9件の範囲、保存headerとSHA-1、SHA-256、および4 CDOの保存binary equalityを記録した。[出所証跡](source-proof.json)は抽出digestと参照情報を保持する。Unicorn 2.1.4、MXCSR `0x1f80`。既存の認証済みSoulのUnicornラッパーをSHA-256で固定し、回復のコード範囲とfixtureを独自に構築した。

Heartstealerは英語Locresと `BP_Claymore_Unique1Instance` CDOの `Claymore_Unique1` を結び、同じNative catalog登録区間の `150b20..150b55` を実行した。ID12、Tier I、別フィールドのrarity 2を、固定効果配列へ渡す20byteのレコードで確認した。装備判断に使う固定Tier Iの出所を補強する公表domainの同定であり、未使用holdoutには数えない。

公表結果の940/1000、受回復倍率0.5ではLeeching III → 近接Anima IIIが `940 → 958 → 979`、逆順が `940 → 970 → 988`。未使用の近接組では `749.5293579101562` と `754.393798828125`、遠距離組では `1121.553466796875` と `1130.0673828125` になった。どちらも指定された個別通知の条件下のHealth書込みである。

## 再現手順

```sh
r=research/native/recovery-composition-adoption
python3 -B "$r/oracle.py" --repo "$PWD" --local-root /path/to/local-game-data --holdout "$r/holdout.json" --output /tmp/mcd-recovery-replay
cmp /tmp/mcd-recovery-replay/source-proof.json "$r/source-proof.json"
cmp /tmp/mcd-recovery-replay/oracle-result.json "$r/oracle-result.json"
```

最初の完全再生 `2026-12-26T13:22:15.789283Z` → `2026-12-26T13:22:43.475718Z`。commitしたoracleと同じバイトの二回目 `2026-12-26T13:23:09.425013Z` → `2026-12-26T13:23:29.032117Z`。`cmp` は両ファイルでexit 0。再実行の時刻を含むため [attestation](r3-replay-attestation.json) には二回目の時刻を記録した。

| 成果物 | SHA-256 |
| --- | --- |
| `oracle.py` | `8b2911b0c5a13a285122e734ccbea9f657274f921636c13ddb3c2402b392aa34` |
| `source-proof.json` | `875a8c41f587930284315419fb9646f5b5b12f67509e52f83639e7152208b7b9` |
| `oracle-result.json` | `b4680c2d8e12de937009a36d4cf2a4cf1b066c1745ee4c1d6f527335955edcd5` |
