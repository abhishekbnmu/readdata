import { loadCSV } from '../src/lib/parser.js'

async function test() {
  try {
    console.log('Testing monthly...')
    const m = await loadCSV('http://localhost:5173/data/monthly_data/option-chain-ED-NIFTY-24-Feb-2026%20(1).csv')
    console.log('monthly rows:', Array.isArray(m) ? m.length : typeof m)
    console.log('First row sample:', m[0])
  } catch (e) { console.error('monthly err', e.message) }

  try {
    console.log('Testing next month...')
    const n = await loadCSV('http://localhost:5173/data/next_month_data/option-chain-ED-NIFTY-30-Mar-2026.csv')
    console.log('next rows:', Array.isArray(n) ? n.length : typeof n)
    console.log('First row sample:', n[0])
  } catch (e) { console.error('next err', e.message) }
}

test()
