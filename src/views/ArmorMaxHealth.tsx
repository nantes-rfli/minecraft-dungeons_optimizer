import { useState } from 'react'
import {
  ARMOR_MAX_HEALTH_GRANTS, ARMOR_MAX_HEALTH_PROVIDER, ARMOR_MAX_HEALTH_SCOPE, calculateArmorMaxHealth,
} from '../core/armorMaxHealth'
import { decimalTimingInput, displayTimingOutput } from './nativeTimingPresentation'

function MaxHealthInputs({ armorId }: { readonly armorId: string }) {
  const [power, setPower] = useState('')
  const [base, setBase] = useState('')
  const [referenceConfirmed, setReferenceConfirmed] = useState(false)
  const [effectConfirmed, setEffectConfirmed] = useState(false)
  const [writeConfirmed, setWriteConfirmed] = useState(false)
  const result = calculateArmorMaxHealth({
    ...ARMOR_MAX_HEALTH_SCOPE,
    armorId,
    internalPowerBits: power.trim() || undefined,
    provider: referenceConfirmed ? ARMOR_MAX_HEALTH_PROVIDER : undefined,
    baseHp: decimalTimingInput(base),
    soleMaxHealthEffectConfirmed: effectConfirmed || undefined,
    targetWriteConfirmed: writeConfirmed || undefined,
  })

  return <>
    <label><input type="checkbox" checked={referenceConfirmed} onChange={(event) => setReferenceConfirmed(event.target.checked)} />
      SDK 22621 の参照 CRT、SSE2、MXCSR 0x1f80 を使う条件付き計算</label>
    <label><input type="checkbox" checked={effectConfirmed} onChange={(event) => setEffectConfirmed(event.target.checked)} />
      権限側で、既定の MaxHealth Power 効果が単一チャネル・1スタックの適格な乗算1件として有効と確認した</label>
    <label><input type="checkbox" checked={writeConfirmed} onChange={(event) => setWriteConfirmed(event.target.checked)} />
      同じ所有者の HealthAttributeSet に MaxHealth を書き込む経路を確認した</label>
    <div className="method-grid boots-native-timing-fields">
      <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
      <label>防具効果の反映前に読む基準 HP<input inputMode="decimal" value={base}
        onChange={(event) => setBase(event.target.value)} /></label>
    </div>
    <p>書き込まれる MaxHealth <output aria-label="書き込まれる MaxHealth">
      {result.state === 'known' ? `Known · ${Number(result.hp.toPrecision(9))}` : displayTimingOutput(result)}
    </output></p>
    <p>基準 HP の更新処理がある場合は更新後の値を入力してください。実ゲームの CRT、実際の表示 HP、被弾時の HP は未確認です。</p>
  </>
}

export function ArmorMaxHealth() {
  const [armorId, setArmorId] = useState<string>(ARMOR_MAX_HEALTH_GRANTS[0]?.id ?? '')
  if (!ARMOR_MAX_HEALTH_GRANTS.some((item) => item.id === armorId)) return null
  return <section className="panel method-card boots-native-timing" aria-labelledby="armor-max-health-heading">
    <h2 id="armor-max-health-heading">防具の条件付き最大 HP</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {ARMOR_MAX_HEALTH_SCOPE.build}。内部 ItemPower は参照環境で照合した268種類のビット列に対応します。</p>
    <label>対象の防具<select value={armorId} onChange={(event) => setArmorId(event.target.value)}>
      {ARMOR_MAX_HEALTH_GRANTS.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
    </select></label>
    <MaxHealthInputs key={armorId} armorId={armorId} />
  </section>
}
