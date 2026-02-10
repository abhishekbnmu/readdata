import Papa from 'papaparse'

function parseNumber(v) {
  if (v == null) return NaN
  const s = String(v).replace(/"/g, '').replace(/,/g, '')
  const n = Number(s)
  return isNaN(n) ? NaN : n
}

// Vendor layout parser: finds STRIKE column from header, then parses rows
function parseVendorRows(rows) {
  // Find header row (first 3 rows, look for "STRIKE" label)
  let headerRow = {}
  let strikeColIdx = -1
  let callOiIdx = -1
  let callOiChgIdx = -1
  let putOiIdx = -1
  let putOiChgIdx = -1
  let dataStartIdx = 0
  
  for (let i = 0; i < Math.min(rows.length, 3); i++) {
    const row = rows[i]
    if (!Array.isArray(row)) continue
    const cells = row.map(c => String(c || '').trim())
    
    // Look for STRIKE column
    for (let j = 0; j < cells.length; j++) {
      const upper = cells[j].toUpperCase()
      if (upper === 'STRIKE') { strikeColIdx = j; dataStartIdx = i + 1 }
      if (upper === 'OI' && callOiIdx === -1 && j < 6) callOiIdx = j  // First OI = Call OI
      if (upper.includes('CHNG IN OI') && callOiChgIdx === -1 && j < 6) callOiChgIdx = j  // First CHNG IN OI
      if (upper === 'OI' && strikeColIdx > 0 && j > strikeColIdx) putOiIdx = j  // OI after STRIKE = Put OI
      if (upper.includes('CHNG IN OI') && strikeColIdx > 0 && j > strikeColIdx) putOiChgIdx = j  // CHNG IN OI after STRIKE
    }
    
    if (strikeColIdx !== -1) break
  }
  
  // If no STRIKE column found, return empty
  if (strikeColIdx === -1) return []
  
  const out = []
  rows.slice(dataStartIdx).forEach(row => {
    if (!Array.isArray(row) || row.length <= strikeColIdx) return
    const cells = row.map(c => (c == null ? '' : String(c).trim()))
    
    const strike = parseNumber(cells[strikeColIdx])
    if (isNaN(strike)) return
    
    // Extract OI and OI change values from found column indices
    // Apply NIFTY contract size multiplier (65x)
    const NIFTY_CONTRACT_SIZE = 65
    let callOi = (callOiIdx >= 0 ? parseNumber(cells[callOiIdx]) : 0) * NIFTY_CONTRACT_SIZE
    let putOi = (putOiIdx >= 0 ? parseNumber(cells[putOiIdx]) : 0) * NIFTY_CONTRACT_SIZE
    let callOiChange = (callOiChgIdx >= 0 ? parseNumber(cells[callOiChgIdx]) : 0) * NIFTY_CONTRACT_SIZE
    let putOiChange = (putOiChgIdx >= 0 ? parseNumber(cells[putOiChgIdx]) : 0) * NIFTY_CONTRACT_SIZE
    
    out.push({ STRIKE: strike, CALL_OI: callOi || 0, PUT_OI: putOi || 0, CALL_OI_CHANGE: callOiChange || 0, PUT_OI_CHANGE: putOiChange || 0, raw: cells })
  })
  
  return out
}


// Load CSV from public/data by filename
export async function loadCSV(path) {
  const res = await fetch(path)
  if (!res.ok) throw new Error('Failed to fetch ' + path)
  const text = await res.text()

  // parse without header first to detect layout
  const parsed = Papa.parse(text, { header: false, skipEmptyLines: true })
  const data = parsed.data
  
  // if first row contains non-numeric header values, try vendor layout first
  const firstRow = Array.isArray(data[0]) ? data[0] : []
  const hasHeaderLike = firstRow.some(c => /[A-Za-z]/.test(String(c)))
  
  if (hasHeaderLike) {
    // Try vendor layout (with STRIKE column header)
    const vendor = parseVendorRows(data)
    if (vendor && vendor.length > 0) return vendor
    
    // Fall back to header:true parsing
    const parsedH = Papa.parse(text, { header: true, skipEmptyLines: true })
    return parsedH.data
  }

  return []
}

// Basic aggregation: compute total Call OI and Put OI and OI changes if fields exist
export function summarizeOptionChain(rows) {
  let callOI = 0
  let putOI = 0
  const strikes = {}
  rows.forEach(r => {
    const strike = r.STRIKE ?? r.Strike ?? r.strike ?? r['Strike']
    const cOi = Number(r.CALL_OI ?? r.call_oi ?? 0)
    const pOi = Number(r.PUT_OI ?? r.put_oi ?? 0)
    callOI += isNaN(cOi) ? 0 : cOi
    putOI += isNaN(pOi) ? 0 : pOi
    const key = String(strike)
    strikes[key] = strikes[key] || { strike, rows: [] }
    strikes[key].rows.push(r)
  })
  return { callOI, putOI, strikes: Object.values(strikes) }
}

export function marketView(summary) {
  const { callOI, putOI } = summary
  if (!callOI && !putOI) return { view: 'neutral', score: 0 }
  const score = (callOI - putOI) / (callOI + putOI)
  const view = score > 0.05 ? 'bullish' : score < -0.05 ? 'bearish' : 'neutral'
  return { view, score }
}

export function topOiChanges(rows, type = 'CALL') {
  const key = type === 'CALL' ? 'CALL_OI_CHANGE' : 'PUT_OI_CHANGE'
  return rows
    .map(r => ({ strike: r.STRIKE ?? r.Strike ?? r.strike, change: Number(r[key] ?? r['OI_CHANGE'] ?? 0), row: r }))
    .filter(x => !isNaN(x.change))
    .sort((a,b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, 10)
}

// Calculate comprehensive overall signal for the market based on multiple factors
export function calculateOverallSignal(rows) {
  if (!rows || rows.length === 0) {
    return { signal: 'neutral', strength: 0, factors: [], description: 'No data' }
  }

  const factors = []
  let bullishScore = 0
  let bearishScore = 0
  const maxScore = 100

  // Factor 1: Call OI vs Put OI ratio (30 points)
  let totalCallOI = 0
  let totalPutOI = 0
  rows.forEach(r => {
    totalCallOI += Number(r.CALL_OI ?? r.call_oi ?? 0) || 0
    totalPutOI += Number(r.PUT_OI ?? r.put_oi ?? 0) || 0
  })

  if (totalCallOI > 0 && totalPutOI > 0) {
    const ratio = totalCallOI / totalPutOI
    if (ratio > 1.2) {
      bullishScore += 30
      factors.push('Call demand high (C/P ratio > 1.2)')
    } else if (ratio < 0.83) {
      bearishScore += 30
      factors.push('Put demand high (C/P < 0.83)')
    } else {
      const splitScore = 15
      bullishScore += splitScore
      bearishScore += splitScore
      factors.push('Balanced C/P ratio')
    }
  }

  // Factor 2: Positive vs Negative delta strikes (40 points)
  let positiveDeltaCount = 0
  let negativeDeltaCount = 0
  let neutralDeltaCount = 0

  rows.forEach(r => {
    const callDelta = r.DELTA_CALL_OI ?? 0
    const putDelta = r.DELTA_PUT_OI ?? 0
    const totalDelta = callDelta - putDelta // positive = bullish, negative = bearish

    if (totalDelta > 0) positiveDeltaCount++
    else if (totalDelta < 0) negativeDeltaCount++
    else neutralDeltaCount++
  })

  if (rows.length > 0) {
    const positiveRatio = positiveDeltaCount / rows.length
    const negativeRatio = negativeDeltaCount / rows.length

    if (positiveRatio > 0.55) {
      bullishScore += 40
      factors.push(`More buying activity (${(positiveRatio * 100).toFixed(0)}% strikes buying)`)
    } else if (negativeRatio > 0.55) {
      bearishScore += 40
      factors.push(`More selling activity (${(negativeRatio * 100).toFixed(0)}% strikes selling)`)
    } else {
      const splitScore = 20
      bullishScore += splitScore
      bearishScore += splitScore
      factors.push('Mixed trading activity')
    }
  }

  // Factor 3: Aggregate OI movement (30 points)
  let totalCallDelta = 0
  let totalPutDelta = 0

  rows.forEach(r => {
    totalCallDelta += Number(r.DELTA_CALL_OI ?? 0) || 0
    totalPutDelta += Number(r.DELTA_PUT_OI ?? 0) || 0
  })

  const netDelta = totalCallDelta - totalPutDelta
  if (netDelta > 0) {
    bullishScore += 30
    factors.push(`Positive net OI flow (+${Math.abs(netDelta).toLocaleString()})`)
  } else if (netDelta < 0) {
    bearishScore += 30
    factors.push(`Negative net OI flow (${netDelta.toLocaleString()})`)
  } else {
    const splitScore = 15
    bullishScore += splitScore
    bearishScore += splitScore
    factors.push('Neutral OI flow')
  }

  // Determine signal
  let signal = 'neutral'
  let strength = 0

  if (bullishScore > bearishScore + 20) {
    signal = 'bullish'
    strength = Math.min(100, (bullishScore / maxScore) * 100)
  } else if (bearishScore > bullishScore + 20) {
    signal = 'bearish'
    strength = Math.min(100, (bearishScore / maxScore) * 100)
  } else {
    signal = 'neutral'
    strength = 50
  }

  return {
    signal,
    strength: Math.round(strength),
    factors,
    callOI: totalCallOI,
    putOI: totalPutOI,
    callRatio: totalPutOI > 0 ? (totalCallOI / totalPutOI).toFixed(2) : 0
  }
}

export default { loadCSV, summarizeOptionChain, marketView, topOiChanges, calculateOverallSignal }
