// Spreadsheet formula evaluation (used by notjustaexcel).
export function evalFormula(raw: string, get: (ref: string) => string): string {
  if (!raw.startsWith("=")) return raw
  let expr = raw.slice(1)

  const runRange = (fn: (nums: number[]) => number) => (a: string, b: string) => {
    const nums = expandRange(a, b)
      .map((ref) => parseFloat(get(ref)))
      .filter((n) => !isNaN(n))
    return nums.length ? fn(nums) : 0
  }

  const fns: Record<string, (a: string, b: string) => number> = {
    SUM: runRange((n) => n.reduce((s, x) => s + x, 0)),
    AVERAGE: runRange((n) => n.reduce((s, x) => s + x, 0) / n.length),
    MAX: runRange((n) => Math.max(...n)),
    MIN: runRange((n) => Math.min(...n)),
    COUNT: runRange((n) => n.length),
  }

  expr = expr.replace(/(SUM|AVERAGE|MAX|MIN|COUNT)\(([A-Z]+\d+):([A-Z]+\d+)\)/gi, (_, fn, a, b) =>
    String(fns[fn.toUpperCase()](a, b)),
  )

  // Replace bare cell refs with their numeric value
  expr = expr.replace(/[A-Z]+\d+/g, (ref) => {
    const v = parseFloat(get(ref))
    return isNaN(v) ? "0" : String(v)
  })

  try {
    if (!/^[\d+\-*/.()\s]+$/.test(expr)) return "#ERR"
    // eslint-disable-next-line no-new-func
    const out = Function(`"use strict";return (${expr})`)()
    return typeof out === "number" && isFinite(out) ? String(Math.round(out * 1e6) / 1e6) : "#ERR"
  } catch {
    return "#ERR"
  }
}

function colToIndex(col: string): number {
  let n = 0
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64)
  return n
}

function indexToCol(n: number): string {
  let s = ""
  while (n > 0) {
    const r = (n - 1) % 26
    s = String.fromCharCode(65 + r) + s
    n = Math.floor((n - 1) / 26)
  }
  return s
}

function expandRange(a: string, b: string): string[] {
  const ma = a.match(/([A-Z]+)(\d+)/)!
  const mb = b.match(/([A-Z]+)(\d+)/)!
  const c1 = colToIndex(ma[1])
  const c2 = colToIndex(mb[1])
  const r1 = parseInt(ma[2], 10)
  const r2 = parseInt(mb[2], 10)
  const refs: string[] = []
  for (let c = Math.min(c1, c2); c <= Math.max(c1, c2); c++) {
    for (let r = Math.min(r1, r2); r <= Math.max(r1, r2); r++) {
      refs.push(`${indexToCol(c)}${r}`)
    }
  }
  return refs
}
