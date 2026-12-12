import { useEffect, useMemo, useState } from 'react'
import { compareArrowInventory, type ArrowInventoryCandidate } from '../core/purpose/arrowInventory'
import { ARROW_BUDGET_SCOPE } from '../core/purpose/arrowBudget'
import { EQUIPMENT_CATALOG, getEquipmentCatalogEntry } from '../data/equipmentCatalog'
import { inventoryGridItems } from '../inventory/gridPresentation'
import { loadInventoryState } from '../inventory/storage'
import styles from './purposeEvaluation.module.css'

const emptyInventory = { weapons: [], artifacts: [] }
const armors = EQUIPMENT_CATALOG.filter((entry) => entry.category === 'armor')
const number = new Intl.NumberFormat('ja-JP')

function count(text: string) {
  const value = text.trim()
  return value === '' ? undefined : /^\d+$/.test(value) ? Number(value) : Number.NaN
}

function interval(lower: number, upper: number) {
  return lower === upper ? number.format(lower) : `${number.format(lower)}〜${number.format(upper)}`
}

export function ArrowBudgetInventoryPage() {
  const [snapshot, setSnapshot] = useState(() => loadInventoryState(emptyInventory))
  const [first, setFirst] = useState('')
  const [second, setSecond] = useState('')
  const [trial, setTrial] = useState('')
  const [stock, setStock] = useState('')
  const [minimum, setMinimum] = useState('')
  const [maximum, setMaximum] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const [savedCandidatesChanged, setSavedCandidatesChanged] = useState(false)
  const owned = useMemo(() => inventoryGridItems(snapshot.inventory).filter((item) => item.category === 'armor'), [snapshot.inventory])

  useEffect(() => {
    const refresh = () => {
      const next = loadInventoryState(emptyInventory)
      if (next.storedJson === snapshot.storedJson && next.error === snapshot.error) return
      if (first || second) {
        const ids = new Set(inventoryGridItems(next.inventory).filter((item) => item.category === 'armor').map((item) => item.instanceId))
        if (first && !ids.has(first)) setFirst('')
        if (second && !ids.has(second)) setSecond('')
        setConfirmed(false)
        setSavedCandidatesChanged(true)
      }
      setSnapshot(next)
    }
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [first, second, snapshot.storedJson, snapshot.error])

  const candidates: ArrowInventoryCandidate[] = []
  for (const id of new Set([first, second])) {
    const item = owned.find((equipment) => equipment.instanceId === id)
    if (item) {
      candidates.push({
        kind: 'owned', armorId: item.catalogId, instanceId: item.instanceId, powerLevel: item.powerLevel,
        enchantmentSlots: item.enchantmentSlots, gilded: item.gildedEnchantment, hasRecordedGilded: item.gilded,
        researchEnchantmentIds: item.researchEnchantmentIds, isFavorite: item.isFavorite,
      })
    }
  }
  if (trial) candidates.push({ kind: 'trial', armorId: trial })
  const { evaluations, allEqual } = compareArrowInventory(candidates, {
    scope: ARROW_BUDGET_SCOPE,
    acceptedOrdinaryPickup: confirmed || undefined,
    sameOwnerSlotAndDelegate: confirmed || undefined,
    baseBeforeBonus: confirmed || undefined,
    oneArrowPerShot: confirmed || undefined,
    afterBaseBeforeBonus: count(stock),
    minimumShots: count(minimum),
    maximumShots: count(maximum),
  })

  const ownedOptions = owned.map((item) => <option key={item.instanceId} value={item.instanceId}>
    {item.catalog.name.ja} · Power {item.powerLevel} · {item.instanceId}
  </option>)
  const selectCandidate = (setSelection: (id: string) => void, id: string) => {
    setSelection(id)
    setConfirmed(false)
    setSavedCandidatesChanged(false)
  }
  return <main id="main-content" tabIndex={-1} className="page-main">
    <header className="page-intro">
      <h1>所持防具の矢予算を比較</h1>
      <p>保存済みの防具や未登録の候補を選び、予定射数の全範囲でどこまで賄えるか確認します。</p>
    </header>
    <section className="panel method-card" aria-labelledby="arrow-inventory-candidates">
      <h2 id="arrow-inventory-candidates">比較する防具</h2>
      {snapshot.error && <p role="alert">{snapshot.error}</p>}
      {!snapshot.error && owned.length === 0 && <p>保存済みの防具がありません。入手候補で試すか、<a href="#/inventory">装備を登録</a>してください。</p>}
      <div className={`method-grid ${styles.fields}`}>
        <label>所持防具 1<select value={first} onChange={(event) => selectCandidate(setFirst, event.target.value)} disabled={owned.length === 0}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>所持防具 2<select value={second} onChange={(event) => selectCandidate(setSecond, event.target.value)} disabled={owned.length === 0}>
          <option value="">選択なし</option>{ownedOptions}
        </select></label>
        <label>入手候補の防具<select value={trial} onChange={(event) => selectCandidate(setTrial, event.target.value)}>
          <option value="">選択なし</option>
          {armors.map((item) => <option key={item.id} value={item.id}>{item.name.ja} · {item.name.en}</option>)}
        </select></label>
      </div>
    </section>
    <section className="panel method-card" aria-labelledby="arrow-inventory-plan">
      <h2 id="arrow-inventory-plan">全候補に共通の矢と射撃予定</h2>
      <fieldset className={styles.assumptions}>
        <legend>適用条件</legend>
        <p>Windows x64 版 {ARROW_BUDGET_SCOPE.gameVersion}、build {ARROW_BUDGET_SCOPE.build}。各防具を装着した場合に、権限側で通常矢束の物理拾得を1回受理し、同じ所有者のスロット1に同じ通常矢が装着され、元束の加算と直後の更新が完了して、防具の有効な通知が1回ある条件です。拾得履歴を使わず、元束の更新からボーナス反映まで、他の防具効果などによる在庫の書き込みがありません。</p>
        {savedCandidatesChanged && <p role="status">保存された装備が更新されました。選択した防具と適用条件を確認し直してください。</p>}
        <label><input type="checkbox" checked={confirmed} onChange={(event) => {
          setConfirmed(event.target.checked)
          if (event.target.checked) setSavedCandidatesChanged(false)
        }} />
          上記の経路を前提に、ボーナス反映直後の同じ在庫から射撃を始めます。予定終了まで1射1本を消費し、武器・矢の切替、補給・返還・他の消費はありません。</label>
      </fieldset>
      <div className={`method-grid ${styles.fields}`}>
        <label>元束反映後・ボーナス前の通常矢数（本）<input inputMode="numeric" value={stock} onChange={(event) => setStock(event.target.value)} /></label>
        <label>予定射撃数の下限（射）<input inputMode="numeric" value={minimum} onChange={(event) => setMinimum(event.target.value)} /></label>
        <label>予定射撃数の上限（射）<input inputMode="numeric" value={maximum} onChange={(event) => setMaximum(event.target.value)} /></label>
      </div>
      <p>上下限を含む全整数を比較します。同じ数を入れると固定の予定になります。</p>
      <div role="status">
        {evaluations.length === 0 && <p>比較する防具を選んでください。</p>}
        {allEqual && <p>評価した全候補で、どの予定射撃数でも矢予算は同値です。</p>}
        {evaluations.length > 1 && !allEqual && <p>共通条件で確認できる結果が揃っていない候補の比較は保留します。</p>}
        <ul className={styles.candidates}>{evaluations.map(({ condition: { candidate }, result }) => {
          const catalog = getEquipmentCatalogEntry('armor', candidate.armorId)
          return <li key={candidate.kind === 'trial' ? `trial:${candidate.armorId}` : `owned:${candidate.instanceId}`}>
            <h3>{catalog?.name.ja ?? candidate.armorId}</h3>
            <small>{candidate.kind === 'trial' ? '入手候補' : `所持 · Power ${candidate.powerLevel} · ${candidate.instanceId}`}</small>
            {result.state === 'evaluated' ? <>
              <dl>
                <div><dt>賄える予定射撃</dt><dd>{result.funded.state === 'bounded' ? interval(result.funded.lower, result.funded.upper)
                  : number.format(result.funded.value)}射</dd></div>
                <div><dt>不足する矢</dt><dd>{interval(result.shortfall.lower, result.shortfall.upper)}本</dd></div>
                <div><dt>ボーナスで賄える追加射撃</dt><dd>{interval(result.extra.lower, result.extra.upper)}射</dd></div>
                <div><dt>予定の充足</dt><dd>{result.fulfillment === 'all' ? '全範囲で充足' : result.fulfillment === 'some' ? '予定射撃数による' : '全範囲で不足'}</dd></div>
              </dl>
              {result.keepExample && <p><strong>この用途で残す理由</strong><br />
                {number.format(result.keepExample.demand)}射を予定する条件で、元束の在庫だけの場合より{number.format(result.keepExample.additionalShots)}射多く賄えます。</p>}
            </> : <p>{result.state === 'unsupported' ? result.reasons.includes('armor-outside-purpose-scope')
              ? '対応範囲外 · この防具の拾得効果は、この用途で未評価です。' : '対応範囲外 · 本数の上下限や適用条件を確認してください。'
              : result.reasons.includes('inventory-purpose-grant-unavailable') ? '未評価 · この用途の採用記録を確認できません。'
                : '未評価 · 適用条件と本数をそろえてください。'}</p>}
          </li>
        })}</ul>
      </div>
      <p>命中・ダメージ・実戦の拾得頻度、他の用途の価値は未評価です。</p>
    </section>
  </main>
}
