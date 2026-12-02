import { useState } from 'react'
import { calculateTomeDistanceRelease, TOME_DISTANCE_RELEASE_GRANT } from '../core/tomeDistanceRelease'
import { TOME_DISTANCE_RELEASE_SCOPE } from '../domain/tomeDistanceRelease'
import { decimalTimingInput, displayTimingOutput } from './nativeTimingPresentation'

const inputs = [
  ['ownerX', '所有者の X'],
  ['ownerY', '所有者の Y'],
  ['targetX', '保持対象の X'],
  ['targetY', '保持対象の Y'],
] as const
const outputLabel = '距離による解除要求'

export function TomeDistanceRelease() {
  const [confirmed, setConfirmed] = useState(false)
  const [values, setValues] = useState<Partial<Record<(typeof inputs)[number][0], string>>>({})
  if (!TOME_DISTANCE_RELEASE_GRANT) return null

  const result = calculateTomeDistanceRelease({
    ...TOME_DISTANCE_RELEASE_SCOPE,
    ...Object.fromEntries(inputs.map(([name]) => [name, decimalTimingInput(values[name] ?? '')])),
    distanceSweepContextConfirmed: confirmed || undefined,
  })
  const output = result.state === 'known'
    ? `Known · ${result.removalRequested ? '距離による解除を要求' : '距離による解除要求なし'}`
    : displayTimingOutput(result)

  return <section className="panel method-card boots-native-timing" aria-labelledby="tome-distance-release-heading">
    <h2 id="tome-distance-release-heading">Enchanter’s Tome の保持対象と距離による解除</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {TOME_DISTANCE_RELEASE_SCOPE.build}。</p>
    <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      権限側の巡回で、有効な保持対象が同じワールドに1体あり、所有者と対象の座標を確認した</label>
    <fieldset className="method-grid boots-native-timing-fields">
      <legend>ゲーム内の水平座標</legend>
      {inputs.map(([name, label]) => <label key={name}>{label}
        <input inputMode="decimal" value={values[name] ?? ''} onChange={(event) => {
          setValues((current) => ({ ...current, [name]: event.target.value }))
        }} />
      </label>)}
    </fieldset>
    <p>{outputLabel} <output aria-label={outputLabel}>{output}</output></p>
    <p>水平距離が1500を超えると、保持対象の解除を要求します。高さは判定に使いません。
      確認済みの座標0は 0 と入力してください。効果が実際に消える時刻や、新しい対象の取得には別途確認が必要です。</p>
  </section>
}
