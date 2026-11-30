import { useState } from 'react'
import { ARMOR_ARROW_PICKUP_GRANTS, ARMOR_ARROW_PICKUP_SCOPE, calculateArmorArrowPickup } from '../core/armorArrowPickup'

function ArrowPickupInputs({ armorId }: { readonly armorId: string }) {
  const [confirmed, setConfirmed] = useState(false)
  const [stock, setStock] = useState('')
  const text = stock.trim()
  const result = calculateArmorArrowPickup({
    armorId,
    ...(confirmed && ARMOR_ARROW_PICKUP_SCOPE),
    afterBaseBeforeBonus: text === '' ? undefined : /^\d+$/.test(text) ? Number(text) : Number.NaN,
  })

  return <>
    <p>装備者の通常矢スロット1に同じ矢が装着済みで、拾得が受理されて元束の反映と直後の更新が完了した時点が対象です。
      所有者の権限、対象防具の有効な連携、1回のボーナス通知、履歴レコードのない経路を確認してください。</p>
    <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      上記の既定経路と受理を確認した</label>
    <div className="method-grid boots-native-timing-fields">
      <label>元束反映後・ボーナス前の通常矢数（本）<input inputMode="numeric" value={stock} onChange={(event) => setStock(event.target.value)} /></label>
    </div>
    <p>ボーナス反映後の通常矢数（本） <output aria-label="ボーナス反映後の通常矢数（本）">
      {result.state === 'known' ? `Known · ${result.arrows}` : result.state === 'unknown' ? 'Unknown · 条件または矢数が未確認です' : 'Unsupported · 条件または矢数が対応範囲外です'}
    </output></p>
  </>
}

export function ArmorArrowPickup() {
  const [armorId, setArmorId] = useState<string>(ARMOR_ARROW_PICKUP_GRANTS[0]?.id ?? '')
  if (!armorId) return null
  return <section className="panel method-card boots-native-timing" aria-labelledby="armor-arrow-pickup-heading">
    <h2 id="armor-arrow-pickup-heading">通常矢の拾得ボーナス計算</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {ARMOR_ARROW_PICKUP_SCOPE.build} の既定経路が対象です。</p>
    <label>防具
      <select value={armorId} onChange={(event) => setArmorId(event.target.value)}>
        {ARMOR_ARROW_PICKUP_GRANTS.map((grant) => <option key={grant.id} value={grant.id}>{grant.name}</option>)}
      </select>
    </label>
    <ArrowPickupInputs key={armorId} armorId={armorId} />
    <p>開始時の矢数、元束の換算、拾得時刻、射撃中の供給は未確認です。入力はこの画面でのみ使用します。</p>
  </section>
}
