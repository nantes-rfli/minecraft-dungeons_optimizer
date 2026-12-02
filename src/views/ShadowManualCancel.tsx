import { useState } from 'react'
import { calculateShadowManualCancel, SHADOW_MANUAL_CANCEL_GRANT } from '../core/shadowManualCancel'
import { SHADOW_MANUAL_CANCEL_SCOPE } from '../domain/shadowManualCancel'
import { decimalTimingInput, displayTimingOutput } from './nativeTimingPresentation'

const inputs = [
  ['savedCooldownSeconds', '初回発動時に保存された cooldown（秒）'],
  ['remainingTimerSeconds', '解除処理後に取り直したタイマー残時間（秒）'],
  ['cooldownMultiplier', '解除処理後の有効 cooldown multiplier'],
  ['cooldownOverrideSeconds', '解除処理後の有効 cooldown override（秒）'],
] as const
const outputLabel = '同じ装備枠の cooldown provider に渡す秒数'

export function ShadowManualCancel() {
  const [confirmed, setConfirmed] = useState(false)
  const [values, setValues] = useState<Partial<Record<(typeof inputs)[number][0], string>>>({})
  if (!SHADOW_MANUAL_CANCEL_GRANT) return null

  const result = calculateShadowManualCancel({
    ...SHADOW_MANUAL_CANCEL_SCOPE,
    ...Object.fromEntries(inputs.map(([name]) => [name, decimalTimingInput(values[name] ?? '')])),
    manualCancelContextConfirmed: confirmed || undefined,
  })

  return <section className="panel method-card boots-native-timing" aria-labelledby="shadow-manual-cancel-heading">
    <h2 id="shadow-manual-cancel-heading">Shadow Shifter の手動解除時の cooldown</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {SHADOW_MANUAL_CANCEL_SCOPE.build}。</p>
    <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      手動解除が受理され、解除処理後も有効な効果ハンドルとタイマー、同じ所有者と装備枠の provider を確認した</label>
    <div className="method-grid boots-native-timing-fields">
      {inputs.map(([name, label]) => <label key={name}>{label}
        <input inputMode="decimal" value={values[name] ?? ''} onChange={(event) => {
          setValues((current) => ({ ...current, [name]: event.target.value }))
        }} />
      </label>)}
    </div>
    <p>{outputLabel} <output aria-label={outputLabel}>
      {result.state === 'known' && Object.is(result.seconds, -0) ? 'Known · -0' : displayTimingOutput(result)}
    </output></p>
    <p>残時間が保存値の半分以上なら、現在の有効属性から再計算した cooldown を40%短縮します。
      確認済みの 0 は 0 と入力してください。解除の可否、実際の再使用時刻、稼働率は計算対象外です。</p>
  </section>
}
