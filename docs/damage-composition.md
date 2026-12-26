# 装備構成の条件付き単発ダメージ

所持装備の用途別推薦から「武器の表示ダメージ・攻撃Enchant」を選びます。遠距離はBow、Shortbow、Longbow、Power Bow、Heavy Crossbowの通常1発（非チャージ・完全チャージまたは単発Crossbow）を条件別に比較します。近接はSoul Knife、Eternal Knife、Truthseekerの一次Lungeを同じ指定係数Mで比較します。対象武器と防具の現行選択済み効果、固有、金色の情報と合法性を個体ごとに確認します。

## 中立カードの逆像

同一個体・Powerの通常1矢、追加爆発や上書きがなく、Power等の追加効果を適用する前の中立カード整数を入力します。カード基準とMのbinary32積をNative説明整数に変換し、一致するMの全binary32語（1～2²⁴）の包含区間を単調逆引きします。Heavy Crossbowは1整数、他は非チャージ・完全チャージの2整数を同時に一致させます。候補が複数あれば端の両値を保持します。カード不一致、未確認カード、別の固定効果や選択効果込みのカードは保留します。Shortbowの完全チャージカード基準61.875と命中基準61.874996185302734は区別します。

## 単発効果の合成

Fはbinary32丸め。Powerの1～3、Sharpnessの集約Level1～12には `F(powf(1.1f, Level))` を使います。Sharpnessは同一武器内で有効Levelを集約し、Powerは別オブジェクトとして扱い、複数の適用が未確認なら保留します。Hunter’s Armor、Archer’s Armor、Phantom Armor、Frost Biteの標準遠距離+30%はNative ID11の独立した有資格レコードです。武器ダメージaura、近接+30%を持つ防具の該当攻撃経路、未採用の直接攻撃Enchantや不明な固有効果は保留します。有効な記録順に `F(F(acc + magnitude) − 1)` を適用します。Unchantingは対象の適格なEnchant判定が成立した時だけ、増分を足す前の基準単発値にTier I～IIIの1.5/1.75/2を掛けます。Truthseekerは同じ対象の現在/最大Healthから固定Committed Iの係数を計算し、同一イベントのcallback順が不明なら両順を比較します。

中立Mの条件付き有効係数は `F(F(1+M)−1)`。全ての指定外captureは1と明示し、指定増分0～1000を基準命中の別項目として足して、Native signed Custom magnitudeを計算します。実際の直接Cueが同じ命中値を受け取るという確認済み条件を選んだ場合だけ、条件付きHUD整数を表示します。Raw値、カード表示、HP減少、DPS、次回受理は別の終端です。

## 推薦とGuardian Bow

指定した命中条件ごとに確認済み武器・防具の組合せを最大50,000通り評価し、最大24例を表示します。値の区間が重なる構成を保持し、下端が他の上端を厳密に超える場合に優越を示します。対象外、確認不足、未探索の件数と保持理由を表示します。Guardian Bowの固定SuperchargeはTier I、別項目のRarity byteは2です。明示charged/role3条件での規格化された係数を表示し、実個体の基準命中や完全な発射周期は保留します。

[独立Native照合](../research/native/damage-composition-adoption/verification.md) の5終端と既採用Enchant列挙・集約がすべて利用可能な範囲で評価します。保存データは変更しません。実際のDPS・HP差・処分判断には別の証拠が必要です。
