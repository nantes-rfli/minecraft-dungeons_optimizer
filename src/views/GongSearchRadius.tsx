import { useState } from 'react'
import { calculateGongSearchRadius, GONG_SEARCH_RADIUS_GRANT } from '../core/gongSearchRadius'
import { GONG_SEARCH_RADIUS_SCOPE } from '../domain/gongSearchRadius'
import { displayTimingOutput } from './nativeTimingPresentation'

const outputLabel = '対象検索に渡す半径（ゲーム内座標単位）'

export function GongSearchRadius() {
  const [confirmed, setConfirmed] = useState(false)
  const [power, setPower] = useState('')
  if (!GONG_SEARCH_RADIUS_GRANT) return null

  const result = calculateGongSearchRadius({
    ...GONG_SEARCH_RADIUS_SCOPE,
    internalPowerBits: power.trim() || undefined,
    searchContextConfirmed: confirmed || undefined,
  })

  return <section className="panel method-card boots-native-timing" aria-labelledby="gong-search-radius-heading">
    <h2 id="gong-search-radius-heading">Gong of Weakening の対象検索半径</h2>
    <p>公式 Windows x64 版 1.17.0.0、build {GONG_SEARCH_RADIUS_SCOPE.build}。</p>
    <label><input type="checkbox" checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
      通常の発動から、同じ所有者とワールドで対象検索に進む経路を確認した</label>
    <div className="boots-native-timing-fields">
      <label>内部 ItemPower（16進8桁）<input value={power} onChange={(event) => setPower(event.target.value)} /></label>
    </div>
    <p>{outputLabel} <output aria-label={outputLabel}>
      {result.state === 'known' ? `Known · ${result.radius}` : displayTimingOutput(result)}
    </output></p>
    <p>表示 Power からの換算は扱いません。出力は検索前に小数部を切り捨てた半径です。
      実際に効果がかかる対象やダメージには、別途確認が必要です。</p>
  </section>
}
