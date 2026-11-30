import { useRef, useState } from 'react'
import { ADDITIONAL_ARTIFACT_TIMING_SCOPE, calculateAdditionalArtifactTiming } from '../core/additionalArtifactNativeTiming'
import { BOOTS_TIMING_SCOPE, calculateBootsTiming } from '../core/bootsNativeTiming'
import {
  QUALIFIED_ITEM_COOLDOWN_GRANTS, QUALIFIED_ITEM_COOLDOWN_SCOPE, calculateQualifiedItemCooldown,
} from '../core/qualifiedItemCooldown'
import { decimalTimingInput, displayTimingOutput } from './nativeTimingPresentation'

interface DivisionRow {
  readonly id: number
  readonly magnitude: string
  readonly qualification: string
}

function CooldownInputs({ grant }: { readonly grant: (typeof QUALIFIED_ITEM_COOLDOWN_GRANTS)[number] }) {
  const [channelConfirmed, setChannelConfirmed] = useState(false)
  const [operationsAbsent, setOperationsAbsent] = useState(false)
  const [base, setBase] = useState('')
  const [override, setOverride] = useState('')
  const [rows, setRows] = useState<readonly DivisionRow[]>([])
  const nextId = useRef(0)
  const shadow = grant.id === 'shadow-shifter'
  const cooldownLabel = shadow ? '初回保存 cooldown 候補（秒）' : '通常 cooldown getter（秒）'

  function updateRow(id: number, fields: Partial<Omit<DivisionRow, 'id'>>) {
    setRows((current) => current.map((row) => row.id === id ? { ...row, ...fields } : row))
  }

  const result = calculateQualifiedItemCooldown({
    ...QUALIFIED_ITEM_COOLDOWN_SCOPE,
    artifactId: grant.id,
    baseMultiplier: decimalTimingInput(base),
    divisionRecords: rows.map(({ magnitude, qualification }) => ({
      magnitude: decimalTimingInput(magnitude),
      qualified: qualification === '' ? undefined : qualification === 'qualified',
    })),
    otherOperationsAbsent: operationsAbsent || undefined,
    singleChannelConfirmed: channelConfirmed || undefined,
  })

  let cooldown: Parameters<typeof displayTimingOutput>[0] = result.state === 'known' ? { state: 'unknown' } : result
  if (result.state === 'known') {
    const inputs = { multiplier: result.multiplier, overrideSeconds: decimalTimingInput(override) }
    cooldown = grant.id === 'boots-of-swiftness'
      ? calculateBootsTiming({ ...BOOTS_TIMING_SCOPE, cooldown: inputs }).cooldownGetter
      : calculateAdditionalArtifactTiming({
        ...ADDITIONAL_ARTIFACT_TIMING_SCOPE, artifactId: grant.id, cooldown: inputs,
      }).cooldownCandidate
  }

  return <>
    <p>{shadow
      ? 'Soul と自己効果の条件を満たした初回発動が対象です。'
      : '選択した Artifact の通常 cooldown getter が対象です。'}</p>
    <label>
      <input type="checkbox" checked={channelConfirmed} onChange={(event) => setChannelConfirmed(event.target.checked)} />
      既定経路で、同じ所有者の単一 ItemCooldownMultiplier チャネルと Division 全件を確認した
    </label>
    <label>
      <input type="checkbox" checked={operationsAbsent} onChange={(event) => setOperationsAbsent(event.target.checked)} />
      このチャネルに Additive・Multiplicative・Override のレコードがないことを確認した
    </label>
    <div className="method-grid boots-native-timing-fields">
      <div>
        <label>チャネルの基準倍率<input inputMode="decimal" value={base} onChange={(event) => setBase(event.target.value)} /></label>
        <p>有効 cooldown multiplier（無次元） <output aria-label="有効 cooldown multiplier（無次元）">
          {result.state === 'known' ? `Known · ${Number(result.multiplier.toPrecision(9))}` : displayTimingOutput(result)}
        </output></p>
      </div>
      <div>
        <label>有効 cooldown override（秒）<input inputMode="decimal" value={override}
          onChange={(event) => setOverride(event.target.value)} /></label>
        <p>{cooldownLabel} <output aria-label={cooldownLabel}>{displayTimingOutput(cooldown)}</output></p>
      </div>
    </div>
    <fieldset className="boots-native-timing-fields">
      <legend>Division レコード（Native の格納順）</legend>
      <p>スタック処理後の magnitude と解決済みの適格性を入力してください。0件は確認済みの場合に限り空のままにします。</p>
      {rows.map(({ id, magnitude, qualification }, index) => <div className="method-grid" key={id}>
        <label>Magnitude {index + 1}<input inputMode="decimal" value={magnitude}
          onChange={(event) => updateRow(id, { magnitude: event.target.value })} /></label>
        <label>適格性 {index + 1}<select value={qualification}
          onChange={(event) => updateRow(id, { qualification: event.target.value })}>
          <option value="">未確認</option>
          <option value="qualified">適格</option>
          <option value="excluded">除外済み</option>
        </select></label>
        <button type="button" onClick={() => setRows((current) => current.filter((row) => row.id !== id))}>
          レコード {index + 1} を削除
        </button>
      </div>)}
      <button type="button" onClick={() => {
        const id = nextId.current
        nextId.current += 1
        setRows((current) => [...current, { id, magnitude: '', qualification: '' }])
      }}>レコードを追加</button>
    </fieldset>
    <p>秒数の計算には同じ所有者の有効 cooldown override も必要です。確認済みの 0 は 0 と入力してください。
      装備や Tier からの実効属性、実際の再使用時刻、稼働率は未確認です。入力はこの画面でのみ使用します。</p>
  </>
}

export function QualifiedItemCooldown() {
  const [artifactId, setArtifactId] = useState<string>(QUALIFIED_ITEM_COOLDOWN_GRANTS[0]?.id ?? '')
  const grant = QUALIFIED_ITEM_COOLDOWN_GRANTS.find((item) => item.id === artifactId)
  if (!grant) return null

  return <section className="panel method-card boots-native-timing" aria-labelledby="qualified-item-cooldown-heading">
    <h2 id="qualified-item-cooldown-heading">確認済み Division からの cooldown 倍率計算</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {QUALIFIED_ITEM_COOLDOWN_SCOPE.build}。</p>
    <label>対象 Artifact<select value={artifactId} onChange={(event) => setArtifactId(event.target.value)}>
      {QUALIFIED_ITEM_COOLDOWN_GRANTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <CooldownInputs key={artifactId} grant={grant} />
  </section>
}
