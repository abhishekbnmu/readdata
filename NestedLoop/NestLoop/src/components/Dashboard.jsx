import React, { useEffect, useState, useCallback } from 'react'
import { loadCSV, summarizeOptionChain, marketView, topOiChanges, calculateOverallSignal } from '../lib/parser'
import { saveOIHistory, enrichWithPreviousOI } from '../lib/history'
import OptionChainSheet from './OptionChainSheet'
import OIChart from './OIChart'

const FIVE_MIN = 5 * 60 * 1000
const POLL_INTERVAL = 10 * 1000 // Poll file metadata every 10 seconds

export default function Dashboard() {
  const [weekly, setWeekly] = useState([])
  const [monthly, setMonthly] = useState([])
  const [nextMonth, setNextMonth] = useState([])
  const [lastUpdated, setLastUpdated] = useState(null)
  const [spotPrice, setSpotPrice] = useState(25000)
  const [showHelp, setShowHelp] = useState(false)
  const [isRefreshing, setIsRefreshing] = useState(false)
  const [showConfig, setShowConfig] = useState(false)
  const [apiUrls, setApiUrls] = useState({ weekly: '', monthly: '', nextMonth: '' })
  const [fetchStatus, setFetchStatus] = useState({ weekly: null, monthly: null, nextMonth: null })
  const [tempUrls, setTempUrls] = useState({ weekly: '', monthly: '', nextMonth: '' })
  
  // File metadata state: { weekly: {file, mtimeStr}, monthly: {...}, next_month: {...} }
  const [fileMetadata, setFileMetadata] = useState({
    weekly: { file: null, mtimeStr: null },
    monthly: { file: null, mtimeStr: null },
    next_month: { file: null, mtimeStr: null }
  })
  const [lastCheckedFiles, setLastCheckedFiles] = useState(null)

  // Load API configuration on mount
  useEffect(() => {
    const loadConfig = async () => {
      try {
        const res = await fetch('/api/config')
        if (res.ok) {
          const data = await res.json()
          setApiUrls({
            weekly: data.config?.weeklyDataUrl || '',
            monthly: data.config?.monthlyDataUrl || '',
            nextMonth: data.config?.nextMonthDataUrl || ''
          })
          setTempUrls({
            weekly: data.config?.weeklyDataUrl || '',
            monthly: data.config?.monthlyDataUrl || '',
            nextMonth: data.config?.nextMonthDataUrl || ''
          })
          setFetchStatus(data.fetchStatus || {})
        }
      } catch (err) {
        console.error('Error loading config:', err)
      }
    }
    loadConfig()
  }, [])

  const saveApiConfig = async () => {
    try {
      const res = await fetch('/api/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          weeklyDataUrl: tempUrls.weekly,
          monthlyDataUrl: tempUrls.monthly,
          nextMonthDataUrl: tempUrls.nextMonth
        })
      })
      if (res.ok) {
        const data = await res.json()
        setApiUrls({ ...tempUrls })
        alert('✅ API URLs saved successfully!')
      }
    } catch (err) {
      alert('❌ Error saving configuration: ' + err.message)
    }
  }

  const testApiEndpoint = async (type) => {
    try {
      const url = type === 'weekly' ? tempUrls.weekly : type === 'monthly' ? tempUrls.monthly : tempUrls.nextMonth
      if (!url) {
        alert('Please enter a URL first')
        return
      }
      
      const res = await fetch(`/api/fetch-external-data?type=${type}`)
      const data = await res.json()
      
      if (data.success) {
        alert(`✅ ${type.toUpperCase()}: SUCCESS\n\n⏱️ Response time: ${data.responseTime}ms\n📊 Data size: ${data.dataSize} bytes`)
      } else {
        alert(`❌ ${type.toUpperCase()}: FAILED\n\n📌 Error: ${data.error}\n⏱️ Response time: ${data.responseTime}ms`)
      }
    } catch (err) {
      alert('❌ Error testing endpoint: ' + err.message)
    }
  }

  const tryPaths = async (paths) => {
    for (const p of paths) {
      try {
        const d = await loadCSV(p)
        return d
      } catch (err) {
        // try next
      }
    }
    return []
  }

  // Try to find any CSV file inside a directory served by the dev server / static host.
  // Many static servers (including Vite dev) return a simple HTML index for directories.
  const findCsvInDirectory = async (dirUrl) => {
    const url = dirUrl.endsWith('/') ? dirUrl : dirUrl + '/'
    try {
      const res = await fetch(url)
      if (!res.ok) return null
      const ct = res.headers.get('content-type') || ''
      if (!ct.includes('text/html')) return null
      const text = await res.text()
      // find any .csv filename in the HTML (be permissive: handles spaces, encoded names)
      const csvNames = new Set()
      const hrefRe = /href\s*=\s*(?:"([^"]+\.csv)"|'([^']+\.csv)'|([^\s"'>]+\.csv))/gi
      let m
      while ((m = hrefRe.exec(text)) !== null) {
        const href = m[1] || m[2] || m[3]
        if (href) csvNames.add(href)
      }
      // fallback: search for plain .csv occurrences
      if (csvNames.size === 0) {
        const simpleRe = /([\w% \-()\.]+\.csv)/gi
        while ((m = simpleRe.exec(text)) !== null) {
          csvNames.add(m[1])
        }
      }
      for (const name of csvNames) {
        // build candidate and ensure proper encoding
        const candidate = name.startsWith('/') ? name : url + name
        const encoded = encodeURI(candidate)
        try {
          const r = await fetch(encoded)
          if (r.ok) return encoded
        } catch (e) {
          // ignore and try next
        }
      }
    } catch (e) {
      return null
    }
    return null
  }

  const loadAll = useCallback(async () => {
    try {
      // Fetch latest file paths from backend API based on modification time
      const metaRes = await fetch('/api/latest-files')
      if (!metaRes.ok) throw new Error('Failed to fetch file metadata')
      const metaData = await metaRes.json()
      const files = metaData.files || {}

      // Get the paths to the most recent files
      const wPath = files.weekly?.path
      const mPath = files.monthly?.path
      const nPath = files.next_month?.path

      console.log('📊 Loading most recent files:')
      console.log(`  📅 Weekly: ${files.weekly?.file || 'Not found'} (${files.weekly?.mtimeStr ? new Date(files.weekly.mtimeStr).toLocaleString() : 'N/A'})`)
      console.log(`  📅 Monthly: ${files.monthly?.file || 'Not found'} (${files.monthly?.mtimeStr ? new Date(files.monthly.mtimeStr).toLocaleString() : 'N/A'})`)
      console.log(`  📅 Next Month: ${files.next_month?.file || 'Not found'} (${files.next_month?.mtimeStr ? new Date(files.next_month.mtimeStr).toLocaleString() : 'N/A'})`)

      // Load CSVs from the most recent file paths
      const w = wPath ? await tryPaths([wPath]) : []
      const m = mPath ? await tryPaths([mPath]) : []
      const n = nPath ? await tryPaths([nPath]) : []

      // Enrich with previous OI data to show deltas
      const wEnriched = enrichWithPreviousOI(w, 'weekly')
      const mEnriched = enrichWithPreviousOI(m, 'monthly')
      const nEnriched = enrichWithPreviousOI(n, 'next_month')
      
      setWeekly(wEnriched)
      setMonthly(mEnriched)
      setNextMonth(nEnriched)
      
      // Save current OI data for next comparison
      if (w.length > 0) saveOIHistory('weekly', w)
      if (m.length > 0) saveOIHistory('monthly', m)
      if (n.length > 0) saveOIHistory('next_month', n)
      
      console.log('✅ Data loaded: weekly=' + (w?.length || 0) + ' rows, monthly=' + (m?.length || 0) + ' rows, nextMonth=' + (n?.length || 0) + ' rows')
      setLastUpdated(new Date())
    } catch (err) {
      console.error('Failed to load CSVs', err)
    }
  }, [])

  const handleRefresh = async () => {
    try {
      setIsRefreshing(true)
      await loadAll()
    } finally {
      setIsRefreshing(false)
    }
  }

  // Fetch file metadata from backend (shows last updated time for each file)
  const fetchFileMetadata = useCallback(async () => {
    try {
      const res = await fetch('/api/latest-files')
      if (!res.ok) throw new Error('Failed to fetch file metadata')
      const data = await res.json()
      const files = data.files || {}
      
      // Check if any file has been updated more recently than lastCheckedFiles
      const newMetadata = {
        weekly: files.weekly || { file: null, mtimeStr: null },
        monthly: files.monthly || { file: null, mtimeStr: null },
        next_month: files.next_month || { file: null, mtimeStr: null }
      }
      
      setFileMetadata(newMetadata)
      
      // If files have changed, reload data automatically
      if (lastCheckedFiles) {
        const filesChanged = 
          (lastCheckedFiles.weekly?.mtime !== files.weekly?.mtime) ||
          (lastCheckedFiles.monthly?.mtime !== files.monthly?.mtime) ||
          (lastCheckedFiles.next_month?.mtime !== files.next_month?.mtime)
        
        if (filesChanged) {
          console.log('� 📁 File change detected! Summary:')
          if (lastCheckedFiles.weekly?.mtime !== files.weekly?.mtime) {
            console.log(`  📅 Weekly: ${files.weekly?.file} was modified at ${files.weekly?.mtimeStr ? new Date(files.weekly.mtimeStr).toLocaleString() : 'N/A'}`)
          }
          if (lastCheckedFiles.monthly?.mtime !== files.monthly?.mtime) {
            console.log(`  📅 Monthly: ${files.monthly?.file} was modified at ${files.monthly?.mtimeStr ? new Date(files.monthly.mtimeStr).toLocaleString() : 'N/A'}`)
          }
          if (lastCheckedFiles.next_month?.mtime !== files.next_month?.mtime) {
            console.log(`  📅 Next Month: ${files.next_month?.file} was modified at ${files.next_month?.mtimeStr ? new Date(files.next_month.mtimeStr).toLocaleString() : 'N/A'}`)
          }
          console.log('Auto-refreshing dashboard with new data...')
          await loadAll()
        }
      }
      
      setLastCheckedFiles(files)
    } catch (err) {
      console.error('Failed to fetch file metadata:', err)
    }
  }, [lastCheckedFiles, loadAll])

  useEffect(() => {
    loadAll()
    fetchFileMetadata()
    
    // Reload data every 5 minutes
    const dataRefreshId = setInterval(loadAll, FIVE_MIN)
    
    // Check for file changes every 10 seconds
    const fileCheckId = setInterval(fetchFileMetadata, POLL_INTERVAL)
    
    return () => {
      clearInterval(dataRefreshId)
      clearInterval(fileCheckId)
    }
  }, [loadAll, fetchFileMetadata])

  const wsum = summarizeOptionChain(weekly)
  const msum = summarizeOptionChain(monthly)
  const nsum = summarizeOptionChain(nextMonth)

  const wview = marketView(wsum)
  const mview = marketView(msum)
  const nview = marketView(nsum)

  // Calculate overall signals based on multiple factors
  const wSignal = calculateOverallSignal(weekly)
  const mSignal = calculateOverallSignal(monthly)
  const nSignal = calculateOverallSignal(nextMonth)

  // prepare chart data by strikes (take top strikes by combined OI)
  const chartDataFrom = (rows) => {
    // map by strike
    const map = {}
    rows.forEach(r => {
      const s = r.STRIKE ?? r.Strike ?? r.strike ?? '0'
      map[s] = map[s] || { strike: s, callOI: 0, putOI: 0 }
      map[s].callOI += Number(r.CALL_OI ?? r.call_oi ?? 0) || 0
      map[s].putOI += Number(r.PUT_OI ?? r.put_oi ?? 0) || 0
    })
    return Object.values(map).sort((a,b) => (b.callOI + b.putOI) - (a.callOI + a.putOI)).slice(0,40)
  }

  const wChart = chartDataFrom(weekly)

  const wTopCallChanges = topOiChanges(weekly, 'CALL')
  const wTopPutChanges = topOiChanges(weekly, 'PUT')
  const mTopCallChanges = topOiChanges(monthly, 'CALL')
  const mTopPutChanges = topOiChanges(monthly, 'PUT')
  const nTopCallChanges = topOiChanges(nextMonth, 'CALL')
  const nTopPutChanges = topOiChanges(nextMonth, 'PUT')

  // Round spot price to nearest 50-point strike increment
  const roundToNearestStrike = (price) => {
    return Math.round(price / 50) * 50
  }

  // Filter rows to show only strikes within range of rounded spot price
  // ±10 strikes = ±500 points (since each strike is 50 points apart)
  const filterBySpot = (rows, spot) => {
    const roundedSpot = roundToNearestStrike(spot)
    const strikeRange = 10 * 50 // 10 strikes = 500 points
    const lower = roundedSpot - strikeRange
    const upper = roundedSpot + strikeRange
    return rows.filter(r => {
      const strike = Number(r.STRIKE ?? r.Strike ?? r.strike ?? 0)
      return strike >= lower && strike <= upper
    })
  }

  const weeklyFiltered = filterBySpot(weekly, spotPrice)
  const monthlyFiltered = filterBySpot(monthly, spotPrice)
  const nextMonthFiltered = filterBySpot(nextMonth, spotPrice)

  // Find major OI changes (big institutional activity threshold: >50,000)
  const findMajorOIChanges = (rows) => {
    const threshold = 50000
    return rows
      .map(r => ({
        strike: r.STRIKE ?? r.Strike ?? r.strike,
        callChange: Number(r.DELTA_CALL_OI ?? 0) || 0,
        putChange: Number(r.DELTA_PUT_OI ?? 0) || 0,
        callOI: Number(r.CALL_OI ?? r.call_oi ?? 0) || 0,
        putOI: Number(r.PUT_OI ?? r.put_oi ?? 0) || 0
      }))
      .filter(r => Math.abs(r.callChange) > threshold || Math.abs(r.putChange) > threshold)
      .sort((a, b) => (Math.abs(b.callChange) + Math.abs(b.putChange)) - (Math.abs(a.callChange) + Math.abs(a.putChange)))
  }

  const wMajor = findMajorOIChanges(weekly)
  const mMajor = findMajorOIChanges(monthly)
  const nMajor = findMajorOIChanges(nextMonth)

  return (
    <div style={{ padding: 20 }}>
      <h2>📊 Option Chain Dashboard</h2>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 12, gap: 16 }}>
        <div style={{ flex: 1 }}>
          <div style={{ marginBottom: 12 }}>
            <span style={{ fontSize: 13, color: '#555' }}>⏱️ Last Data Load: {lastUpdated ? lastUpdated.toLocaleString() : '—'}</span>
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10, fontSize: 12 }}>
            {/* Weekly file info */}
            <div style={{ background: 'linear-gradient(135deg, #e3f2fd 0%, #bbdefb 100%)', padding: 12, borderRadius: 6, border: '2px solid #0066cc' }}>
              <div style={{ fontWeight: 'bold', color: '#0066cc', marginBottom: 6, fontSize: 12 }}>📅 Weekly Expiry</div>
              <div style={{ background: '#fff', padding: '6px 8px', borderRadius: 4, marginBottom: 6, borderLeft: '3px solid #0066cc' }}>
                <div style={{ color: '#0066cc', fontSize: 12, fontWeight: 'bold', wordBreak: 'break-all' }}>
                  📄 {fileMetadata.weekly?.file || '❌ No file loaded'}
                </div>
              </div>
              <div style={{ color: '#666', fontSize: 10, lineHeight: 1.4 }}>
                🕐 {fileMetadata.weekly?.mtimeStr ? new Date(fileMetadata.weekly.mtimeStr).toLocaleString() : 'Never'}
              </div>
            </div>
            
            {/* Monthly file info */}
            <div style={{ background: 'linear-gradient(135deg, #f3e5f5 0%, #e1bee7 100%)', padding: 12, borderRadius: 6, border: '2px solid #9933cc' }}>
              <div style={{ fontWeight: 'bold', color: '#9933cc', marginBottom: 6, fontSize: 12 }}>📅 Monthly Expiry</div>
              <div style={{ background: '#fff', padding: '6px 8px', borderRadius: 4, marginBottom: 6, borderLeft: '3px solid #9933cc' }}>
                <div style={{ color: '#9933cc', fontSize: 12, fontWeight: 'bold', wordBreak: 'break-all' }}>
                  📄 {fileMetadata.monthly?.file || '❌ No file loaded'}
                </div>
              </div>
              <div style={{ color: '#666', fontSize: 10, lineHeight: 1.4 }}>
                🕐 {fileMetadata.monthly?.mtimeStr ? new Date(fileMetadata.monthly.mtimeStr).toLocaleString() : 'Never'}
              </div>
            </div>
            
            {/* Next Month file info */}
            <div style={{ background: 'linear-gradient(135deg, #fce4ec 0%, #f8bbd0 100%)', padding: 12, borderRadius: 6, border: '2px solid #cc0066' }}>
              <div style={{ fontWeight: 'bold', color: '#cc0066', marginBottom: 6, fontSize: 12 }}>📅 Next Month Expiry</div>
              <div style={{ background: '#fff', padding: '6px 8px', borderRadius: 4, marginBottom: 6, borderLeft: '3px solid #cc0066' }}>
                <div style={{ color: '#cc0066', fontSize: 12, fontWeight: 'bold', wordBreak: 'break-all' }}>
                  📄 {fileMetadata.next_month?.file || '❌ No file loaded'}
                </div>
              </div>
              <div style={{ color: '#666', fontSize: 10, lineHeight: 1.4 }}>
                🕐 {fileMetadata.next_month?.mtimeStr ? new Date(fileMetadata.next_month.mtimeStr).toLocaleString() : 'Never'}
              </div>
            </div>
          </div>
        </div>
        <div style={{ display: 'flex', gap: 8, flexDirection: 'column' }}>
          <button
            onClick={handleRefresh}
            disabled={isRefreshing}
            style={{
              padding: '8px 16px',
              background: isRefreshing ? '#999' : '#28a745',
              color: 'white',
              border: 'none',
              borderRadius: 4,
              cursor: isRefreshing ? 'not-allowed' : 'pointer',
              fontSize: 13,
              fontWeight: 'bold',
              whiteSpace: 'nowrap'
            }}
          >
            {isRefreshing ? 'Refreshing…' : '🔄 Refresh Data'}
          </button>

          <button
            onClick={() => window.open('/strike-monitor.html', '_blank', 'width=1200,height=800')}
            style={{
              padding: '8px 16px',
              background: '#ff9800',
              color: 'white',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 'bold',
              whiteSpace: 'nowrap'
            }}
          >
            📊 Strike Monitor
          </button>

          <button
            onClick={() => setShowConfig(!showConfig)}
            style={{
              padding: '8px 16px',
              background: '#6f42c1',
              color: 'white',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 'bold',
              whiteSpace: 'nowrap'
            }}
          >
            {showConfig ? '✓ Hide Config' : '⚙️ API Config'}
          </button>
        </div>
      </div>

      {/* API Configuration Panel */}
      {showConfig && (
        <div style={{ background: '#fff3e0', border: '2px solid #ff9800', borderRadius: 6, padding: 16, marginBottom: 16 }}>
          <h3 style={{ color: '#ff6f00', marginTop: 0 }}>⚙️ API Configuration</h3>
          
          <div style={{ background: '#fff9c4', border: '1px solid #fbc02d', borderRadius: 4, padding: 10, marginBottom: 12, fontSize: 12 }}>
            <strong>📡 Live API Monitoring:</strong> Every 5 minutes, the server checks if APIs are accessible and logs any blocking/rate-limiting.
          </div>

          {/* Weekly URL Config */}
          <div style={{ marginBottom: 16, padding: 12, background: '#fff', border: '1px solid #ddd', borderRadius: 4 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 'bold', marginBottom: 6, color: '#333' }}>📅 Weekly Data URL:</label>
            <input
              type="text"
              value={tempUrls.weekly}
              onChange={(e) => setTempUrls({ ...tempUrls, weekly: e.target.value })}
              placeholder="https://www.nseindia.com/api/option-chain-v3?type=Indices&symbol=NIFTY&expiry=..."
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                fontSize: 12,
                marginBottom: 8,
                boxSizing: 'border-box'
              }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => testApiEndpoint('weekly')}
                style={{
                  padding: '6px 12px',
                  background: '#2196F3',
                  color: 'white',
                  border: 'none',
                  borderRadius: 4,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 'bold'
                }}
              >
                🧪 Test
              </button>
              <span style={{ fontSize: 11, color: '#666' }}>
                {fetchStatus.weekly ? (
                  fetchStatus.weekly.success 
                    ? `✅ OK - ${fetchStatus.weekly.responseTime}ms` 
                    : `❌ ${fetchStatus.weekly.error}`
                ) : 'No test run yet'}
              </span>
            </div>
          </div>

          {/* Monthly URL Config */}
          <div style={{ marginBottom: 16, padding: 12, background: '#fff', border: '1px solid #ddd', borderRadius: 4 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 'bold', marginBottom: 6, color: '#333' }}>📅 Monthly Data URL:</label>
            <input
              type="text"
              value={tempUrls.monthly}
              onChange={(e) => setTempUrls({ ...tempUrls, monthly: e.target.value })}
              placeholder="https://www.nseindia.com/api/option-chain-v3?type=Indices&symbol=NIFTY&expiry=..."
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                fontSize: 12,
                marginBottom: 8,
                boxSizing: 'border-box'
              }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => testApiEndpoint('monthly')}
                style={{
                  padding: '6px 12px',
                  background: '#2196F3',
                  color: 'white',
                  border: 'none',
                  borderRadius: 4,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 'bold'
                }}
              >
                🧪 Test
              </button>
              <span style={{ fontSize: 11, color: '#666' }}>
                {fetchStatus.monthly ? (
                  fetchStatus.monthly.success 
                    ? `✅ OK - ${fetchStatus.monthly.responseTime}ms` 
                    : `❌ ${fetchStatus.monthly.error}`
                ) : 'No test run yet'}
              </span>
            </div>
          </div>

          {/* Next Month URL Config */}
          <div style={{ marginBottom: 16, padding: 12, background: '#fff', border: '1px solid #ddd', borderRadius: 4 }}>
            <label style={{ display: 'block', fontSize: 13, fontWeight: 'bold', marginBottom: 6, color: '#333' }}>📅 Next Month Data URL:</label>
            <input
              type="text"
              value={tempUrls.nextMonth}
              onChange={(e) => setTempUrls({ ...tempUrls, nextMonth: e.target.value })}
              placeholder="https://www.nseindia.com/api/option-chain-v3?type=Indices&symbol=NIFTY&expiry=..."
              style={{
                width: '100%',
                padding: '8px',
                border: '1px solid #ccc',
                borderRadius: '4px',
                fontSize: 12,
                marginBottom: 8,
                boxSizing: 'border-box'
              }}
            />
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => testApiEndpoint('nextMonth')}
                style={{
                  padding: '6px 12px',
                  background: '#2196F3',
                  color: 'white',
                  border: 'none',
                  borderRadius: 4,
                  cursor: 'pointer',
                  fontSize: 11,
                  fontWeight: 'bold'
                }}
              >
                🧪 Test
              </button>
              <span style={{ fontSize: 11, color: '#666' }}>
                {fetchStatus.nextMonth ? (
                  fetchStatus.nextMonth.success 
                    ? `✅ OK - ${fetchStatus.nextMonth.responseTime}ms` 
                    : `❌ ${fetchStatus.nextMonth.error}`
                ) : 'No test run yet'}
              </span>
            </div>
          </div>

          <button
            onClick={saveApiConfig}
            style={{
              padding: '10px 20px',
              background: '#4caf50',
              color: 'white',
              border: 'none',
              borderRadius: 4,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 'bold',
              width: '100%'
            }}
          >
            ✅ Save Configuration
          </button>
        </div>
      )}
      
      <div style={{ background: '#e8f5e9', border: '2px solid #4caf50', borderRadius: 6, padding: 12, marginBottom: 16, fontSize: 12 }}>
        <strong style={{ color: '#2e7d32' }}>✅ Smart Auto-Refresh Enabled:</strong> The dashboard automatically detects and loads the <strong>most recently modified file</strong> from each folder:
        <ul style={{ margin: '8px 0 0 0', paddingLeft: 20, fontSize: 11, lineHeight: 1.6 }}>
          <li>📁 <code style={{ background: '#fff', padding: '2px 6px', borderRadius: 3 }}>/data/weekly_data</code> - Loads newest weekly CSV by file modification date</li>
          <li>📁 <code style={{ background: '#fff', padding: '2px 6px', borderRadius: 3 }}>/data/monthly_data</code> - Loads newest monthly CSV by file modification date</li>
          <li>📁 <code style={{ background: '#fff', padding: '2px 6px', borderRadius: 3 }}>/data/next_month_data</code> - Loads newest next_month CSV by file modification date</li>
          <li>🔍 System checks for new files every <strong>10 seconds</strong> and auto-updates when detected</li>
          <li>⏰ <strong>No need to rename files</strong> — just download and place them in the folder!</li>
        </ul>
      </div>

      <div style={{ background: '#e3f2fd', border: '2px solid #0066cc', borderRadius: 6, padding: 12, marginBottom: 16, fontSize: 12 }}>
        <strong style={{ color: '#0066cc' }}>📊 OI History Tracking Enabled:</strong> Previous OI data is <strong>automatically stored and tracked</strong> in your browser:
        <ul style={{ margin: '8px 0 0 0', paddingLeft: 20, fontSize: 11, lineHeight: 1.6 }}>
          <li>💾 <strong>Previous OI Column:</strong> Shows OI levels from your last data load (NOT current data)</li>
          <li>📈 <strong>Δ (Delta) Calculation:</strong> Current OI − Previous OI = How much traders are buying/selling</li>
          <li>🟢 <strong>Positive Delta:</strong> Traders BUYING more contracts at that strike (accumulating)</li>
          <li>🔴 <strong>Negative Delta:</strong> Traders SELLING contracts at that strike (distributing)</li>
          <li>💡 <strong>First Load:</strong> Previous OI shows as "—" because there's no historical data yet. It will populate after the next update!</li>
          <li>🔄 <strong>Updates Automatically:</strong> Every time data refreshes, historical OI is stored and deltas are recalculated</li>
        </ul>
      </div>

      {showHelp && (
        <section style={{ background: '#e8f4f8', border: '3px solid #0066cc', borderRadius: 8, padding: 20, marginBottom: 20 }}>
          <h3 style={{ color: '#0066cc', marginTop: 0 }}>📖 Complete Guide to Understanding This Dashboard</h3>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            {/* Left column */}
            <div>
              <h4 style={{ borderBottom: '2px solid #0066cc', paddingBottom: 8, color: '#0066cc' }}>1️⃣ WHAT IS THIS DASHBOARD?</h4>
              <p style={{ fontSize: 13, lineHeight: 1.6, margin: '8px 0 0 0' }}>
                This tool tracks <strong>open interest (OI) changes</strong> in NIFTY option contracts across three expiry dates (Weekly, Monthly, Next Month). 
                It helps you identify where <strong>institutional traders (smart money)</strong> are placing their bets.
              </p>

              <h4 style={{ borderBottom: '2px solid #0066cc', paddingBottom: 8, marginTop: 16, color: '#0066cc' }}>2️⃣ SPOT PRICE FILTER</h4>
              <p style={{ fontSize: 13, margin: '8px 0 0 0', lineHeight: 1.6 }}>
                <strong>How it works:</strong>
              </p>
              <ul style={{ fontSize: 13, margin: '6px 0', paddingLeft: 20 }}>
                <li>Enter current NIFTY spot price (e.g., 25690)</li>
                <li>Dashboard auto-rounds to nearest strike (25690 → <strong>25700</strong>)</li>
                <li>Shows ±10 strikes (±500 points) around that level</li>
                <li>Why? Traders focus on strikes nearest to current price</li>
              </ul>
              <p style={{ fontSize: 12, color: '#666', margin: '8px 0 0 0' }}>💡 Example: If spot = 25700, you see strikes from 25200 to 26200</p>

              <h4 style={{ borderBottom: '2px solid #0066cc', paddingBottom: 8, marginTop: 16, color: '#0066cc' }}>3️⃣ MARKET SENTIMENT CARDS</h4>
              <p style={{ fontSize: 13, margin: '8px 0 0 0', lineHeight: 1.6 }}>
                Shows overall market bias for each expiry:
              </p>
              <ul style={{ fontSize: 13, margin: '6px 0', paddingLeft: 20 }}>
                <li>🔴 <strong>BEARISH</strong> = More Put OI than Call OI (expect downside)</li>
                <li>🟢 <strong>BULLISH</strong> = More Call OI than Put OI (expect upside)</li>
                <li>⚪ <strong>NEUTRAL</strong> = Balanced between Calls and Puts</li>
              </ul>
              <p style={{ fontSize: 12, color: '#666', margin: '8px 0 0 0' }}>Score ranges from -1 (pure bearish) to +1 (pure bullish)</p>
            </div>

            {/* Right column */}
            <div>
              <h4 style={{ borderBottom: '2px solid #0066cc', paddingBottom: 8, color: '#0066cc' }}>4️⃣ OPTION CHAIN TABLE COLUMNS</h4>
              <table style={{ width: '100%', fontSize: 12, borderCollapse: 'collapse', marginTop: 8 }}>
                <tbody>
                  <tr style={{ borderBottom: '1px solid #ccc' }}>
                    <td style={{ padding: '8px 6px', fontWeight: 'bold', background: '#f0f8ff', borderRadius: '4px 0 0 0' }}>Strike</td>
                    <td style={{ padding: '8px 6px' }}>Option price level (50 point intervals)</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #ccc' }}>
                    <td style={{ padding: '8px 6px', fontWeight: 'bold', background: '#f0f8ff' }}>Call OI</td>
                    <td style={{ padding: '8px 6px' }}>Current number of Call contracts outstanding</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #ccc' }}>
                    <td style={{ padding: '8px 6px', fontWeight: 'bold', background: '#f0f8ff' }}>Prev Call</td>
                    <td style={{ padding: '8px 6px', color: '#666' }}>Previous Call OI (from last data snapshot)</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #ccc' }}>
                    <td style={{ padding: '8px 6px', fontWeight: 'bold', background: '#ffe8e8', color: '#d9534f' }}>Δ Call*</td>
                    <td style={{ padding: '8px 6px' }}><span style={{ color: '#28a745' }}>🟢 Green/+ = Traders BUYING calls</span><br /><span style={{ color: '#dc3545' }}>🔴 Red/− = Traders SELLING calls</span></td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #ccc' }}>
                    <td style={{ padding: '8px 6px', fontWeight: 'bold', background: '#f0f8ff' }}>Put OI</td>
                    <td style={{ padding: '8px 6px' }}>Current Put contracts (downside bets)</td>
                  </tr>
                  <tr style={{ borderBottom: '1px solid #ccc' }}>
                    <td style={{ padding: '8px 6px', fontWeight: 'bold', background: '#f0f8ff' }}>Prev Put</td>
                    <td style={{ padding: '8px 6px', color: '#666' }}>Previous Put OI</td>
                  </tr>
                  <tr>
                    <td style={{ padding: '8px 6px', fontWeight: 'bold', background: '#ffe8e8', color: '#d9534f', borderRadius: '0 0 0 4px' }}>Δ Put*</td>
                    <td style={{ padding: '8px 6px' }}><span style={{ color: '#28a745' }}>🟢 Green/+ = Traders BUYING puts</span><br /><span style={{ color: '#dc3545' }}>🔴 Red/− = Traders SELLING puts</span></td>
                  </tr>
                </tbody>
              </table>
              <p style={{ fontSize: 11, color: '#999', marginTop: 8, margin: '8px 0 0 0' }}>*Δ = Delta (change) = Current OI − Previous OI</p>

              <h4 style={{ borderBottom: '2px solid #0066cc', paddingBottom: 8, marginTop: 16, color: '#0066cc' }}>5️⃣ OI CHART</h4>
              <p style={{ fontSize: 13, margin: '8px 0 0 0', lineHeight: 1.6 }}>
                Bar chart showing the <strong>40 most active strikes</strong> (by total OI volume). 
                Spots with tall bars = heavy institutional activity.
              </p>

              <h4 style={{ borderBottom: '2px solid #0066cc', paddingBottom: 8, marginTop: 16, color: '#0066cc' }}>6️⃣ SMART MONEY SIGNALS</h4>
              <p style={{ fontSize: 13, margin: '8px 0 0 0', lineHeight: 1.6 }}>
                <strong>Top 5 OI changes per expiry type.</strong> Identifies where professionals are accumulating/distributing.
              </p>
              <ul style={{ fontSize: 12, margin: '6px 0', paddingLeft: 20 }}>
                <li>📈 <strong>Buying Calls</strong> = Bullish (expect UP)</li>
                <li>📉 <strong>Selling Calls</strong> = Bearish (expect DOWN)</li>
                <li>📈 <strong>Buying Puts</strong> = Bearish (expect DOWN or hedging)</li>
                <li>📉 <strong>Selling Puts</strong> = Bullish (expect UP or collecting premium)</li>
              </ul>
            </div>
          </div>

          <div style={{ marginTop: 20, padding: 16, background: '#fff9e6', borderLeft: '4px solid #ff9800', borderRadius: 4 }}>
            <strong style={{ fontSize: 14 }}>⚡ HOW TO USE THIS EFFECTIVELY:</strong>
            <ol style={{ fontSize: 13, margin: '12px 0 0 0', paddingLeft: 20, lineHeight: 1.8 }}>
              <li><strong>Set your spot price</strong> using the input box at the top. Dashboard updates automatically.</li>
              <li><strong>Look at Market Sentiment cards</strong> — BULLISH or BEARISH overall? (Helpful for directional bias)</li>
              <li><strong>Check OI Chart</strong> — Where are the concentration zones? (High bars = support/resistance)</li>
              <li><strong>Examine Option Chain Table</strong> — Spot the biggest positive Δ values. These are BUYING zones.</li>
              <li><strong>Read Smart Money Signals</strong> — Find which strikes have the largest OI changes. Follow the big trades.</li>
              <li><strong>Compare all 3 expiries</strong> — If Weekly AND Monthly both show buying at same strike = STRONG signal.</li>
              <li><strong>Note the time</strong> — Data refreshes every 5 minutes. Watch for new buying/selling activity.</li>
              <li><strong>Track over time</strong> — Previous OI column shows what happened since last update. Δ shows the change.</li>
            </ol>
          </div>

          <div style={{ marginTop: 20, padding: 16, background: '#e8f8e8', borderLeft: '4px solid #28a745', borderRadius: 4 }}>
            <strong style={{ fontSize: 14 }}>✅ EXAMPLE INTERPRETATION:</strong>
            <p style={{ fontSize: 13, margin: '12px 0 0 0', lineHeight: 1.8 }}>
              <strong>Spot: 25700 | Weekly Call at 25700: Call OI = 100,000 | Prev = 80,000 | Δ = +20,000 🟢</strong>
              <br />
              Reading: Traders just bought 20,000 call contracts at this strike. This is a <strong>strong bullish signal</strong> — they expect price to go UP past 25700.
            </p>
          </div>
        </section>
      )}


      <section style={{ marginTop: 16, marginBottom: 20, background: '#f9f9f9', padding: 16, borderRadius: 8, border: '2px solid #007bff' }}>
        <h4 style={{ marginTop: 0, color: '#007bff' }}>📍 Current Spot Price Filter</h4>
        <p style={{ fontSize: 13, color: '#555', margin: '0 0 12px 0' }}>
          Enter the current NIFTY spot price to filter the option chain table. Dashboard shows strikes ±10 from your spot (500 point range).
        </p>
        <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
          <input
            type="number"
            value={spotPrice}
            onChange={(e) => setSpotPrice(Number(e.target.value) || 0)}
            style={{ padding: '10px 12px', borderRadius: 4, border: '2px solid #007bff', width: 160, fontSize: 14 }}
            placeholder="e.g. 25000"
          />
          <div style={{ fontSize: 13, color: '#333', lineHeight: 1.6 }}>
            <div><strong>Rounded to: {Math.round(spotPrice / 50) * 50}</strong> (nearest 50-point strike)</div>
            <div style={{ color: '#666', marginTop: 4 }}>
              Showing strikes: <strong>{Math.round(spotPrice / 50) * 50 - 500}</strong> to <strong>{Math.round(spotPrice / 50) * 50 + 500}</strong>
            </div>
          </div>
        </div>
      </section>
      <section style={{ marginTop: 20 }}>
        <h3>📊 Market Sentiment Analysis</h3>
        <p style={{ fontSize: 13, color: '#666', margin: '0 0 12px 0' }}>
          <strong>Sentiment Overview</strong> - Shows Call vs Put OI | <strong>Overall Signal</strong> - Comprehensive analysis of multiple factors
        </p>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
          {/* Weekly */}
          <div style={{ border: '2px solid #0066cc', padding: 14, borderRadius: 8, background: '#e3f2fd' }}>
            <h4 style={{ marginTop: 0, marginBottom: 6, color: '#0066cc' }}>📅 Weekly Expiry</h4>
            
            {/* Basic Sentiment */}
            <div style={{ paddingBottom: 12, borderBottom: '1px solid #90caf9' }}>
              <div style={{ fontSize: 14, fontWeight: 'bold', marginBottom: 4, color: wview.view === 'bullish' ? '#28a745' : wview.view === 'bearish' ? '#dc3545' : '#6c757d' }}>
                Sentiment: {wview.view.toUpperCase()} {wview.view === 'bullish' ? '📈' : wview.view === 'bearish' ? '📉' : '➡️'}
              </div>
              <div style={{ fontSize: 11, color: '#555' }}>
                Call: <strong>{wsum.callOI.toLocaleString()}</strong> | Put: <strong>{wsum.putOI.toLocaleString()}</strong>
              </div>
            </div>

            {/* Overall Signal */}
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 'bold', marginBottom: 4, color: wSignal.signal === 'bullish' ? '#28a745' : wSignal.signal === 'bearish' ? '#dc3545' : '#6c757d' }}>
                🎯 Overall: {wSignal.signal.toUpperCase()} ({wSignal.strength}%)
              </div>
              <div style={{ fontSize: 10, color: '#666', lineHeight: 1.4 }}>
                {wSignal.factors.map((f, i) => <div key={i}>• {f}</div>)}
              </div>
            </div>
          </div>

          {/* Monthly */}
          <div style={{ border: '2px solid #9933cc', padding: 14, borderRadius: 8, background: '#f3e5f5' }}>
            <h4 style={{ marginTop: 0, marginBottom: 6, color: '#9933cc' }}>📅 Monthly Expiry</h4>
            
            {/* Basic Sentiment */}
            <div style={{ paddingBottom: 12, borderBottom: '1px solid #ce93d8' }}>
              <div style={{ fontSize: 14, fontWeight: 'bold', marginBottom: 4, color: mview.view === 'bullish' ? '#28a745' : mview.view === 'bearish' ? '#dc3545' : '#6c757d' }}>
                Sentiment: {mview.view.toUpperCase()} {mview.view === 'bullish' ? '📈' : mview.view === 'bearish' ? '📉' : '➡️'}
              </div>
              <div style={{ fontSize: 11, color: '#555' }}>
                Call: <strong>{msum.callOI.toLocaleString()}</strong> | Put: <strong>{msum.putOI.toLocaleString()}</strong>
              </div>
            </div>

            {/* Overall Signal */}
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 'bold', marginBottom: 4, color: mSignal.signal === 'bullish' ? '#28a745' : mSignal.signal === 'bearish' ? '#dc3545' : '#6c757d' }}>
                🎯 Overall: {mSignal.signal.toUpperCase()} ({mSignal.strength}%)
              </div>
              <div style={{ fontSize: 10, color: '#666', lineHeight: 1.4 }}>
                {mSignal.factors.map((f, i) => <div key={i}>• {f}</div>)}
              </div>
            </div>
          </div>

          {/* Next Month */}
          <div style={{ border: '2px solid #cc0066', padding: 14, borderRadius: 8, background: '#fce4ec' }}>
            <h4 style={{ marginTop: 0, marginBottom: 6, color: '#cc0066' }}>📅 Next Month Expiry</h4>
            
            {/* Basic Sentiment */}
            <div style={{ paddingBottom: 12, borderBottom: '1px solid #f48fb1' }}>
              <div style={{ fontSize: 14, fontWeight: 'bold', marginBottom: 4, color: nview.view === 'bullish' ? '#28a745' : nview.view === 'bearish' ? '#dc3545' : '#6c757d' }}>
                Sentiment: {nview.view.toUpperCase()} {nview.view === 'bullish' ? '📈' : nview.view === 'bearish' ? '📉' : '➡️'}
              </div>
              <div style={{ fontSize: 11, color: '#555' }}>
                Call: <strong>{nsum.callOI.toLocaleString()}</strong> | Put: <strong>{nsum.putOI.toLocaleString()}</strong>
              </div>
            </div>

            {/* Overall Signal */}
            <div style={{ marginTop: 10 }}>
              <div style={{ fontSize: 12, fontWeight: 'bold', marginBottom: 4, color: nSignal.signal === 'bullish' ? '#28a745' : nSignal.signal === 'bearish' ? '#dc3545' : '#6c757d' }}>
                🎯 Overall: {nSignal.signal.toUpperCase()} ({nSignal.strength}%)
              </div>
              <div style={{ fontSize: 10, color: '#666', lineHeight: 1.4 }}>
                {nSignal.factors.map((f, i) => <div key={i}>• {f}</div>)}
              </div>
            </div>
          </div>
        </div>

        {/* Signal Legend */}
        <div style={{ marginTop: 16, padding: 12, background: '#f5f5f5', borderRadius: 6, fontSize: 11 }}>
          <strong>Signal Factors:</strong>
          <ul style={{ margin: '6px 0 0 0', paddingLeft: 18, lineHeight: 1.6 }}>
            <li><strong>Call/Put Ratio:</strong> If Calls {'>'} 1.2x Puts (bullish), Puts {'>'} 1.2x Calls (bearish)</li>
            <li><strong>Delta Activity:</strong> % of strikes with buying vs selling OI changes</li>
            <li><strong>Net OI Flow:</strong> Total Call Delta - Put Delta (positive = bullish, negative = bearish)</li>
          </ul>
        </div>
      </section>

      <section style={{ marginTop: 20 }}>
        <h3>📈 Open Interest Concentration Chart</h3>
        <p style={{ fontSize: 13, color: '#666', margin: '0 0 12px 0' }}>
          Bar chart showing the <strong>40 most active strikes</strong> ranked by total Open Interest (Call OI + Put OI). This reveals where institutional traders have concentrated their positions.
        </p>

        {/* Detailed explanation section */}
        <div style={{ background: '#f5f5f5', border: '2px solid #666', borderRadius: 8, padding: 16, marginBottom: 16 }}>
          <h4 style={{ marginTop: 0, color: '#333' }}>🎯 What This Chart Tells You:</h4>
          
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
            {/* Left column */}
            <div>
              <h5 style={{ color: '#0066cc', marginTop: 0 }}>📊 Height of Each Bar (Y-Axis)</h5>
              <p style={{ fontSize: 12, lineHeight: 1.6, margin: '8px 0' }}>
                <strong>What it means:</strong> Total number of open contracts (Call OI + Put OI) at that strike price.
              </p>
              <ul style={{ fontSize: 12, margin: '8px 0', paddingLeft: 20, lineHeight: 1.6 }}>
                <li><strong>Very tall bars</strong> (📐 High value) = Thousands of contracts here = Major institutional zones</li>
                <li><strong>Medium bars</strong> = Moderate activity = Secondary support/resistance</li>
                <li><strong>Short bars</strong> = Low activity = Traders aren't interested in these prices yet</li>
              </ul>

              <h5 style={{ color: '#0066cc', marginTop: 16 }}>💡 What Tall Bars Mean</h5>
              <p style={{ fontSize: 12, lineHeight: 1.6, margin: '8px 0' }}>
                When a bar is very tall, it signals that <strong>many traders have taken positions at that strike</strong>. These levels often act as:
              </p>
              <ul style={{ fontSize: 12, margin: '8px 0', paddingLeft: 20, lineHeight: 1.6 }}>
                <li>🏗️ <strong>Support levels</strong> (traders expect price to bounce here)</li>
                <li>⛔ <strong>Resistance levels</strong> (traders expect price to struggle here)</li>
                <li>💰 <strong>Profit-taking zones</strong> (where traders close positions for gains)</li>
              </ul>
            </div>

            {/* Right column */}
            <div>
              <h5 style={{ color: '#0066cc', marginTop: 0 }}>📍 Strike Prices (X-Axis)</h5>
              <p style={{ fontSize: 12, lineHeight: 1.6, margin: '8px 0' }}>
                <strong>What it means:</strong> The option strike prices, arranged from left to right (lowest to highest).
              </p>
              <div style={{ background: '#fff9e6', padding: 10, borderRadius: 4, margin: '12px 0' }}>
                <strong style={{ fontSize: 11 }}>Example Reading:</strong>
                <div style={{ fontSize: 11, marginTop: 6, lineHeight: 1.6 }}>
                  If your spot price is <strong>25,700</strong> and you see:
                  <ul style={{ margin: '6px 0', paddingLeft: 16 }}>
                    <li>📈 Tall bar at <strong>25,700</strong> = ATM (At The Money) zone — traders are very active here</li>
                    <li>📈 Tall bar at <strong>25,850</strong> = Upside target — bullish traders betting price goes HERE</li>
                    <li>📈 Tall bar at <strong>25,550</strong> = Downside target — bearish traders betting price goes HERE</li>
                  </ul>
                </div>
              </div>

              <h5 style={{ color: '#0066cc', marginTop: 16 }}>🔥 How To Trade This</h5>
              <ul style={{ fontSize: 12, margin: '8px 0', paddingLeft: 20, lineHeight: 1.6 }}>
                <li>🚀 <strong>Breakouts:</strong> When price breaks above a tall bar, next tall bar becomes new target</li>
                <li>🛑 <strong>Bounces:</strong> When price approaches a tall bar from above, expect bounce DOWN</li>
                <li>💎 <strong>Key Levels:</strong> Tall bars near current price = Support/Resistance — don't ignore them!</li>
                <li>📊 <strong>Volume Clusters:</strong> Multiple tall bars close together = Strong zone, hard to break through</li>
              </ul>
            </div>
          </div>

          <div style={{ background: '#fff', padding: 12, borderRadius: 4, marginTop: 12, borderLeft: '4px solid #ff9800' }}>
            <strong style={{ fontSize: 12, color: '#ff6600' }}>⚠️ Pro Tip:</strong>
            <p style={{ fontSize: 11, margin: '6px 0 0 0', lineHeight: 1.6 }}>
              The <strong>3-4 tallest bars</strong> in the chart are critical — these are where <strong>smart money</strong> is concentrated. Price tends to move between these high-activity zones. Watch them closely!
            </p>
          </div>
        </div>

        <OIChart data={wChart} />
      </section>

      <section style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>📋 Weekly Option Chain</h3>
          <div style={{ background: '#e3f2fd', border: '1px solid #0066cc', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 'bold', color: '#0066cc' }}>
            📄 {fileMetadata.weekly?.file || 'No file loaded'}
          </div>
        </div>
        <p style={{ fontSize: 13, color: '#666', margin: '0 0 8px 0' }}>
          <strong>Shortest expiry, most active.</strong> Shows strikes ±10 from your spot price (±500 points). Follow Δ Call and Δ Put columns — green = buying (bullish), red = selling (bearish).
        </p>
        <OptionChainSheet title="Weekly" rows={weeklyFiltered.slice(0,200)} />
      </section>

      <section style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>📋 Monthly Option Chain</h3>
          <div style={{ background: '#f3e5f5', border: '1px solid #9933cc', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 'bold', color: '#9933cc' }}>
            📄 {fileMetadata.monthly?.file || 'No file loaded'}
          </div>
        </div>
        <p style={{ fontSize: 13, color: '#666', margin: '0 0 8px 0' }}>
          <strong>Medium-term view.</strong> Shows structural OI positioning for traders with longer holding periods. Look for consistent buying/selling across multiple updates.
        </p>
        <OptionChainSheet title="Monthly" rows={monthlyFiltered.slice(0,200)} />
      </section>

      <section style={{ marginTop: 20 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <h3 style={{ margin: 0 }}>📋 Next Month Option Chain</h3>
          <div style={{ background: '#fce4ec', border: '1px solid #cc0066', padding: '4px 10px', borderRadius: 20, fontSize: 11, fontWeight: 'bold', color: '#cc0066' }}>
            📄 {fileMetadata.next_month?.file || 'No file loaded'}
          </div>
        </div>
        <p style={{ fontSize: 13, color: '#666', margin: '0 0 8px 0' }}>
          <strong>Longest-dated expiry, structural view.</strong> Shows far-dated positions and major hedges. Useful for understanding long-term smart money plans.
        </p>
        <OptionChainSheet title="Next Month" rows={nextMonthFiltered.slice(0,200)} />
      </section>

      <section style={{ marginTop: 20 }}>
        <h3>🎯 Smart Money Signals (Biggest OI Changes)</h3>
        <p style={{ fontSize: 13, color: '#666', margin: '0 0 12px 0' }}>
          <strong>Top 5 OI movements per expiry/type.</strong> Shows where institutional traders are most active. Compare Calls (left) vs Puts (right) for same expiry = easy comparison.
        </p>

        {/* Weekly Expiry */}
        <div style={{ marginBottom: 16 }}>
          <h4 style={{ color: '#0066cc', marginBottom: 10 }}>📅 Weekly Expiry</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {/* Weekly Calls */}
            <div style={{ border: '1px solid #ddd', padding: 12, borderRadius: 6, background: '#fafafa' }}>
              <strong>📈 Call Signals (Upside Bets)</strong>
              <ol style={{ marginTop: 8, marginBottom: 0, paddingLeft: 20, fontSize: 13 }}>
                {wTopCallChanges.slice(0, 5).map((c, i) => {
                  const isPositive = c.change > 0
                  const action = isPositive ? 'Buying (BULLISH ↑)' : 'Selling (BEARISH ↓)'
                  return (
                    <li key={i} style={{ marginBottom: 8, lineHeight: 1.4 }}>
                      <strong>Strike {c.strike}: {Math.abs(c.change).toLocaleString()}</strong>
                      <br />
                      <span style={{ color: isPositive ? '#28a745' : '#dc3545', fontSize: 12 }}>📊 {action}</span>
                    </li>
                  )
                })}
              </ol>
              {wTopCallChanges.length === 0 && <div style={{ color: '#999', fontSize: 12, marginTop: 6 }}>No changes</div>}
            </div>

            {/* Weekly Puts */}
            <div style={{ border: '1px solid #ddd', padding: 12, borderRadius: 6, background: '#fafafa' }}>
              <strong>📉 Put Signals (Downside Bets)</strong>
              <ol style={{ marginTop: 8, marginBottom: 0, paddingLeft: 20, fontSize: 13 }}>
                {wTopPutChanges.slice(0, 5).map((c, i) => {
                  const isPositive = c.change > 0
                  const action = isPositive ? 'Buying (BEARISH ↓)' : 'Selling (BULLISH ↑)'
                  return (
                    <li key={i} style={{ marginBottom: 8, lineHeight: 1.4 }}>
                      <strong>Strike {c.strike}: {Math.abs(c.change).toLocaleString()}</strong>
                      <br />
                      <span style={{ color: isPositive ? '#28a745' : '#dc3545', fontSize: 12 }}>📊 {action}</span>
                    </li>
                  )
                })}
              </ol>
              {wTopPutChanges.length === 0 && <div style={{ color: '#999', fontSize: 12, marginTop: 6 }}>No changes</div>}
            </div>
          </div>
        </div>

        {/* Monthly Expiry */}
        <div style={{ marginBottom: 16 }}>
          <h4 style={{ color: '#0066cc', marginBottom: 10 }}>📅 Monthly Expiry</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {/* Monthly Calls */}
            <div style={{ border: '1px solid #ddd', padding: 12, borderRadius: 6, background: '#fafafa' }}>
              <strong>📈 Call Signals (Upside Bets)</strong>
              <ol style={{ marginTop: 8, marginBottom: 0, paddingLeft: 20, fontSize: 13 }}>
                {mTopCallChanges.slice(0, 5).map((c, i) => {
                  const isPositive = c.change > 0
                  const action = isPositive ? 'Buying (BULLISH ↑)' : 'Selling (BEARISH ↓)'
                  return (
                    <li key={i} style={{ marginBottom: 8, lineHeight: 1.4 }}>
                      <strong>Strike {c.strike}: {Math.abs(c.change).toLocaleString()}</strong>
                      <br />
                      <span style={{ color: isPositive ? '#28a745' : '#dc3545', fontSize: 12 }}>📊 {action}</span>
                    </li>
                  )
                })}
              </ol>
              {mTopCallChanges.length === 0 && <div style={{ color: '#999', fontSize: 12, marginTop: 6 }}>No changes</div>}
            </div>

            {/* Monthly Puts */}
            <div style={{ border: '1px solid #ddd', padding: 12, borderRadius: 6, background: '#fafafa' }}>
              <strong>📉 Put Signals (Downside Bets)</strong>
              <ol style={{ marginTop: 8, marginBottom: 0, paddingLeft: 20, fontSize: 13 }}>
                {mTopPutChanges.slice(0, 5).map((c, i) => {
                  const isPositive = c.change > 0
                  const action = isPositive ? 'Buying (BEARISH ↓)' : 'Selling (BULLISH ↑)'
                  return (
                    <li key={i} style={{ marginBottom: 8, lineHeight: 1.4 }}>
                      <strong>Strike {c.strike}: {Math.abs(c.change).toLocaleString()}</strong>
                      <br />
                      <span style={{ color: isPositive ? '#28a745' : '#dc3545', fontSize: 12 }}>📊 {action}</span>
                    </li>
                  )
                })}
              </ol>
              {mTopPutChanges.length === 0 && <div style={{ color: '#999', fontSize: 12, marginTop: 6 }}>No changes</div>}
            </div>
          </div>
        </div>

        {/* Next Month Expiry */}
        <div style={{ marginBottom: 16 }}>
          <h4 style={{ color: '#0066cc', marginBottom: 10 }}>📅 Next Month Expiry</h4>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            {/* Next Month Calls */}
            <div style={{ border: '1px solid #ddd', padding: 12, borderRadius: 6, background: '#fafafa' }}>
              <strong>📈 Call Signals (Upside Bets)</strong>
              <ol style={{ marginTop: 8, marginBottom: 0, paddingLeft: 20, fontSize: 13 }}>
                {nTopCallChanges.slice(0, 5).map((c, i) => {
                  const isPositive = c.change > 0
                  const action = isPositive ? 'Buying (BULLISH ↑)' : 'Selling (BEARISH ↓)'
                  return (
                    <li key={i} style={{ marginBottom: 8, lineHeight: 1.4 }}>
                      <strong>Strike {c.strike}: {Math.abs(c.change).toLocaleString()}</strong>
                      <br />
                      <span style={{ color: isPositive ? '#28a745' : '#dc3545', fontSize: 12 }}>📊 {action}</span>
                    </li>
                  )
                })}
              </ol>
              {nTopCallChanges.length === 0 && <div style={{ color: '#999', fontSize: 12, marginTop: 6 }}>No changes</div>}
            </div>

            {/* Next Month Puts */}
            <div style={{ border: '1px solid #ddd', padding: 12, borderRadius: 6, background: '#fafafa' }}>
              <strong>📉 Put Signals (Downside Bets)</strong>
              <ol style={{ marginTop: 8, marginBottom: 0, paddingLeft: 20, fontSize: 13 }}>
                {nTopPutChanges.slice(0, 5).map((c, i) => {
                  const isPositive = c.change > 0
                  const action = isPositive ? 'Buying (BEARISH ↓)' : 'Selling (BULLISH ↑)'
                  return (
                    <li key={i} style={{ marginBottom: 8, lineHeight: 1.4 }}>
                      <strong>Strike {c.strike}: {Math.abs(c.change).toLocaleString()}</strong>
                      <br />
                      <span style={{ color: isPositive ? '#28a745' : '#dc3545', fontSize: 12 }}>📊 {action}</span>
                    </li>
                  )
                })}
              </ol>
              {nTopPutChanges.length === 0 && <div style={{ color: '#999', fontSize: 12, marginTop: 6 }}>No changes</div>}
            </div>
          </div>
        </div>

        <div style={{ marginTop: 16, padding: 12, background: '#f0f8ff', borderLeft: '4px solid #0066cc', borderRadius: 4 }}>
          <strong style={{ fontSize: 13 }}>💡 How to Interpret Signals:</strong>
          <ul style={{ fontSize: 12, margin: '8px 0 0 0', paddingLeft: 20, lineHeight: 1.6 }}>
            <li><strong style={{ color: '#28a745' }}>📈 Buying Calls</strong> = Traders expect price to go UP at this strike</li>
            <li><strong style={{ color: '#dc3545' }}>📉 Selling Calls</strong> = Traders expect price to stay BELOW this strike (taking profit)</li>
            <li><strong style={{ color: '#28a745' }}>📈 Buying Puts</strong> = Traders expect price to go DOWN or buying insurance</li>
            <li><strong style={{ color: '#dc3545' }}>📉 Selling Puts</strong> = Traders expect price to stay ABOVE this strike (support)</li>
            <li><strong style={{ color: '#ff6600' }}>📊 Match signals across expiries</strong> = If Weekly + Monthly both show buying at same strike = VERY strong signal</li>
          </ul>
        </div>
      </section>

      <section style={{ marginTop: 20 }}>
        <h3>🚨 Major OI Events (Huge Moves {'>'} 50,000 Contracts)</h3>
        <p style={{ fontSize: 13, color: '#666', margin: '0 0 12px 0' }}>
          <strong>Significant institutional activity detected!</strong> These are strikes where major OI changes occurred ({'>'}50,000 contracts). Someone is either writing (creating/selling) or accumulating (buying) heavily at these prices. 🔥
        </p>

        {/* Weekly Major Events */}
        {wMajor.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <h4 style={{ color: '#ff6600', marginBottom: 10 }}>📅 Weekly Major Events</h4>
            <div style={{ border: '2px solid #ff9800', padding: 12, borderRadius: 6, background: '#fff8f0' }}>
              {wMajor.map((m, i) => (
                <div key={i} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: i < wMajor.length - 1 ? '1px solid #ffe0cc' : 'none' }}>
                  <div style={{ fontSize: 14, fontWeight: 'bold', color: '#d9534f', marginBottom: 4 }}>
                    Strike {m.strike}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    {/* Call Side */}
                    {Math.abs(m.callChange) > 50000 && (
                      <div style={{ background: '#fff', padding: 8, borderRadius: 4, border: '1px solid #ffcc99' }}>
                        <div style={{ fontSize: 12, fontWeight: 'bold', color: '#0066cc', marginBottom: 4 }}>
                          📞 CALLS (OI: {m.callOI.toLocaleString()})
                        </div>
                        <div style={{ fontSize: 12 }}>
                          <div style={{ color: m.callChange > 0 ? '#28a745' : '#dc3545', fontWeight: 'bold' }}>
                            {m.callChange > 0 ? '📝 WRITER CREATING ' : '🔥 ACCUMULATOR BUYING '}
                            {Math.abs(m.callChange).toLocaleString()} contracts
                          </div>
                          <div style={{ color: m.callChange > 0 ? '#28a745' : '#dc3545', fontSize: 11, marginTop: 4 }}>
                            {m.callChange > 0 
                              ? '⚠️ Sellers creating new short positions → Supply at this level' 
                              : '💪 Buyers accumulating → Support from buying'}
                          </div>
                        </div>
                      </div>
                    )}
                    {/* Put Side */}
                    {Math.abs(m.putChange) > 50000 && (
                      <div style={{ background: '#fff', padding: 8, borderRadius: 4, border: '1px solid #ffcc99' }}>
                        <div style={{ fontSize: 12, fontWeight: 'bold', color: '#0066cc', marginBottom: 4 }}>
                          📱 PUTS (OI: {m.putOI.toLocaleString()})
                        </div>
                        <div style={{ fontSize: 12 }}>
                          <div style={{ color: m.putChange > 0 ? '#28a745' : '#dc3545', fontWeight: 'bold' }}>
                            {m.putChange > 0 ? '📝 WRITER CREATING ' : '🔥 ACCUMULATOR BUYING '}
                            {Math.abs(m.putChange).toLocaleString()} contracts
                          </div>
                          <div style={{ color: m.putChange > 0 ? '#28a745' : '#dc3545', fontSize: 11, marginTop: 4 }}>
                            {m.putChange > 0 
                              ? '⚠️ Sellers creating new short puts → floor building' 
                              : '💪 Buyers buying protective puts → downside hedge'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Monthly Major Events */}
        {mMajor.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <h4 style={{ color: '#ff6600', marginBottom: 10 }}>📅 Monthly Major Events</h4>
            <div style={{ border: '2px solid #ff9800', padding: 12, borderRadius: 6, background: '#fff8f0' }}>
              {mMajor.map((m, i) => (
                <div key={i} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: i < mMajor.length - 1 ? '1px solid #ffe0cc' : 'none' }}>
                  <div style={{ fontSize: 14, fontWeight: 'bold', color: '#d9534f', marginBottom: 4 }}>
                    Strike {m.strike}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    {/* Call Side */}
                    {Math.abs(m.callChange) > 50000 && (
                      <div style={{ background: '#fff', padding: 8, borderRadius: 4, border: '1px solid #ffcc99' }}>
                        <div style={{ fontSize: 12, fontWeight: 'bold', color: '#0066cc', marginBottom: 4 }}>
                          📞 CALLS (OI: {m.callOI.toLocaleString()})
                        </div>
                        <div style={{ fontSize: 12 }}>
                          <div style={{ color: m.callChange > 0 ? '#28a745' : '#dc3545', fontWeight: 'bold' }}>
                            {m.callChange > 0 ? '📝 WRITER CREATING ' : '🔥 ACCUMULATOR BUYING '}
                            {Math.abs(m.callChange).toLocaleString()} contracts
                          </div>
                          <div style={{ color: m.callChange > 0 ? '#28a745' : '#dc3545', fontSize: 11, marginTop: 4 }}>
                            {m.callChange > 0 
                              ? '⚠️ Sellers creating new short positions → Supply at this level' 
                              : '💪 Buyers accumulating → Support from buying'}
                          </div>
                        </div>
                      </div>
                    )}
                    {/* Put Side */}
                    {Math.abs(m.putChange) > 50000 && (
                      <div style={{ background: '#fff', padding: 8, borderRadius: 4, border: '1px solid #ffcc99' }}>
                        <div style={{ fontSize: 12, fontWeight: 'bold', color: '#0066cc', marginBottom: 4 }}>
                          📱 PUTS (OI: {m.putOI.toLocaleString()})
                        </div>
                        <div style={{ fontSize: 12 }}>
                          <div style={{ color: m.putChange > 0 ? '#28a745' : '#dc3545', fontWeight: 'bold' }}>
                            {m.putChange > 0 ? '📝 WRITER CREATING ' : '🔥 ACCUMULATOR BUYING '}
                            {Math.abs(m.putChange).toLocaleString()} contracts
                          </div>
                          <div style={{ color: m.putChange > 0 ? '#28a745' : '#dc3545', fontSize: 11, marginTop: 4 }}>
                            {m.putChange > 0 
                              ? '⚠️ Sellers creating new short puts → floor building' 
                              : '💪 Buyers buying protective puts → downside hedge'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Next Month Major Events */}
        {nMajor.length > 0 && (
          <div style={{ marginBottom: 16 }}>
            <h4 style={{ color: '#ff6600', marginBottom: 10 }}>📅 Next Month Major Events</h4>
            <div style={{ border: '2px solid #ff9800', padding: 12, borderRadius: 6, background: '#fff8f0' }}>
              {nMajor.map((m, i) => (
                <div key={i} style={{ marginBottom: 12, paddingBottom: 12, borderBottom: i < nMajor.length - 1 ? '1px solid #ffe0cc' : 'none' }}>
                  <div style={{ fontSize: 14, fontWeight: 'bold', color: '#d9534f', marginBottom: 4 }}>
                    Strike {m.strike}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                    {/* Call Side */}
                    {Math.abs(m.callChange) > 50000 && (
                      <div style={{ background: '#fff', padding: 8, borderRadius: 4, border: '1px solid #ffcc99' }}>
                        <div style={{ fontSize: 12, fontWeight: 'bold', color: '#0066cc', marginBottom: 4 }}>
                          📞 CALLS (OI: {m.callOI.toLocaleString()})
                        </div>
                        <div style={{ fontSize: 12 }}>
                          <div style={{ color: m.callChange > 0 ? '#28a745' : '#dc3545', fontWeight: 'bold' }}>
                            {m.callChange > 0 ? '📝 WRITER CREATING ' : '🔥 ACCUMULATOR BUYING '}
                            {Math.abs(m.callChange).toLocaleString()} contracts
                          </div>
                          <div style={{ color: m.callChange > 0 ? '#28a745' : '#dc3545', fontSize: 11, marginTop: 4 }}>
                            {m.callChange > 0 
                              ? '⚠️ Sellers creating new short positions → Supply at this level' 
                              : '💪 Buyers accumulating → Support from buying'}
                          </div>
                        </div>
                      </div>
                    )}
                    {/* Put Side */}
                    {Math.abs(m.putChange) > 50000 && (
                      <div style={{ background: '#fff', padding: 8, borderRadius: 4, border: '1px solid #ffcc99' }}>
                        <div style={{ fontSize: 12, fontWeight: 'bold', color: '#0066cc', marginBottom: 4 }}>
                          📱 PUTS (OI: {m.putOI.toLocaleString()})
                        </div>
                        <div style={{ fontSize: 12 }}>
                          <div style={{ color: m.putChange > 0 ? '#28a745' : '#dc3545', fontWeight: 'bold' }}>
                            {m.putChange > 0 ? '📝 WRITER CREATING ' : '🔥 ACCUMULATOR BUYING '}
                            {Math.abs(m.putChange).toLocaleString()} contracts
                          </div>
                          <div style={{ color: m.putChange > 0 ? '#28a745' : '#dc3545', fontSize: 11, marginTop: 4 }}>
                            {m.putChange > 0 
                              ? '⚠️ Sellers creating new short puts → floor building' 
                              : '💪 Buyers buying protective puts → downside hedge'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {wMajor.length === 0 && mMajor.length === 0 && nMajor.length === 0 && (
          <div style={{ padding: 12, background: '#f0f0f0', borderRadius: 6, color: '#666', fontSize: 13 }}>
            ✓ No major OI events detected in current data. Activity is distributed across strikes with no single massive move.
          </div>
        )}
      </section>


    </div>
  )
}
