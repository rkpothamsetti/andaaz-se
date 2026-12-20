// Pure helpers: scaling amounts, finding timers in steps, formatting.

const FRACTIONS = [[1 / 8, '⅛'], [1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']]
const UNICODE = { '⅛': 1 / 8, '¼': 1 / 4, '⅓': 1 / 3, '½': 1 / 2, '⅔': 2 / 3, '¾': 3 / 4 }

export function niceNumber(x) {
  if (x >= 10) return String(Math.round(x))
  const whole = Math.floor(x)
  const frac = x - whole
  for (const [v, s] of FRACTIONS) if (Math.abs(frac - v) < 0.04) return whole ? `${whole}${s}` : s
  if (frac < 0.04) return String(whole)
  if (frac > 0.96) return String(whole + 1)
  return String(Math.round(x * 10) / 10)
}

// "1 1/2", "1/2", "1.5", "½", "1½"
const NUM = /(\d+\s+\d+\/\d+|\d+\/\d+|\d*\.?\d+\s*[⅛¼⅓½⅔¾]?|[⅛¼⅓½⅔¾])/g

function parse(tok) {
  tok = tok.trim()
  let m
  if ((m = tok.match(/^(\d+)\s+(\d+)\/(\d+)$/))) return +m[1] + m[2] / m[3]
  if ((m = tok.match(/^(\d+)\/(\d+)$/))) return m[1] / m[2]
  if ((m = tok.match(/^(\d*\.?\d+)\s*([⅛¼⅓½⅔¾])$/))) return +m[1] + UNICODE[m[2]]
  if (UNICODE[tok]) return UNICODE[tok]
  return parseFloat(tok)
}

/** Scale every number in an amount string: scaleAmount("about 1/2 cup", 2) -> "about 1 cup" */
export function scaleAmount(amount, factor) {
  if (!amount || factor === 1) return amount
  return amount.replace(NUM, (tok) => {
    const v = parse(tok)
    if (!isFinite(v)) return tok
    const trailing = tok.match(/\s+$/)?.[0] || ''
    return niceNumber(v * factor) + trailing
  }).replace(UNIT, (m, n, unit) => tidyUnit(n, unit) || m)
}

// After scaling, big amounts read better in the next unit up: "2000 g" -> "2 kg", "12 tbsp" -> "¾ cup".
const UNIT = /(\d+(?:\.\d+)?)\s*(g|ml|tsp|tbsp)\b/i
const UP = { g: [1000, 'kg'], ml: [1000, 'L'], tsp: [3, 'tbsp', 6], tbsp: [16, 'cup', 8] }
function tidyUnit(n, unit) {
  const [per, next, min = per] = UP[unit.toLowerCase()]
  const v = parseFloat(n)
  if (v < min) return null
  const up = v / per
  if (Math.abs(up * 4 - Math.round(up * 4)) > 0.01) return null // only clean ¼ steps
  return `${niceNumber(up)} ${next}`
}

/** Pretty-print fractions already in an amount ("1/2 cup" -> "½ cup"). */
export const prettyAmount = (amount) => scaleAmount(amount, 1.0000001)

/** Minutes mentioned in a step ("simmer for 5-7 minutes" -> 7). */
export function findMinutes(text = '') {
  const m = text.match(/(\d+)(?:\s*(?:-|to|–)\s*(\d+))?\s*(?:min|mins|minute|minutes)\b/i)
  if (m) return +(m[2] || m[1])
  const s = text.match(/(\d+)\s*(?:sec|secs|seconds)\b/i)
  return s ? +s[1] / 60 : null
}

export const fmtTime = (s) => {
  s = Math.max(0, Math.floor(s || 0))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export const CONFIDENCE = {
  high: { label: 'Exact match', cls: 'conf-high' },
  medium: { label: 'Estimated', cls: 'conf-medium' },
  low: { label: 'Rough guess', cls: 'conf-low' },
}
