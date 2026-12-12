# Boots of Swiftness の時間要件

用途別評価では、同じ Boots と所有者の既定経路を条件に、Custom duration の返り値と通常 cooldown getter の返り値を秒単位で確認できる。対象は認証済み Windows x64 1.17.0.0、build `12688467_cert_bugfixpatch1_2022-11-23` の既定経路。Custom duration は自己への Positive 効果の spec と所有者属性を使い、cooldown は保存値を使わない通常 getter が同じ所有者の有効属性を読む場合を扱う。内部 ItemPower の binary32 ビット列と有効な Positive Status Duration は Custom duration に、有効 cooldown multiplier と秒単位の override は通常 getter に使用する。装備表示の Power や Enchant の Tier から内部値は求めない。

それぞれの受理済み binary32 の返り値を、指定した下限以上、上限以下の条件で評価する。等しい値は条件を満たす。閾値はユーザーが入力した0以上の有限な秒数。表示上の丸めで閾値の判定を変えない。空欄と明示0を区別し、getter の0秒は確認できた入力から到達する場合に表示する。片方の Native 終端が未評価でも、もう片方の入力と採用範囲が揃えば独立して判定する。両条件を評価できた場合は、個別結果に加えて両方の充足を表示する。

有効値の入力は所有者・装備・既定経路に束縛する。別の装備効果から値を合成する場合や、効果の受理、実際の終了と再使用、稼働率、移動距離を判定する場合には、それぞれの根拠が必要。用途評価の grant は2つの Native 終端ごとに審査し、既存の参照計算とは独立して撤回できる。条件は画面内の一時入力として扱う。
