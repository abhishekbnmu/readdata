import { loadCSV, topOiChanges } from '../src/lib/parser.js'

async function debug() {
  try {
    console.log('Loading weekly CSV...')
    const w = await loadCSV('http://localhost:5173/data/weekly_data/weekly.csv')
    console.log('Total rows loaded:', w.length)
    console.log('\nFirst 5 actual rows in CSV:')
    w.slice(0, 5).forEach((r, i) => {
      console.log(`  [${i}] STRIKE=${r.STRIKE}, CALL_OI=${r.CALL_OI}, CALL_OI_CHANGE=${r.CALL_OI_CHANGE}`)
    })

    console.log('\n\nTop Call OI Changes:')
    const callChanges = topOiChanges(w, 'CALL')
    callChanges.forEach((c, i) => {
      console.log(`  [${i}] Strike: ${c.strike}, Change: ${c.change}`)
    })

    console.log('\n\nLooking for strike 1035...')
    const found1035 = w.find(r => r.STRIKE === 1035)
    console.log('Found strike 1035 in CSV?', found1035 ? 'YES' : 'NO')
    
    console.log('\nAll unique strikes in CSV:')
    const strikes = [...new Set(w.map(r => r.STRIKE))].sort((a, b) => a - b)
    console.log(strikes.join(', '))
  } catch (e) {
    console.error('Error:', e.message)
  }
}

debug()
