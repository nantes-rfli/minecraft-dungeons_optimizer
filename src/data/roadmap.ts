export type RoadmapTrackId = 'research' | 'product'
export type RoadmapWorkStatus = 'done' | 'current' | 'next' | 'blocked' | 'later'

export interface RoadmapWorkUnit {
  readonly id: string
  readonly track: RoadmapTrackId
  readonly title: string
  readonly status: RoadmapWorkStatus
  readonly goal: string
  readonly dependsOn?: readonly string[]
  readonly unlocks?: readonly string[]
  readonly dependencyCondition?: string
  readonly completionCriteria: string
  readonly nextAction?: string
}

export interface FutureCandidate {
  readonly id: string
  readonly title: string
  readonly goal: string
}

export const ROADMAP_TRACKS: Readonly<Record<RoadmapTrackId, { readonly title: string; readonly goal: string }>> = {
  research: {
    title: 'Research Track',
    goal: 'Optimizerが使用するparameter / mechanicの根拠を取得・検証し、採用判断可能な状態にする。Runtime実装そのものはこのTrackの完了条件に含めない。',
  },
  product: {
    title: 'Product Track',
    goal: '採用可能なEvidenceを計算へ接続し、総合coverageと手動観測なしで成立する評価を広げる。Research全体の完了を待たず、対象ごとの依存が揃った単位を扱う。',
  },
}

export const ROADMAP_WORK_UNITS: readonly RoadmapWorkUnit[] = [
  {
    id: 'R1',
    track: 'research',
    title: 'Research Infrastructure',
    status: 'done',
    goal: 'Source Harvest、Gap Map、Priority、game-file artifact、Research Quest、Evidence Repository、validation / auditを再現可能にする。',
    unlocks: ['R2', 'R3'],
    completionCriteria: 'checked-in artifactから監査を再実行でき、raw traceとadoption decisionをruntimeから分離できる。',
  },
  {
    id: 'R2',
    track: 'research',
    title: 'Evidence Acquisition',
    status: 'current',
    goal: '総合の計算、装備追加、必須観測の削減を止めている終端を確認し、既存資料で検証できる範囲から進める。不足は追加Native解析または独立実ゲーム観測で埋める。',
    dependsOn: ['R1'],
    unlocks: ['R3'],
    completionCriteria: '対象parameterごとにversion・conditions・unit・run identityを備えた独立Evidenceを保存できる。',
    nextAction: '通常Bowの未チャージ単射で、連続2回の発射受理・通常矢消費・命中を同じ時刻基準で束縛できる独立証拠の取得経路を確認する。条件を確定できた場合に既存の単発計算との接続を審査する。',
  },
  {
    id: 'R3',
    track: 'research',
    title: 'Evidence Validation / Adoption',
    status: 'next',
    goal: '実ゲーム観測または認証済み決定論的Native Evidenceをsemantic / version / conflict / holdout gateで評価し、claim単位のAdoptionDecisionを確定する。',
    dependsOn: ['R2'],
    dependencyCondition: '対象parameter / mechanicについて独立Evidenceが取得済み',
    unlocks: ['P3B'],
    completionCriteria: 'accepted / rejected / heldと理由が再現可能で、未検証値を昇格対象にしない。',
  },
  {
    id: 'R3B',
    track: 'research',
    title: 'Limited DR Adoption Decision',
    status: 'blocked',
    goal: '固定済みの独立holdout gateでLimited DRの採用可否を判断する。',
    dependsOn: ['R2'],
    unlocks: ['P3B'],
    completionCriteria: '1.17.0.0、同一incoming hit、全8条件、3独立run×各10 hit以上を取得し、gateを変えず再監査できる。',
    nextAction: '独立raw traceの取得を待つ。',
  },
  {
    id: 'R4',
    track: 'research',
    title: 'Targeted Deep Research',
    status: 'next',
    goal: '計算の解禁に必要な攻撃周期、攻撃補正の実効writer、固有効果の発動・消費に対象を絞ってNativeを追加解析する。実行時の状態が必要な終端は独立した実ゲーム証拠へつなぐ。',
    dependsOn: ['R2', 'R3'],
    dependencyCondition: 'R2 / R3で追加のnative調査が必要と判断された対象に限る',
    completionCriteria: '対象の問い、停止条件、runtime relevanceを先に固定し、推測値を生成せず結論を記録する。',
  },
  {
    id: 'R5',
    track: 'research',
    title: 'Evidence Maintenance / Version Drift',
    status: 'later',
    goal: 'source revision、game version、conflict、採用済みEvidenceのdriftを追跡する。',
    dependsOn: ['R1'],
    completionCriteria: 'drift検出と再検証条件がparameter単位で記録される。',
  },
  {
    id: 'P1',
    track: 'product',
    title: 'Catalog / Inventory Foundation',
    status: 'done',
    goal: 'runtime未対応の監査済み装備を所持品とResearch対象として保持し、Optimizer候補へ混ぜない。',
    unlocks: ['P2', 'P4'],
    completionCriteria: '保存・JSON移行・装備カテゴリ入力が既存回帰を維持する。',
  },
  {
    id: 'P2',
    track: 'product',
    title: 'Evidence-aware Runtime Boundary',
    status: 'done',
    goal: 'Full / Limited / Research-onlyとEvidence Statusを分離し、Unknown / Estimatedを0や1へ代替しない。',
    dependsOn: ['P1'],
    unlocks: ['P3'],
    completionCriteria: '利用者がEvidence適用方針と制限理由を確認できる。',
  },
  {
    id: 'P3',
    track: 'product',
    title: 'Runtime Promotion Pipeline Foundation',
    status: 'done',
    goal: 'parameter単位のeligibility、manifest更新、説明、coverage、regressionを一つの反復可能な変更として扱う。',
    dependsOn: ['P2'],
    unlocks: ['P3B', 'P4'],
    completionCriteria: '未検証値を昇格せず、対象0件を表現し、最初のeligible単位にatomic bundleと内容hashを必須化して安全に受け入れられる。',
  },
  {
    id: 'P3B',
    track: 'product',
    title: 'First Eligible Runtime Promotion',
    status: 'done',
    goal: 'R3でacceptedになった最初の1 parameter / mechanicをEnd-to-Endで昇格し、reference implementationにする。',
    dependsOn: ['P3', 'R3'],
    dependencyCondition: '対象parameter / mechanicがR3でaccepted',
    unlocks: ['P4'],
    completionCriteria: '同一変更でruntime、manifest、説明、coverage、regressionが同期し、既存挙動を保護する。',
    nextAction: 'Boots of Swiftnessの2つの条件付き終端計算をreference implementationとし、追加claimを個別に審査する。',
  },
  {
    id: 'P4',
    track: 'product',
    title: 'Runtime Coverage Expansion',
    status: 'current',
    goal: '採用済みNativeの新しい評価先への接続、複合性能の計算、総合Optimizerの装備・mechanic拡張を優先する。既存Limitedは対象別Reuse審査で展開する。',
    dependsOn: ['P3'],
    dependencyCondition: 'A（新規式・未採用値・未検証interaction）: 対象のR3 accepted/P3B/独立Product regression/atomic bundle必須。B（既存Limitedモデル再利用）: Identity、対象parameterのsource・version、channel/scope/inheritance、非継承とinteraction拒否、個別Evidence宣言、manifest、正負・保存テストを承認済み。適用範囲外はAに戻す。',
    completionCriteria: '利用者の構成判断を変えられる計算・新規成立装備・削減入力を確かめる。両経路ともsourceからruntime・support manifest・説明・coverage・regressionを一致させ、Unknown/Unclassifiedを数値化せず、LimitedをVerifiedへ自動変更しない。',
    nextAction: '未接続の採用済みNativeとFormal 3種が揃う総合対象外から、同じ終端のまま接続できる計算または最小の追加Evidenceで成立する装備群を選ぶ。単発damage・周期・実効入力の境界ごとに判定する。',
  },
  {
    id: 'P5',
    track: 'product',
    title: 'Recommendation / Optimizer Quality',
    status: 'next',
    goal: '所持個体の保持判断、目的に合う構成、Enchantのポイント配分を順に改善する。既存の総合得点は承認済み条件の比較に使う。',
    dependsOn: ['P2'],
    completionCriteria: '合法な構成と費用、使える条件、保留理由を示し、仮追加・個体必須・同時除外・旧保存を代表事例と独立回帰で検証できる。',
    nextAction: '成立した新しい戦闘性能または通常の装備情報から導ける入力を、所持品の比較・構成選択・強化に接続する。',
  },
  {
    id: 'P6',
    track: 'product',
    title: 'Product UX / Public-use Readiness',
    status: 'later',
    goal: '既存UX・表示・軽微な高速化・補助機能は、計算・比較・探索が実利用で成立しない原因を解消する場合に扱う。',
    dependsOn: ['P1', 'P2'],
    completionCriteria: '主要フローがaccessibility・performance・E2E基準を満たし、公開判断は別途明示される。',
  },
] as const

export const FUTURE_CANDIDATES: readonly FutureCandidate[] = [
  { id: 'generalization', title: 'Optimizer Engine Generalization', goal: 'Dungeons 1で実証後、必要になった境界だけを段階的に分離する。' },
  { id: 'purpose-inventory-impact', title: '用途別の個体価値と代替', goal: '共通の所持個体・条件・予算と既存の仮追加・集合除外を用途に接続し、比較可能な範囲の代替を示す。' },
  { id: 'public-availability', title: 'Public Availability', goal: '本人実利用でCoverageとUXが十分に有用だと確認できた時点で再判断する。' },
  { id: 'future-games', title: 'Minecraft Dungeons II / other future game support', goal: '新しいゲーム要件が具体化した時点でResearchまたはProductへ正式移行する。' },
] as const

export const ROADMAP_STATUS_ORDER: readonly RoadmapWorkStatus[] = ['done', 'current', 'next', 'blocked', 'later']

const ROADMAP_TRACK_IDS = new Set<string>(['research', 'product'])
const ROADMAP_STATUS_IDS = new Set<string>(ROADMAP_STATUS_ORDER)

export function collectRoadmapWorkUnitErrors(workUnits: readonly RoadmapWorkUnit[]): string[] {
  const errors: string[] = []
  const ids = workUnits.map((unit) => unit.id)
  const knownIds = new Set(ids)

  if (!workUnits.length) errors.push('Roadmap work units must not be empty')
  if (ids.some((id) => !id.trim())) errors.push('Roadmap work unit IDs must be present')
  if (knownIds.size !== ids.length) errors.push('Roadmap work unit IDs must be unique')

  for (const unit of workUnits) {
    const unitId = unit.id || '(missing ID)'
    if (!ROADMAP_TRACK_IDS.has(unit.track)) errors.push(`${unitId}: invalid roadmap track`)
    if (!ROADMAP_STATUS_IDS.has(unit.status)) errors.push(`${unitId}: invalid roadmap status`)
    if (!unit.completionCriteria?.trim()) errors.push(`${unitId}: missing completion criteria`)

    for (const [references, label] of [[unit.dependsOn, 'dependency'], [unit.unlocks, 'unlock']] as const) {
      if (!references) continue
      const seen = new Set<string>()
      for (const reference of references) {
        if (seen.has(reference)) errors.push(`${unitId}: duplicate ${label} ${reference}`)
        seen.add(reference)
        if (reference === unit.id) errors.push(`${unitId}: self-reference in ${label}`)
        else if (!knownIds.has(reference)) errors.push(`${unitId}: unknown ${label} ${reference}`)
      }
    }
  }

  return errors
}

export function workUnitsForTrack(track: RoadmapTrackId): readonly RoadmapWorkUnit[] {
  return ROADMAP_WORK_UNITS.filter((unit) => unit.track === track)
}
