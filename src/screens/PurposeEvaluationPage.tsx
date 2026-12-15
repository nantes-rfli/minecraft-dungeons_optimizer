import { useState } from 'react'
import styles from './purposeEvaluation.module.css'
import { ArtifactPurposeTiming } from './ArtifactPurposeTiming'
import { BootsPurposeTiming } from './BootsPurposeTiming'
import {
  ARROW_BUDGET_CANDIDATES, ARROW_BUDGET_SCOPE, compareForPurpose,
  type ArrowBudgetEvaluation,
} from '../core/purpose/arrowBudget'
import { HAS_PUBLISHED_ARTIFACT_COOLDOWN } from '../core/purpose/cardEffectSupport'
import { INVENTORY_PURPOSE_EFFECTS } from '../core/purpose/inventoryPurposeSupport'
import { getEquipmentCatalogEntry } from '../data/equipmentCatalog'

const number = new Intl.NumberFormat('ja-JP')

function readCount(value: string) {
  const text = value.trim()
  return text === '' ? undefined : /^\d+$/.test(text) ? Number(text) : Number.NaN
}

function ArrowBudgetResult({ result }: { readonly result: ArrowBudgetEvaluation['result'] }) {
  if (result.state !== 'known') {
    const reason = result.state === 'unsupported'
      ? '入力または経路が対応範囲外です。'
      : '条件または本数の入力を確認してください。'
    return <p>{result.state === 'unsupported' ? '対応範囲外' : '未評価'} · {
      result.state === 'unknown' && result.reasons.includes('purpose-grant-unavailable')
        ? 'この用途の採用記録を確認できません。'
        : reason
    }</p>
  }
  return <dl>
    <div><dt>ボーナス反映直後</dt><dd>{number.format(result.value)}本</dd></div>
    <div><dt>賄える予定射撃</dt><dd>{number.format(result.fundedShots)} / {number.format(result.desiredShots)}射</dd></div>
    <div><dt>予定の充足</dt><dd>{result.missingArrows === 0 ? '充足' : `${number.format(result.missingArrows)}本不足`}</dd></div>
    <div><dt>ボーナスで賄える追加射撃</dt><dd>{number.format(result.additionalFundedShots)}射</dd></div>
  </dl>
}

export function PurposeEvaluationPage() {
  const [acceptedPickup, setAcceptedPickup] = useState(false)
  const [sameOwnerSlot, setSameOwnerSlot] = useState(false)
  const [baseBeforeBonus, setBaseBeforeBonus] = useState(false)
  const [fixedShots, setFixedShots] = useState(false)
  const [stock, setStock] = useState('')
  const [demand, setDemand] = useState('')

  const { evaluations, allEqual } = compareForPurpose(ARROW_BUDGET_CANDIDATES.map((armorId) => ({ kind: 'catalog', armorId })), {
    scope: ARROW_BUDGET_SCOPE,
    acceptedOrdinaryPickup: acceptedPickup || undefined,
    sameOwnerSlotAndDelegate: sameOwnerSlot || undefined,
    baseBeforeBonus: baseBeforeBonus || undefined,
    oneArrowPerShot: fixedShots || undefined,
    afterBaseBeforeBonus: readCount(stock),
    desiredShots: readCount(demand),
  })

  return <main id="main-content" tabIndex={-1} className="page-main">
    <header className="page-intro">
      <h1>用途別評価</h1>
      <p>必要な矢数や名目時間を指定して、装備が用途の条件を満たすか確認します。入力はこの画面での試算に使います。</p>
      {INVENTORY_PURPOSE_EFFECTS.length > 0 && <p><a href="#/purpose/inventory">所持装備を用途別に自動評価</a></p>}
      <p><a href="#/purpose/card">装備カードの用途比較</a></p>
      <a href="#/purpose/armor">所持防具と入手候補を射数の範囲で比較</a>
    </header>
    <section className="panel method-card" aria-labelledby="arrow-budget-title">
      <h2 id="arrow-budget-title">通常矢の拾得後に何射分を賄えるか</h2>
      <p>Windows x64 版 {ARROW_BUDGET_SCOPE.gameVersion} の既定経路を仮定します。各防具で共通の矢数と射撃予定を入力してください。</p>
      <fieldset className={styles.assumptions}>
        <legend>各候補に当てはまる条件</legend>
        <label><input type="checkbox" checked={acceptedPickup} onChange={(event) => setAcceptedPickup(event.target.checked)} />権限側で通常矢束の物理拾得を1回受理し、元束の加算と直後の更新が完了する</label>
        <label><input type="checkbox" checked={sameOwnerSlot} onChange={(event) => setSameOwnerSlot(event.target.checked)} />同じ装備者のスロット1に同じ通常矢が装着され、防具の有効なボーナス通知が1回ある</label>
        <label><input type="checkbox" checked={baseBeforeBonus} onChange={(event) => setBaseBeforeBonus(event.target.checked)} />拾得履歴を使わず、元束の更新からボーナス反映まで他の在庫更新がない</label>
        <label><input type="checkbox" checked={fixedShots} onChange={(event) => setFixedShots(event.target.checked)} />ボーナス反映直後の同じ通常矢在庫から始め、予定の1射につき1本を使う。反映直後から予定終了まで、武器・矢の切替、補給・返還・他の消費はない</label>
      </fieldset>
      <div className={`method-grid ${styles.fields}`}>
        <label>元束反映後・ボーナス前の通常矢数（本）<input inputMode="numeric" value={stock} onChange={(event) => setStock(event.target.value)} /></label>
        <label>予定射撃数（射）<input inputMode="numeric" value={demand} onChange={(event) => setDemand(event.target.value)} /></label>
      </div>
      <div role="status" aria-atomic="true">
        {allEqual && <p>3種の矢予算は指定条件で同値です。</p>}
        <ul className={styles.candidates}>
          {evaluations.map(({ condition: { candidate }, result }) => {
            const entry = getEquipmentCatalogEntry('armor', candidate.armorId)
            return <li key={candidate.armorId}>
              <h3>{entry?.name.ja ?? candidate.armorId}</h3>
              {entry?.name.en && entry.name.en !== entry.name.ja && <small lang="en">{entry.name.en}</small>}
              <ArrowBudgetResult result={result} />
            </li>
          })}
        </ul>
      </div>
      <p>比較できるのは、受理済みの1回の拾得直後に得た矢で賄える予定射撃です。実戦での拾得回数・命中・ダメージは未評価です。</p>
    </section>
    {HAS_PUBLISHED_ARTIFACT_COOLDOWN && <p><a href="#/purpose/card?effect=published-artifact-cooldown">装備名からArtifactの公表基準クールダウンを比較</a></p>}
    <BootsPurposeTiming />
    <ArtifactPurposeTiming />
  </main>
}
