# Artifactと防具のCooldown構成比較

所持装備の用途別推薦で「Artifact利用」または「Artifactの名目時間」を選びます。目標Artifactを1種類選択し、その所持個体と防具各1個の組合せを、通常getterの条件付き秒数で比較します。現在選択済みの通常枠と確認済み固有・金色のCool Downを扱います。標準の−40%防具固有効果を1件とし、関連効果の有効状態と他寄与の有無を所持個体ごとに確認します。

## Nativeの基準時間と個別の説明整数

認証済みWindows x64 1.17.0.0の基準カタログ値はBoots of Swiftness 5秒、Harvester 4秒、Lightning Rod 2秒、Corrupted Seeds 10秒、Gong of Weakening 20秒、Totem of Shielding 20秒、Enchanter's Tome 15秒、Shadow Shifter 5秒です。基準カタログとNative説明の値を表示します。説明formatterは正の基準値を整数または小数の数値引数へ分岐し、0を行非表示へ送ります。小数分岐は `%.1f` に渡す元のbinary32をbinary64へ拡張した数値引数までを扱います。外部の画面表示文字列や実際の使用間隔は別の証拠が必要です。Harvester・Lightning Rod・Corrupted Seedsは従来の用途別評価で競合・欠測が残っていた装備です。

Cool Downの個別Tier I/II/IIIのNative説明短縮整数は18/29/38です。説明の整数と有効な集約Levelの倍率を独立表示します。同じ防具に通常・金色などの有効Cool Downが複数あれば、既採用の列挙・集約規則でLevelを足した1レコードとして処理します。未確認のTier、位置、装備合法性は保留です。

## 有効な複合短縮の条件

すべての演算にbinary32丸めFを使います。集約Level t（1〜12）の係数は `q = F(powf(0.85f, F(F(t × 0.85f) + 0.4f)))`、Divisionの寄与は `F(1/q)`。標準固有効果の寄与 `F(1/0.6f)` と同じ所有者の単一Divisionチャネルにそれぞれ1件ずつ有効という条件で、指定された順序の分母を `D = F(F(D + magnitude) − 1)`（初期1）で更新します。倍率は `F(1/D)`、基準時間と掛けてFを適用した通常getter候補を得ます。正のoverrideがその値より短い場合はoverride。override 0は状態が明示された場合だけ使います。

有効な記録順が不明なら、標準効果先頭とCool Down先頭の両方を評価し包含区間を返します。例えばBoots基準5秒の場合、同じ装備のIII+III（Level 6）は2.04538059秒、標準固有＋IIIは2.19123220秒、標準固有＋III×3は両順で1.14509213〜1.14509225秒。実際の属性付与順序は外部条件です。

通常getterの範囲はBoots、Harvester、Corrupted Seeds、Gong、Totem、およびターゲティング終了側のLightning Rod・Enchanter's Tome。後者は終了側の指定状態（r8b=0、+489=1）、通常・非迂回経路、同一ownerとprovider解決が確認された場合の値です。Shadow ShifterはNative基準と説明までを比較対象にし、公表時間10秒とNative基準5秒の差の由来は保留します。初回保存候補の既存用途は保持します。タイマー開始・タグ寿命・実際の次回受理、効果重複、Soul消費を含む実戦値へ変換しません。

## 所持装備の推薦

同じ目標Artifactで、合法な確認済みの防具と対象個体を最大50,000通りまで評価し、最大24例を表示します。ユーザー指定の最大秒数に対して区間の上端が以下なら確実に満たし、区間の下端が超えれば満たさず、それ以外は順序により変動します。ある構成の下端より短い上端を持つ別構成が確認できた場合に限って前者を推薦集合から外します。比較範囲の未確認個体、条件不足、未探索の件数を示し、推薦候補に参加する個体に保持理由を表示します。単体比較による枝刈りを行いません。

[独立原命令照合](../research/native/cooldown-composition-adoption/verification.md) の4終端と既採用Enchant列挙・集約がすべて利用可能なときに比較を有効にします。撤回時はgrant、用途coverage、bundleをまとめて取り外します。所持データの保存契約や実戦性能・処分判断は別の評価境界です。
