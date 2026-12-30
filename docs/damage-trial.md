# 入手候補の近接単発比較

所持装備の[単発ダメージ比較](damage-composition.md)で近接の構成例を計算し、「入手候補の近接単発を試す」を開きます。現在の構成例の防具、実効係数M、対象条件をそのまま使います。比較する現在の構成を選ぶには、防具を固定して単発比較を実行できます。武器を固定している間は、固定を解除すると入手候補を試せます。

候補ではSoul Knife、Eternal Knife、Truthseekerの一次Lungeを扱い、金色枠なし・通常枠の選択なし、または通常枠1つのSharpness Tier I〜IIIを明示します。Eternal Knifeの固有Soul Siphon Iはこの単発値に寄与せず、Truthseekerの固有Committed Iは同じ対象の現在・最大Healthから計算します。指定できない追加効果、装備の所有、実Power、ポイント費用、実Health差やDPSは推定しません。

- [Damageの単発計算](damage-composition.md)と[Enchantの列挙・集約](enchant-composition.md)の採用済み境界を、[用途専用許可](../research/runtime/damage-trial-support.json)で再利用します。対象はWindows x64 1.17.0.0の認証済みビルドです。
- 現在の構成を先に確認し、同じ防具、role 3、M、DamageIncrease、対象と順序条件、直接Cueの有無で比較します。候補は装備可能な型・枠・Tierを検査してから、基準140と既存のbinary32単発計算に渡します。
- 現状の区間と仮入力の値は別々に表示します。必要な条件や仮入力が不足すると保留します。所持品・条件・候補を変更すると結果を取り消します。
- 現在の構成結果と所持品保存は保全されます。仮入力の結果は[強化比較](sharpness-single-hit-plan.md)、順位、保持判断を更新しません。

[採用記録](../research/runtime/damage-trial-bundle.json)に対象範囲、独立レビュー、独立Product検証と5成果物のpinを保存します。前提の許可を撤回するときは、この利用先の許可と対応する成果物を合わせて撤回します。
