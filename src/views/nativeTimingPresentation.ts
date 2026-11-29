export function decimalTimingInput(value: string): number | undefined {
  const text = value.trim()
  if (text === '') return undefined
  const decimal = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(?:e[+-]?\d+)?$/i.exec(text)
  if (!decimal) return Number.NaN
  const parsed = Number(text)
  if (parsed === 0 && /[1-9]/.test(decimal[1] ?? '')) return Number.NaN
  return parsed
}

type TimingDisplayOutput = { readonly state: 'known'; readonly seconds: number }
  | { readonly state: 'unknown' | 'unsupported' }

export function displayTimingOutput(result: TimingDisplayOutput) {
  switch (result.state) {
    case 'known':
      return `Known · ${Number(result.seconds.toPrecision(9))}`
    case 'unknown':
      return 'Unknown · 入力が未確認です'
    case 'unsupported':
      return 'Unsupported · 入力が対応範囲外です'
  }
}
