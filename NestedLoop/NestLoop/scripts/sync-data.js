import fs from 'fs/promises'
import path from 'path'

const PROJECT = process.cwd()

const inboxBase = path.join(PROJECT, 'data_inbox')
const map = {
  weekly: {
    inbox: path.join(inboxBase, 'weekly'),
    dest: path.join(PROJECT, 'public', 'data', 'weekly_data', 'weekly.csv')
  },
  monthly: {
    inbox: path.join(inboxBase, 'monthly'),
    dest: path.join(PROJECT, 'public', 'data', 'monthly_data', 'monthly.csv')
  },
  next_month: {
    inbox: path.join(inboxBase, 'next_month'),
    dest: path.join(PROJECT, 'public', 'data', 'next_month_data', 'next_month.csv')
  }
}

async function ensureDirs() {
  await fs.mkdir(inboxBase, { recursive: true })
  for (const k of Object.keys(map)) {
    await fs.mkdir(map[k].inbox, { recursive: true })
    await fs.mkdir(path.dirname(map[k].dest), { recursive: true })
  }
}

async function pickNewestCsv(dir) {
  try {
    const files = await fs.readdir(dir)
    const csvs = files.filter(f => f.toLowerCase().endsWith('.csv'))
    if (csvs.length === 0) return null
    let newest = null
    let newestMtime = 0
    for (const f of csvs) {
      const stat = await fs.stat(path.join(dir, f))
      const m = stat.mtimeMs
      if (m > newestMtime) { newestMtime = m; newest = f }
    }
    return newest
  } catch (e) {
    return null
  }
}

async function syncOnce() {
  for (const k of Object.keys(map)) {
    const { inbox, dest } = map[k]
    const newest = await pickNewestCsv(inbox)
    if (!newest) continue
    const src = path.join(inbox, newest)
    try {
      // move (atomic rename where possible)
      await fs.rename(src, dest)
      console.log(`${k}: moved ${newest} -> ${path.relative(PROJECT, dest)}`)
    } catch (e) {
      // fallback to copy+unlink
      try {
        await fs.copyFile(src, dest)
        await fs.unlink(src)
        console.log(`${k}: copied ${newest} -> ${path.relative(PROJECT, dest)}`)
      } catch (err) {
        console.error(`${k}: failed to move ${newest}:`, err.message)
      }
    }
  }
}

async function main() {
  await ensureDirs()
  console.log('data sync: watching inbox folders. Running initial sync...')
  await syncOnce()
  // run every 5 minutes
  const FIVE_MIN = 5 * 60 * 1000
  setInterval(async () => {
    try { await syncOnce() } catch (e) { console.error('sync error', e) }
  }, FIVE_MIN)
}

main().catch(e => { console.error(e); process.exit(1) })
