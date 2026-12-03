# Changes

Git commit historyを変更追跡の正本とします。ここには意味のあるPhase単位の変更だけを簡潔に記録します。製品バージョンや正式版判定はありません。

## 2026-12 — 開始時の通常矢数で遠距離を比較

- 拾得後、射撃を始める時点の通常矢数を条件に一度入力し、対応武器・発射モード・遠距離時間を同じ本数で比較できる。
- 開始矢数を保存条件ごとに指定し、用途別評価と新しい装備の比較に使える。条件の矢数が空欄の場合は武器の記録を使用する。

## 2026-11 — 評価対象のArtifactに沿った探索上限

- 高確度のみの設定では、装備の組み合わせを作る前にEvidence方針で除外されるArtifactを候補数に含めない。所持品を保持したまま、上限内の合法な組み合わせを評価できる。
- 空き枠を比較する場合は、対応範囲外のPowerで除外されるArtifactも候補数から外す。対象外の個体と理由は結果に残る。
- 用途別評価では各条件のEvidence方針で候補数を判定するため、一部の条件が上限超過でも実行可能な条件を評価できる。

## 2026-11 — 次点の装備構成を保存条件で比較

- 用途別評価では、現在の1位に加え、装備個体や枠ごとのエンチャントが異なる次点も固定し、各保存条件の最良構成との差を確認できる。遠距離の時間・発射モードだけが異なる候補は一つにまとめる。
- 比較候補を切り替えると、各保存条件で再評価した結果を表示する。各条件の合法候補に該当する装備構成がない場合は未評価と表示する。

## 2026-11 — 同じ弓の未チャージとフルチャージを比較

- 両モードが対応済みの弓は、同じ個体・現在のPowerで観測した2件を保存し、同じ手持ち矢数で別々の構成候補として探索できる。推薦・次点に発射モード、遠距離時間、消費矢数を表示する。
- 発射モードごとにダメージ、完全発射周期、出典、必要な消費矢数を確認する。二つの観測を保存した弓は、Power変更時に両方の観測を解除する。

## 2026-11 — 単体DPSと実効HPの下限つき推薦

- 単体DPSと実効HPの下限を指定すると、評価が成立した全候補から、指定項目をすべて満たす総合スコア最上位の構成を通常の1位と並べて確認できる。
- 該当する構成がなければその旨を表示する。下限は現在の画面セッションに適用し、保存条件やドロップ比較の順位には使わない。

## 2026-11 — 同じ装備構成を別条件で比較

- 用途別評価で、現在の推奨構成の装備個体・枠・Tierを固定したまま、各保存条件の最良構成との差を確認できる。遠距離の予約時間は各条件の候補から選ぶ。
- 同じ構成を使える候補がなく、その条件の別の構成だけが計算できる場合は、固定した構成を未評価と表示する。

## 2026-11 — 所持品を保持した探索対象の絞り込み

- 最適化画面で使う装備個体を選べる。候補数の推定・最適化・用途別評価・ドロップ比較に同じ範囲を適用し、探索上限を超える所持品でも選んだ範囲で評価できる。
- 選択は現在の画面セッションに適用する。所持品や保存済み条件を編集せず、ドロップを保存するときは対象外の既存装備も保持する。登録のあるカテゴリに候補を1件以上残す。

## 2026-11 — 遠距離に割く時間の比較

- 同じ個体の発射周期・ダメージ・有限矢数に対して、明示した複数の時間割合で構成を探索する。各候補に遠距離時間と消費矢数を表示し、同じ発射数を短い予約時間で達成できる構成を比較できる。
- 時間割合は保存条件が保持する。遠距離なしの構成は一度だけ計算し、遠距離を使う各候補には通常の観測・併用条件と探索上限を適用する。

## 2026-11 — 複数装備をまとめて外した場合の比較

- 用途別評価で1件以上を選び、選んだ装備をすべて外した後の最良構成を現在・保存済みの条件ごとに探索する。同点の代替品を両方外すと何を失うか確認できる。
- 選択個体のいずれかが未評価の条件は理由を表示する。全件を外した後に評価可能な構成が見つからない場合は、その条件のエラーを表示する。比較中も所持品は保持する。

## 2026-11 — 遠距離を使わない構成の比較

- 「遠距離を使わない構成も比較する」を有効にすると、近接に全攻撃時間を割り当てる構成と、指定時間で遠距離を併用できる構成を同じ目的で探索する。遠距離武器を所持したまま、完全コンボなど近接のみで計算できる装備を比較できる。
- 用途別評価、ドロップ比較、装備を外した場合の比較にも保存条件ごとの設定を適用。併用候補には既存の観測、時間割合、組み合わせの条件が必要。遠距離を使わない構成の得点は、登録した遠距離武器自身の評価には数えない。

## 2026-11 — 孤立条件付きChains装備2種

- FlailとJailor’s ScytheをLimitedに追加。近接37/82、全装備64/271。対象自身の完全コンボ観測値と固定Chains Iを、Inventory・推薦・用途別比較へ接続。
- 開始時Chainsなし・全評価期間で他の適格候補なしを明示確認。未確認・不成立・評価時間変更は拒否し、一般戦闘でChainsを無視しない。Jailorの+1 Soul Gatheringと既存Anima Conduit経路を保持。
- Astraの原資料14ファイル・3,518局所比較を独立検証。Artifact時間・矢束・被弾無効化の未閉包と追加解析課題は[統合記録](../research/native/coverage-integration-20261121/README.md)に保持。

## 2026-11 — 固定 Sharpness I を含む Diamond Sword

- 近接武器27/82。Diamond Sword は切れ味 I 込みのコンボ観測値を受け取り、固定倍率を一度だけ反映する。
- 観測値とPowerの一致、重複枠の除外、固定効果の寄与と用途別スコアを検証。

## 2026-11 — 固定Tier Iの観測コンボ対応を5種追加

- 近接武器26/82（Full 4、Limited 22）。Cackling Broom、Dark Katana、Grave Bane の Smiting I と、Hawkbrand、Sinister Sword の Critical Hit I を個体の観測コンボに接続。
- 固定効果を1回適用し、推薦と数値寄与に表示。観測はクリティカルが発生しなかった通常コンボを用い、アンデッド・エンチャント付きの敵を除く。

## 2026-11 — 観測コンボ対応の近接10種

- 近接武器21/82（Full 4、Limited 17）。個体のコンボ全段ダメージ合計と対象固有のヒット列を使い、単体・基本速度の推薦と用途別比較に接続。
- 対象の公開ヒット列とRaw由来のFormal値を照合。Power換算と未対応の速度・ヒット順依存効果を使わない。旧Catalogの装備情報は保持し、観測値の入力まで保留。

## 2026-11 — Artifactを外した構成の比較

- 明示的に有効にした条件では、Artifact 0〜3個の全構成を探索。Mushroomの所持を維持したまま、基本速度限定の近接7種を合法な構成で比較できる。
- 条件別の候補数上限25,000件、既存のPower・同時装備・Evidence・固定効果・interaction制約を維持。未知の効果を中立化しない。
- 既定の探索結果・順序・保存条件の意味を保持し、用途別評価とドロップ比較にも各条件の選択を適用。新装備・ゲーム式・Evidence昇格は追加しない。

## 2026-11 — 固定built-in procの近接2種

- WhirlwindのShockwave I / StormlanderのThundering Iを固定所有として一度だけ注入し、既存proc式へ接続。近接11/82（Full4 / Limited7）、新式・新Native数値・R3昇格はなし。
- 対象自身の明示builtIn配列と既存Tier I記録でownershipを照合。Rawはexact LocresのUnique1対応を使い、アイコンordinalから推測しない。
- 単体・基本cadenceと各proc Power範囲を維持。固定効果の欠落・異Tier・重複・新2種のVoid併用を拒否し、寄与表示・旧Catalog/Research保存を整合。

## 2026-11 — Rapid Crossbowの条件付き通常単矢計算

- 既存Rawの限定source reviewと対象自身の観測damage・完全周期・消費矢数を結び、Rapid CrossbowをLimitedへ追加。遠距離は7/71種・11 weapon/mode。
- 消費1の明示観測が欠ける場合、または明示non1は計算しない。Native ResourceCostやconfigured周期から補完せず、既知ammo0と欠損を区別する。
- 旧6種の結果と保存形式、Rapidの旧Catalog metadata/Researchを保持し、未知効果を無視しない。

## 2026-11 — Great Hammerの単体対象Limited計算

- 既存ローカライズ資源のexact IdentityとRawの両IDを結び、Great Hammer自身の正確な公開値を既存plain melee計算へ接続。近接装備は9/82（Full4 / Limited5）。
- 単体対象・基礎cadence限定で、Power式や範囲・速度効果を追加しない。旧CatalogのTier・Gilded・Researchと保存値を保持する。
- private binaryや全文を保存せず、必要な派生fact・hash・範囲だけをsourceに残す。

## 2026-11 — 3弓の未チャージLimited計算

- Shortbow / Longbow / Power Bowの未チャージを既存の通常単矢モデルへ接続し、対応weapon/modeを7から10へ拡張。新装備・効果式・Native数値の昇格はなし。
- grantを装備IDとmodeの組で照合し、対象mode自身のdamage・完全周期・観測メモを必須にする。チャージ倍率から推定しない。
- mode変更時の入力draftを再確認し、元の保存観測と既知ammo0を維持。

## 2026-11 — 通常近接4種の単体対象Limited計算

- Cutlass / Pickaxe / Soul Knife / Whipを、対象自身の公開float値・hit timing・Identityに固定して追加。近接対応を4/82から8/82へ拡張する。
- 単体対象・基礎cadenceだけを扱い、速度効果・Pain Cycle/Dynamo・未対応固有効果を拒否。Soul Knifeは自身の+1 Soulsを使い、Ranged併用を拒否する。
- 旧Catalog4種の個体・roll・Research記録を保持して移行し、未整合効果を0扱いしない。新しいPower式・独立DPS sample・R3/P3B Promotionは追加しない。

## 2026-11 — Dark Armor系のLimited計算対応

- Dark Armor / Titan's Shroudを対象自身のsource・値・版に固定して追加し、Armor対応を11/73から13/73へ拡張。
- 既存の単独35% DR、flat Soul Gathering +50%、Titan自身のdirect-melee aura +20%だけを再利用。Life Stealを誤継承せず、DR合成・Soul Siphon・Ranged制約を維持。
- 観測追加HP必須、Derivedの根拠分類、R3/P3B gateを維持。新しいゲーム計算式の昇格なし。

## 2026-11 — Inventoryの評価可能性と入力導線

- 現在条件で評価できる装備件数と、入力不足・未対応・条件や組み合わせ制約・計算処理失敗を個体別に確認可能にする。
- 必要入力を明示して該当個体を開き、入力補完後に再確認する。既存の遠距離Limited 6種、Armorの追加HP、近接の表示ダメージ・Enchant入力等を対象とする。
- 新しいゲーム計算式やEvidence昇格は行わない。Unknown / Unsupportedを0点に置き換えない。

## 2026-10 — Inventoryのお気に入り整理

- 所持品グリッドで各装備をお気に入りにし、一覧・コンパクト・グリッドをまたいでお気に入りだけを表示可能にする。
- お気に入りはユーザーの整理情報としてJSON schema v6へ保存し、評価スコア・Optimizer候補範囲・unsupported状態には影響させない。

## 2026-10 — 条件ごとの評価配分を表示

- 用途別評価と新しい装備の比較で、各条件のDamage / Healing / Defense / Controlの正規化された重み配分を結果の近くに表示する。
- 0%の軸も明示し、スコアの基準を確認しやすくする。計算式と評価値は変更しない。

## 2026-10 — 最適化の評価重みを編集

- Damage / Healing / Defense / Controlの相対重みを最適化画面で調整し、評価軸ごとの配分を確認できるようにする。
- 選択中の目的プリセットへ重みだけを戻せる。Optimizerの式、指標、Evidenceとゲーム効果の扱いは変更しない。

## 2026-10 — 複数条件で最良スコアを取れる装備

- 用途別評価で、複数の完了条件それぞれにおいて最良スコアの構成を作れる装備個体をまとめて表示する。
- 条件ごとのスコアは比較・合算せず、未評価装備は集計へ加えない。

## 2026-10 — 同一評価条件の重複集計を防止

- 保存名とIDが異なっても評価入力が同一の条件は、複数条件サマリーで1件として数える。
- 条件ごとの個別評価結果は引き続き表示し、異なる入力の条件だけを横断集計する。

## 2026-10 — 新しい装備を現在条件で評価

- ドロップ候補を含む全体最良だけでなく、候補を必須にした最良構成とスコア差も現在の条件で確認可能にする。
- 対応済みの組み合わせだけを評価し、候補が除外された場合は数値を表示しない。

## 2026-10 — 用途別評価から装備を検索

- 装備個体の評価結果に名前・Power・Enchant・個体ID検索を追加し、カテゴリ / 並び順と組み合わせて対象を絞れるようにする。
- desktop表とmobile cardに同じ検索を適用し、該当なしを明示する。評価、Inventory、未知効果の扱いは変更しない。

## 2026-10 — 所持装備グリッドのキーボード操作

- 装備グリッドで矢印キー移動とHome / Endを使えるようにし、単一tab stopと選択状態を同期する。
- フィルター後も表示中の先頭装備から操作を再開できる。Inventory値・保存schema・Optimizer評価は変更しない。

## 2026-10 — 所持装備を外した場合の比較

- 用途別評価で数値評価できる所持個体について、現在と選択した保存条件ごとに、個体を含む最良構成と外した後の最良構成を比較できるようにする。
- 未対応・未評価の装備は差を数値化せず、比較操作でInventoryや保存内容を変更しない。結果は選択条件だけに限定し、売却判断は利用者が行う。

## 2026-10 — Research Questのrun入力を継続

- 保存後は固定planの最初の未達条件を選び、次のrunでも測定者・攻撃・環境などの共通情報を引き継ぐ。
- run固有の観測値・trace・確認状態は毎回リセットし、8Cの独立run判定とEvidence境界は変更しない。
- 生成レポートにも入力継続の案内を含め、Phase 7 drift auditをFull Validateで確認する。

## 2026-10 — 新しい装備の指標比較

- 候補を加える前後の最良ビルドについて、目的スコアとDamage / Healing / Defense / Controlの差を同じ条件内で確認できるようにする。
- 指標は個別に表示し、Unknown / unsupportedの候補は引き続き数値比較から除外する。

## 2026-10 — Inventory絞り込みの一括解除

- 検索語・種類・金色・Power範囲の条件を一操作で解除し、所持品一覧へ戻せるようにする。
- 表示形式と並び順は保ち、リスト・コンパクト・グリッドへ共通して適用する。

## 2026-10 — InventoryのPower範囲絞り込み

- 所持装備一覧でPowerの最小値・最大値を指定し、指定範囲内の装備だけを表示可能にする。
- 検索語・種類・金色フィルターと組み合わせ、リスト・コンパクト・グリッドに同じ範囲を適用する。
- Inventoryの保存schema、runtime値、Optimizer評価は変更なし。

## 2026-10 — 用途別評価のmobile表示

- 条件ごとの装備個体評価を、幅640px以下では横スクロール表から読みやすい装備cardへ切替。
- カテゴリ・並び順、未評価理由、構成詳細への導線を維持し、主要装備判断フローのnarrow viewport E2Eを追加。
- 保存した各条件の全体最良構成を展開表示し、用途間の推奨ビルドを同じ評価結果から比較可能にする。
- Inventory一覧で装備名・Powerに加え、Enchant候補・個体ID・メモから装備個体を検索可能にする。
- Optimizer・Evidence・runtime semanticsとInventory schemaは変更なし。

## 2026-09 — Phase 7 Personal Research Quest

- 所持装備に合う限定DR調査をResearch Questへ接続し、Observe / Measure / Experiment、途中保存、条件別進捗を追加。
- 自前測定のraw record / SHA-256と外部EvidenceのURL / SHA-256を同じ受入契約へ渡し、run identityとoriginを分離。
- Evidence Repositoryと固定済みvalidation gateへJSONで受け渡せるようにし、実データと同形式のintegration testを追加。
- 実ユーザーの観測値はGitへ保存せず、eligible independent holdout 0のためruntime昇格・新規Gap closeはなし。

## 2026-09-09 — 外部研究優先とPhase 6.9再設計初版

- Phase 6.8D/Eのnative解析を未完了のまま保留し、外部研究・条件照合・残余検証を優先する方針へ変更。
- 添付の索引と追加取得を31 source・13 claimへ整理し、公開HPS表55行×4条件、作者訂正、modifier衝突、DR合成例を保存。
- Evidence・attack/event・damage/DR・Scenario・Optimizerの段階的再設計をADRへ記録。
- research-onlyのDR/Committed比較、offline auditとCI、既存runtimeとの比較テストを追加。runtime昇格・Gap close・Sites更新はなし。

## 2026-09 — Phase 6 Coverage Priority Fix-up

- same-family ownershipをcategory proxyからSource Harvestで確認できるactual family relationへ修正。
- Global / Personal weight sensitivityを分離し、Personal ownership-heavyだけにownership signalを含めるよう変更。
- Rank Sensitivityをbounded proxyとして明示し、ranking stabilityをPriority confidenceとreasonへ反映。
- Runtime support、Optimizer formula、Inventory schema、Source Harvest、Evidence Gap Map、Evidence confidenceは変更なし。

## 2026-09 — Phase 6 Coverage Priority

- 2,105 Gapへruntime unlock・rank sensitivity・ownership・coverage・near-unlock・acquisition easeのGlobal / Personal priorityを追加。
- Gap / Entity / Task Family / Protocol ranking、386 Unlock Bundle、synthetic Owned Research Queueを生成。
- 6 objectiveのanalysis-only sensitivity、Protocol cost補正、weight sensitivity、全件・重複・NaN・orphan・determinism監査を追加。
- Runtime support、Optimizer formula、Inventory schema、Evidence、Research Quest UI、Public Availabilityは変更なし。

## 2026-09 — Phase 5 Evidence Gap Map & Measurement Protocol

- Source Harvestの2,105 GapをGap Causeを維持したままResolution Classと33 Task Familyへ分類。
- Observe / Measure / Experimentを14本の再利用可能なcanonical protocolへ束ね、既存Ranged protocol 3本の旧ID mappingを保持。
- Gapごとのacquisition cost、runtime relevance、unlock effectと、implementation / objective-design専用metadataをPhase 6向けread modelへ追加。
- 全件分類、重複・orphan・protocol要件・生成drift・Phase境界を監査。runtime support、Optimizer score/formula、Inventory JSON、Workerは変更なし。

## 2026-09 — Phase 4.1 External Source Extraction

- dungeons.toolsの全7カテゴリ386件を確認し、HTML全文ではなくproperty claim、source locator、direct / normalized、取得失敗理由をsnapshot化。
- sourceTypeのdefault game-file誤分類を廃止し、project-internal / unknown / secondary-databaseを追加。Factのtargetとapplicable versionを分離。
- Fact / Unknown / Gapへproperty-level source attemptを追加し、CoverageとGapのBefore / Afterを生成。
- Data BrowserでKnown valueごとのsource / versionとUnknownの確認結果を表示。runtime support、score、formula、Inventory JSONは変更なし。

## 2026-09 — Phase 4 Coverage Source Harvest

- 7カテゴリ386件を既存監査からread-only Source Harvestへ正規化し、Known / Unknown / Conflict / Version / stale / provenanceを機械可読化。
- game-file由来公開DB、公式patch / 最終更新境界、Minecraft Wiki、定量的な公開調査をsource registryへ統合し、旧版・版不明を明示状態として保持。
- property-level Harvest coverage、Phase 5向けgap candidates、schema / source参照 / 重複 / 競合 / drift監査とCIを追加。
- Data Browserで項目ごとのKnown、Unknown、Sources、Version、Conflictを表示。
- runtime support、Optimizer候補・score、Inventory JSON、Worker、Evidence confidence、本人限定公開方針は変更なし。

## 2026-09 — Phase 3.6 UX Fix-up

- Recommended BuildをMelee / Armor / Ranged / Artifactの装備セットとして再構成し、Enchantの通常枠・Gilded・Built-inを区別。
- 次点候補に装備構成と1位からのScore・Damage・Defense差を表示し、計算詳細を段階的に開く構造へ整理。
- Data summaryをtop-levelカテゴリへ統一し、Enchant 115は近接33・防具41・遠距離41の用途別catalog合計であることを明示。
- Model Evidence / Accuracy overviewと旧Methodologyへの導線を追加し、RoadmapをSource HarvestからRuntime PromotionまでのPhase 4〜9へ再編。
- Inventory JSON、Worker探索、数値モデル、runtime support、Evidence confidence、Public Availability保留を維持。

## 2026-09 — Phase 3.5 Personal UX Refinement

- 装備・最適化・データ・モデル・保存・変更履歴を別routeへ分離し、PC sidebar / mobile menuで同じ情報構造を提供。
- 装備はcompact一覧から編集、最適化はpresetを主導線として詳細条件を折りたたみ、Best Buildを先に表示。
- Game Data browserと段階的なModel explorerを追加し、Evidenceとlimitationsを参照文脈へ整理。
- localStorage、JSON v1/v2、Worker探索、中止、候補除外、既存の計算結果とruntime supportは維持。

## 2026-09 — Phase 3 Public Use Readiness

- Workerでの明示的な最適化開始・中止、古い結果の破棄、候補数と時間の安全上限。
- synthetic性能fixture、主要操作E2E、a11y自動監査とCIのブラウザ検証。
- Methodologyの遅延読込、フォームと状態通知・寄与度表の改善。
- version-free RoadmapとData / Evidence Update Workflow。Phase 2-5A/B/CはEvidence待ちのpartialを維持。

## 2026-09 — Ranged observed-value MVP

- Bow / CrossbowのLimited runtime、Ranged Coverageと測定protocol。
- Inventory JSON schema 2に遠距離データを追加（製品バージョンではありません）。
