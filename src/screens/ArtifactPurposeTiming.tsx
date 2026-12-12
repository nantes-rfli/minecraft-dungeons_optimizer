import { useState } from 'react'
import {
  ARTIFACT_PURPOSE_PROFILES, evaluateArtifactTimingForPurpose,
  type ArtifactPurposeId, type ArtifactTimingEvaluation,
} from '../core/purpose/artifactTiming'
import { ADDITIONAL_ARTIFACT_TIMING_SCOPE } from '../domain/additionalArtifactNativeTiming'
import { getEquipmentCatalogEntry } from '../data/equipmentCatalog'
import { decimalTimingInput } from '../views/nativeTimingPresentation'
import styles from './purposeEvaluation.module.css'

const artifacts = Object.keys(ARTIFACT_PURPOSE_PROFILES) as ArtifactPurposeId[]

function TimingOutput({ label, result }: { label: string; result: ArtifactTimingEvaluation['result'] }) {
  return <p>{label}{' '}
    <output aria-label={label}>{result.state === 'known' ? <>
      {Object.is(result.value, -0) ? '−0' : result.value}秒{' · '}
      {result.requirement === 'met' ? '充足' : result.requirement === 'unmet' ? '未達' : '要求未指定'}
    </> : result.state === 'unsupported' ? '対応範囲外'
      : result.state === 'unknown' && result.reasons.includes('purpose-grant-unavailable') ? '用途の採用記録を確認できません'
        : '未評価 · 経路または入力を確認してください'}</output>
  </p>
}

function TimingFields({ artifactId }: { artifactId: ArtifactPurposeId }) {
  const [durationPath, setDurationPath] = useState(false)
  const [cooldownPath, setCooldownPath] = useState(false)
  const [power, setPower] = useState('')
  const [magnitude, setMagnitude] = useState('')
  const [durationMinimum, setDurationMinimum] = useState('')
  const [multiplier, setMultiplier] = useState('')
  const [override, setOverride] = useState('')
  const [cooldownMaximum, setCooldownMaximum] = useState('')
  const profile = ARTIFACT_PURPOSE_PROFILES[artifactId]
  const { duration, cooldown } = evaluateArtifactTimingForPurpose({
    scope: ADDITIONAL_ARTIFACT_TIMING_SCOPE,
    artifactId,
    durationPath: durationPath || undefined,
    cooldownPath: cooldownPath || undefined,
    internalPowerBits: power.trim() || undefined,
    statusDurationMagnitude: decimalTimingInput(magnitude),
    cooldownMultiplier: decimalTimingInput(multiplier),
    cooldownOverrideSeconds: decimalTimingInput(override),
    minimumDurationSeconds: decimalTimingInput(durationMinimum),
    maximumCooldownSeconds: decimalTimingInput(cooldownMaximum),
  })

  return <div className="method-grid">
    <fieldset className={styles.fields}>
      <legend>{profile.duration.label}</legend>
      <p>{profile.duration.premise}条件です。</p>
      <label className={styles.pathCheck}><input type="checkbox" checked={durationPath} onChange={(event) => setDurationPath(event.target.checked)} />
        {profile.duration.label} の経路を確認した</label>
      <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
      {profile.duration.output === 'customDuration' && <label>
        {artifactId === 'gong-of-weakening' ? '対象の有効 Negative Status Duration' : '所有者の有効 Positive Status Duration'}
        <input inputMode="decimal" value={magnitude} onChange={(event) => setMagnitude(event.target.value)} />
      </label>}
      <label>名目時間の下限（秒）<input inputMode="decimal" value={durationMinimum} onChange={(event) => setDurationMinimum(event.target.value)} /></label>
      <TimingOutput label={`${profile.duration.label} の判定`} result={duration.result} />
    </fieldset>
    <fieldset className={styles.fields}>
      <legend>{profile.cooldown.label}</legend>
      <p>{profile.cooldown.premise}条件です。</p>
      <label className={styles.pathCheck}><input type="checkbox" checked={cooldownPath} onChange={(event) => setCooldownPath(event.target.checked)} />
        {profile.cooldown.label} の経路を確認した</label>
      <label>所有者の有効 cooldown multiplier<input inputMode="decimal" value={multiplier} onChange={(event) => setMultiplier(event.target.value)} /></label>
      <label>所有者の有効 cooldown override（秒）<input inputMode="decimal" value={override} onChange={(event) => setOverride(event.target.value)} /></label>
      <label>cooldown の上限（秒）<input inputMode="decimal" value={cooldownMaximum} onChange={(event) => setCooldownMaximum(event.target.value)} /></label>
      <TimingOutput label={`${profile.cooldown.label} の判定`} result={cooldown.result} />
      <small>有効 override が0秒の場合は、0を入力してください。</small>
    </fieldset>
  </div>
}

export function ArtifactPurposeTiming() {
  const [artifactId, setArtifactId] = useState<ArtifactPurposeId>('gong-of-weakening')
  return <section className="panel method-card" aria-labelledby="artifact-purpose-timing-title">
    <h2 id="artifact-purpose-timing-title">その他の Artifact の名目時間</h2>
    <p>Windows x64 版 {ADDITIONAL_ARTIFACT_TIMING_SCOPE.gameVersion}、build {ADDITIONAL_ARTIFACT_TIMING_SCOPE.build}。
      選んだ Artifact の返り値または書き込み値を、指定した秒数の条件と照合します。</p>
    <label>時間を判定する Artifact
      <select value={artifactId} onChange={(event) => setArtifactId(event.target.value as ArtifactPurposeId)}>
        {artifacts.map((id) => <option key={id} value={id}>{getEquipmentCatalogEntry('artifact', id)?.name.en ?? id}</option>)}
      </select>
    </label>
    <TimingFields key={artifactId} artifactId={artifactId} />
    <p>実際の効果終了、再使用、対象選択、盾による遮断、稼働率は未評価です。</p>
  </section>
}
