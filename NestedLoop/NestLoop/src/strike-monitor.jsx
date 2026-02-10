import React, { useState, useEffect } from 'react'
import ReactDOM from 'react-dom/client'
import StrikePriceMonitor from './components/StrikePriceMonitor'
import { loadCSV } from './lib/parser'
import { enrichWithPreviousOI, saveOIHistory } from './lib/history'
import './index.css'

function StrikeMonitorApp() {
  const [weekly, setWeekly] = useState([])
  const [monthly, setMonthly] = useState([])
  const [nextMonth, setNextMonth] = useState([])
  const [lastUpdated, setLastUpdated] = useState(null)
  const [loading, setLoading] = useState(true)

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

  const loadAll = async () => {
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
      
      setLastUpdated(new Date())
      setLoading(false)
    } catch (err) {
      console.error('Failed to load CSVs', err)
      setLoading(false)
    }
  }

  useEffect(() => {
    loadAll()
    
    // Auto-refresh every 5 minutes
    const refreshInterval = setInterval(loadAll, 5 * 60 * 1000)
    
    return () => clearInterval(refreshInterval)
  }, [])

  if (loading) {
    return (
      <div style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        background: '#f5f5f5'
      }}>
        <div style={{ textAlign: 'center' }}>
          <p style={{ fontSize: 18, fontWeight: 'bold', color: '#0066cc' }}>📊 Loading Strike Monitor...</p>
          <p style={{ fontSize: 14, color: '#666' }}>Fetching latest option chain data...</p>
        </div>
      </div>
    )
  }

  return (
    <StrikePriceMonitor
      weeklyData={weekly}
      monthlyData={monthly}
      nextMonthData={nextMonth}
      lastUpdated={lastUpdated}
    />
  )
}

ReactDOM.createRoot(document.getElementById('strike-monitor-root')).render(
  <React.StrictMode>
    <StrikeMonitorApp />
  </React.StrictMode>
)
