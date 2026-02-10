// Helper functions to save and load OI history from localStorage
// Since we can't write files from browser, we use localStorage

export async function saveOIHistory(expiryType, rows) {
  // expiryType: 'weekly', 'monthly', 'next_month'
  // Note: OI values are already multiplied by NIFTY contract size (65x) from parser.js
  const key = `oi_history_${expiryType}`
  const data = {}
  rows.forEach(r => {
    const strike = r.STRIKE ?? r.Strike ?? r.strike
    data[strike] = {
      strike,
      callOI: Number(r.CALL_OI ?? r.call_oi ?? 0),
      putOI: Number(r.PUT_OI ?? r.put_oi ?? 0),
      callOIChange: Number(r.CALL_OI_CHANGE ?? r.call_oi_change ?? 0),
      putOIChange: Number(r.PUT_OI_CHANGE ?? r.put_oi_change ?? 0),
      timestamp: new Date().toISOString()
    }
  })
  
  try {
    localStorage.setItem(key, JSON.stringify(data))
    console.log(`Saved ${expiryType} OI history with ${Object.keys(data).length} strikes`)
  } catch (e) {
    console.warn(`Could not save OI history for ${expiryType}:`, e.message)
  }
}

export function loadOIHistory(expiryType) {
  // expiryType: 'weekly', 'monthly', 'next_month'
  const key = `oi_history_${expiryType}`
  try {
    const data = localStorage.getItem(key)
    if (!data) return {}
    return JSON.parse(data)
  } catch (e) {
    console.warn(`Could not load OI history for ${expiryType}:`, e.message)
    return {}
  }
}

// Enrich current rows with previous OI data to show delta
// Note: All OI values are already multiplied by NIFTY contract size (65x)
export function enrichWithPreviousOI(currentRows, expiryType) {
  const prevHistory = loadOIHistory(expiryType)
  
  return currentRows.map(r => {
    const strike = r.STRIKE ?? r.Strike ?? r.strike
    const prev = prevHistory[strike]
    
    if (!prev) {
      return {
        ...r,
        PREV_CALL_OI: null,
        PREV_PUT_OI: null,
        DELTA_CALL_OI: null,
        DELTA_PUT_OI: null,
        TIMESTAMP: new Date().toISOString()
      }
    }
    
    const currentCallOI = Number(r.CALL_OI ?? r.call_oi ?? 0)
    const currentPutOI = Number(r.PUT_OI ?? r.put_oi ?? 0)
    
    return {
      ...r,
      PREV_CALL_OI: prev.callOI,
      PREV_PUT_OI: prev.putOI,
      DELTA_CALL_OI: currentCallOI - prev.callOI,
      DELTA_PUT_OI: currentPutOI - prev.putOI,
      TIMESTAMP: prev.timestamp
    }
  })
}
