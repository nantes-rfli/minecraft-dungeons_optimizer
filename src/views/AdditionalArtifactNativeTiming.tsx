import { useState } from 'react'
import { ADDITIONAL_ARTIFACT_TIMING_GRANTS, ADDITIONAL_ARTIFACT_TIMING_SCOPE, calculateAdditionalArtifactTiming } from '../core/additionalArtifactNativeTiming'
import { ADDITIONAL_ARTIFACT_TIMING_RESULTS } from '../domain/additionalArtifactNativeTiming'
import { decimalTimingInput, displayTimingOutput } from './nativeTimingPresentation'

function TimingInputs({ grant }: { readonly grant: (typeof ADDITIONAL_ARTIFACT_TIMING_GRANTS)[number] }) {
  const [confirmed, setConfirmed] = useState(false)
  const [power, setPower] = useState('')
  const [duration, setDuration] = useState('')
  const [multiplier, setMultiplier] = useState('')
  const [override, setOverride] = useState('')
  const result = calculateAdditionalArtifactTiming({
    artifactId: grant.id,
    ...(confirmed && ADDITIONAL_ARTIFACT_TIMING_SCOPE),
    internalPowerBits: power.trim() || undefined,
    statusDurationMagnitude: decimalTimingInput(duration),
    cooldown: { multiplier: decimalTimingInput(multiplier), overrideSeconds: decimalTimingInput(override) },
  })
  const { outputs } = grant

  return <>
    <p>{grant.scopeNote}</p>
    <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      Windows 1.17.0.0 の既定経路を確認した</label>
    <div className="method-grid boots-native-timing-fields">
      {(outputs.durationInput || outputs.customDuration) && <div>
        <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
        {outputs.customDuration && <label>有効 Status Duration
          <input inputMode="decimal" value={duration} onChange={(event) => setDuration(event.target.value)} /></label>}
      </div>}
      {outputs.cooldownCandidate && <div>
        <label>有効 cooldown multiplier<input inputMode="decimal" value={multiplier} onChange={(event) => setMultiplier(event.target.value)} /></label>
        <label>有効 cooldown override（秒）<input inputMode="decimal" value={override} onChange={(event) => setOverride(event.target.value)} /></label>
      </div>}
    </div>
    {ADDITIONAL_ARTIFACT_TIMING_RESULTS.map((key) => {
      const label = outputs[key]?.label
      return label && <p key={key}>{label} <output aria-label={label}>{displayTimingOutput(result[key])}</output></p>
    })}
  </>
}

export function AdditionalArtifactNativeTiming() {
  const [selected, setSelected] = useState<string>(ADDITIONAL_ARTIFACT_TIMING_GRANTS[0]?.id ?? '')
  const grant = ADDITIONAL_ARTIFACT_TIMING_GRANTS.find((entry) => entry.id === selected)
  if (!grant) return null

  return <section className="panel method-card boots-native-timing" aria-labelledby="additional-artifact-native-timing-heading">
    <h2 id="additional-artifact-native-timing-heading">その他の Artifact の条件付き時間計算</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {ADDITIONAL_ARTIFACT_TIMING_SCOPE.build}。確認済みの内部値と有効属性を入力してください。</p>
    <label>Artifact
      <select value={selected} onChange={(event) => setSelected(event.target.value)}>
        {ADDITIONAL_ARTIFACT_TIMING_GRANTS.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
      </select>
    </label>
    <TimingInputs key={grant.id} grant={grant} />
    <p>実際の効果終了、再使用時刻、稼働率、対象・命中・ダメージは未確認です。入力はこの画面でのみ使用します。</p>
  </section>
}
