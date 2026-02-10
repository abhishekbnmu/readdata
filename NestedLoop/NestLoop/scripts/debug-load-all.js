import { loadCSV, summarizeOptionChain, marketView } from '../src/lib/parser.js'

const urls = [
  '/data/weekly_data/weekly.csv',
  '/data/monthly_data/option-chain-ED-NIFTY-24-Feb-2026%20(1).csv',
  '/data/next_month_data/option-chain-ED-NIFTY-30-Mar-2026.csv'
]

async function run() {
  for (const u of urls) {
    try {
      console.log('\n--- Loading', u)
      const rows = await loadCSV('http://localhost:5173' + u)
      console.log('rows count:', rows.length)
      console.log('sample keys:', Object.keys(rows[0] || {}).slice(0,10))
      console.log('sample row:', rows[0])
      const sum = summarizeOptionChain(rows)
      console.log('summary callOI:', sum.callOI, 'putOI:', sum.putOI)
      console.log('view:', marketView(sum))
    } catch (e) {
      console.error('err loading', u, e.message)
    }
  }
}

run()
