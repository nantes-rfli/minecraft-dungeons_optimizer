# Sharpness強化の単発比較

[所持品の単発ダメージ比較](damage-composition.md)で近接評価を実行し、同じ条件で強化を試す武器と比較相手の防具を選びます。武器の通常3枠・各3候補・選択済みTierと金色枠の状態を確認し、手元で使えるEnchantポイントを0〜1,000の整数で入力します。現状を追加0点として、予算内で通常枠のSharpnessを新規選択または引き上げる案を並べます。別候補を選択済みの枠は固定します。追加費用は次のTierの費用と金色装備の加算を積み上げます。過去の支払額や残高は復元しません。

## 根拠と計算範囲

Windows x64 1.17.0.0の認証済みビルド `12688467_cert_bugfixpatch1_2022-11-23` が対象です。Soul Knife・Eternal Knife・Truthseekerの一次Lungeと、既存の単発比較で確認済みの防具を一組ずつ評価します。

- [Enchantの列挙・集約・通常Tier費用](enchant-composition.md)の採用済み3件と、[単発の係数・Custom magnitude・直接Cue](damage-composition.md)の採用済み2件を[用途専用の許可](../research/runtime/sharpness-plan-support.json)で接続します。
- 現状の個体ID・効果確認・対象条件が先に成立する必要があります。追加案ごとに通常枠を差し替えて集約し直し、同じ単発計算に渡します。特定の案だけで丸めや直接Cueの制限に触れた場合は、その案を保留します。
- 同じ防具、role 3、効果1stack、基準140、入力したMとDamageIncrease、対象の状態と順序条件で前後を比較します。TruthseekerのCommittedには対象の現在・最大Healthが必要です。順序不明時は前後をそれぞれ範囲で示し、端点の同時成立を仮定しません。
- 1武器に対する追加案は最大63通りです。比較・保留・未探索の件数は選んだ組み合わせについて表示します。既存の構成推薦や総合得点へ結びつけません。
- 実際のEnchant支払い、装備の更新、対象の実Health差、DPS、処分判断はこの比較の出力範囲に含みません。

[Atomic bundle](../research/runtime/sharpness-plan-bundle.json)に独立レビュー、独立Product検証と成果物のpinを記録します。前提の許可を撤回するときは、この利用先の許可と対応する成果物を同時に撤回します。
