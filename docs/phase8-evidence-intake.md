> 現在地: その後Phase 8Cで保留判定を保存し、Phase 7で本人用raw trace収集導線を実装しました。[独立検証レポート](./phase8c-limited-dr-validation.md) / [Personal Research Quest](./phase7-personal-research-quest.md)

# Phase 8A / 8B — Evidence Intake and Limited DR Reassessment

## Evidence の受け入れ先

実ゲーム観測は下記の intake で origin、版、観測条件、calibration / holdout を管理する。認証済み build における決定論的な写像は [Native Evidence 契約](./native-deterministic-evidence.md) に従い、明示入力からの終端出力を claim 単位で審査する。公式資料の Identity、設定値、参照には既存の Formal 契約を適用する。DR の実測基準は [Phase 8C](./phase8c-limited-dr-validation.md) に従う。

## Phase 8A / 8B の実施記録

調査日: 2026-09-10。Phase 8Aの受入・保存・検証基盤を実装し、Phase 8Bの最初の単位として35% Armor + Iron Hide + Guarding Strike（direct mob attack）を再評価した。runtime昇格・Gap closeは0。8Cは未実施。

## 8A

受入契約はSourceRevision、claim、game version、装備ID/Power、条件、単位、反復、raw observation、画像/動画/本文locator、external/self origin、calibration/holdout区分を保持する。claim domainはentity・property・game version・装備ID/Power・conditions・unitの完全一致で比較する。構造不正は拒否し、不足・競合・転載・訂正・同一originのcalibration/holdout混用を理由コード付きで判定する。revisionは追記のみで、旧revisionとchanged fieldsを残す。JSON保存後の再読込では全判定を再計算してdriftを検出する。

## 8B origin correction

- [2026年のDR説明](https://www.reddit.com/r/MinecraftDungeons/comments/1w4c05n/damage_reduction/)はCaramelのguideを使う旨を明記しており、独立originではない。旧record @1を残し、@2で[Caramel attribution post](https://www.reddit.com/r/MinecraftDungeons/comments/1ty0t0p/does_damage_reduction_stack/)と[Imgur album](https://imgur.com/a/caramel-errie-s-dr-guide-xPPTKHu)へのdependencyを記録した。guideのDiscord原典・tester・raw測定は回収できず、origin independenceはunknown。
- [Iron Hide Amulet](https://minecraft.wiki/w/Dungeons:Iron_Hide_Amulet)は8→4と36,000→18,000の単独testを掲載する。編集・test origin、version、Power、frame列が不明で独立holdoutには使わない。

active 3 recordsの独立Evidence countは0。選択した三効果組合せの独立raw traceは得られておらず、出口は引き続き**保留**。Ghost + Guarding競合とDynamo配置は対象外のまま解決していない。

## Queue reassessment

Phase 6.6のhandoff 1307件（Observe 303 / Measure 498 / Experiment 506）を元IDのまま照合し、現在のremaining 2088件を完全にpartitionした。

| Disposition | Count | Meaning |
|---|---:|---|
| external-resolved | 0 | 外部Evidenceだけで元のclose条件を満たす |
| limited-measurement | 5 | 外部資料で範囲は狭まったが限定実測が必要 |
| implementation-missing | 271 | Evidenceでは代替できない実装不足 |
| hold | 1812 | 今回の単位外、または元protocol/公開調査/目的判断を維持 |

外部解消0件を維持し、Gap close・promotion・runtime変更は行わない。8Cへはまだ進まず、次の独立測定条件だけを保持する。
