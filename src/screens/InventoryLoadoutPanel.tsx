import type { ReactNode } from 'react'
import type { ArtifactCount, LoadoutExample, PurposeLoadouts } from '../core/purpose/purposeLoadouts'
import type { InventoryPurposeItem } from '../core/purpose/inventoryPurpose'
import { getEquipmentCatalogEntry } from '../data/equipmentCatalog'
import styles from './purposeEvaluation.module.css'

const number = new Intl.NumberFormat('ja-JP')
const slots = { melee: '近接', ranged: '遠距離', armor: '防具', artifact: 'Artifact' }
const artifactCounts = [0, 1, 2, 3] as const
const trialHold = {
  identity: '候補カードの装備を確認できません。',
  seats: '候補カードの枠またはTierを確認できません。',
  comparison: '所持の非劣位候補を上回る比較を確認できません。',
  companions: '同じ条件を保つ構成を所持装備から組めません。',
}

export function PurposeLoadoutExample({ equipment, facts, title }: LoadoutExample & {
  facts: (row: InventoryPurposeItem) => ReactNode; title: string
}) {
  return <details>
    <summary>{title}</summary>
    <ul>{equipment.map((row) => {
      const item = row.item
      const catalog = getEquipmentCatalogEntry(item.category, item.equipmentId)
      return <li key={item.instanceId}><strong>{slots[item.category]} · {catalog?.name.ja ?? catalog?.name.en ?? item.equipmentId}</strong>
        <span> · Power {item.powerLevel} · {item.instanceId}</span>
        {item.category === 'artifact' && catalog?.soulGear && <span> · 使用にSoulが必要</span>}
        {facts(row)}
        {!row.known.length ? <p>この枠の用途指標は未評価です。</p>
          : row.readings.length > row.known.length && <p>この枠には未評価の用途指標もあります。</p>}
      </li>
    })}</ul>
  </details>
}

export function InventoryLoadoutPanel({ report, artifactCount, setArtifactCount, onSearch, facts, itemName }: {
  report: PurposeLoadouts | undefined
  artifactCount: ArtifactCount
  setArtifactCount: (count: ArtifactCount) => void
  onSearch: () => void
  facts: (row: InventoryPurposeItem) => ReactNode
  itemName: (id: string) => string
}) {
  return <section className="panel method-card" aria-labelledby="purpose-build-title">
    <h2 id="purpose-build-title">用途に合う装備構成を探す</h2>
    <p>上で選んだ用途について、近接・遠距離・防具を各1個と、指定した数のArtifactを所持装備から選びます。選択済みのEnchantを使い、各枠の確認値を個別に表示します。</p>
    <div className={styles.fields}>
      <label>Artifactの装備数<select value={artifactCount} onChange={(event) => {
        const count = artifactCounts.find((value) => String(value) === event.target.value)
        if (count !== undefined) setArtifactCount(count)
      }}>
        {artifactCounts.map((count) => <option key={count} value={count}>{count}個</option>)}
      </select></label>
      {!report && <button type="button" onClick={onSearch}>所持装備から構成を探索</button>}
    </div>
    {report && <>
      <p role="status">条件内の構成 {number.format(report.legalCount)}通り · 確認値のある候補 {number.format(report.candidateCount)}通り
        {' · '}情報不足の候補 {number.format(report.noConfirmedIndicatorCount)}通り
        {report.uncheckedPairs > 0 && ' · 装備の照合 ' + number.format(report.uncheckedPairs) + '組が未探索'}</p>
      <p>同じ型のArtifactを複数使う構成は範囲外です。構成全体の実効性能と効果の合成は未評価です。候補は各枠の比較で上回る代替が確認された場合に絞り、構成例は最大12件まで表示します。</p>
      {report.artifactTypes < artifactCount && <p>枠に入れられる異なる型のArtifactは{report.artifactTypes}種類です。</p>}
      {report.unavailable.length > 0 && <p>確認できる装備がない枠 · {report.unavailable.map((slot) => slots[slot]).join('・')}</p>}
      {report.excluded.length > 0 && <details><summary>構成候補から除いた装備（{report.excluded.length}）</summary>
        <ul>{report.excluded.map(({ id, reason }, index) => <li key={index}>
          {itemName(id)} · {reason === 'identity' ? '装備の適用範囲を確認できない' : '枠、組み合わせ、またはTierを確認できない'}
        </li>)}</ul>
      </details>}
      {!report.examples.length && <p>表示できる構成例がありません。装備枠と用途指標をご確認ください。</p>}
      {report.examples.map((example, index) =>
        <PurposeLoadoutExample key={JSON.stringify(example.equipment.map(({ item }) => item.instanceId))}
          equipment={example.equipment} facts={facts} title={'構成例 ' + (index + 1)} />)}
      {report.trial && <div role="status">
        <h3>入手候補で組み替える場合</h3>
        {report.trial.state === 'held' ? <p>{trialHold[report.trial.reason]} 構成の改善判断は保留です。</p> : <>
          <p>{itemName(report.trial.replaces)}の枠で、同じ指標を照合したときに入手候補が上回ります。ほかの枠を固定した組み替えです。</p>
          <PurposeLoadoutExample equipment={report.trial.companions} facts={facts} title="そのまま使う装備" />
        </>}
      </div>}
    </>}
  </section>
}
