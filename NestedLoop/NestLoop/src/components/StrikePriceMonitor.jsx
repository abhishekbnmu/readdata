import React, { useState, useEffect } from 'react'

export default function StrikePriceMonitor({ weeklyData, monthlyData, nextMonthData, lastUpdated }) {
  const [selectedCallStrikes, setSelectedCallStrikes] = useState([])
  const [selectedPutStrikes, setSelectedPutStrikes] = useState([])
  const [monitorType, setMonitorType] = useState('weekly') // 'weekly', 'monthly', 'next_month'

  // Get unique strike prices from the selected expiry type
  const getCurrentData = () => {
    if (monitorType === 'weekly') return weeklyData
    if (monitorType === 'monthly') return monthlyData
    return nextMonthData
  }

  const currentData = getCurrentData()
  const uniqueStrikes = Array.from(new Set(currentData.map(r => r.STRIKE ?? r.Strike ?? r.strike)))
    .filter(s => !isNaN(s))
    .sort((a, b) => a - b)
    .map(s => ({ strike: s, label: String(s) }))

  const handleAddCallStrike = (strike) => {
    if (selectedCallStrikes.length < 5 && !selectedCallStrikes.includes(strike)) {
      setSelectedCallStrikes([...selectedCallStrikes, strike].sort((a, b) => a - b))
    }
  }

  const handleRemoveCallStrike = (strike) => {
    setSelectedCallStrikes(selectedCallStrikes.filter(s => s !== strike))
  }

  const handleAddPutStrike = (strike) => {
    if (selectedPutStrikes.length < 5 && !selectedPutStrikes.includes(strike)) {
      setSelectedPutStrikes([...selectedPutStrikes, strike].sort((a, b) => a - b))
    }
  }

  const handleRemovePutStrike = (strike) => {
    setSelectedPutStrikes(selectedPutStrikes.filter(s => s !== strike))
  }

  // Get data for a specific strike
  const getStrikeData = (strike) => {
    return currentData.find(r => (r.STRIKE ?? r.Strike ?? r.strike) == strike)
  }

  // Format OI change with color
  const formatOIChange = (value) => {
    if (typeof value !== 'number' || isNaN(value)) return '—'
    const color = value > 0 ? '#28a745' : value < 0 ? '#dc3545' : '#666'
    return {
      value: Math.abs(value).toLocaleString(),
      color,
      sign: value > 0 ? '+' : value < 0 ? '−' : ''
    }
  }

  return (
    <div style={{
      padding: 24,
      background: '#fff',
      minHeight: '100vh'
    }}>
      {/* Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 20 }}>
        <h2 style={{ margin: 0, color: '#0066cc' }}>📊 Strike Price Monitor</h2>
        <button
          onClick={() => window.close()}
          style={{
            padding: '8px 16px',
            background: '#dc3545',
            color: '#fff',
            border: 'none',
            borderRadius: 4,
            cursor: 'pointer',
            fontWeight: 'bold'
          }}
        >
          ✕ Close
        </button>
      </div>

        {/* Expiry Type Selector */}
        <div style={{ marginBottom: 20, padding: 12, background: '#f5f5f5', borderRadius: 8 }}>
          <strong style={{ fontSize: 12, color: '#333' }}>📅 Select Expiry Type:</strong>
          <div style={{ display: 'flex', gap: 12, marginTop: 8 }}>
            {[
              { value: 'weekly', label: '📅 Weekly', color: '#0066cc' },
              { value: 'monthly', label: '📅 Monthly', color: '#9933cc' },
              { value: 'next_month', label: '📅 Next Month', color: '#cc0066' }
            ].map(option => (
              <button
                key={option.value}
                onClick={() => {
                  setMonitorType(option.value)
                  setSelectedCallStrikes([])
                  setSelectedPutStrikes([])
                }}
                style={{
                  padding: '8px 16px',
                  background: monitorType === option.value ? option.color : '#e0e0e0',
                  color: monitorType === option.value ? '#fff' : '#333',
                  border: 'none',
                  borderRadius: 4,
                  cursor: 'pointer',
                  fontWeight: 'bold',
                  fontSize: 12
                }}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        {/* Strike Selection */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20, marginBottom: 20 }}>
          {/* Call Strike Selector */}
          <div style={{ background: '#f0f8ff', padding: 16, borderRadius: 8, border: '2px solid #0066cc' }}>
            <h4 style={{ color: '#0066cc', margin: '0 0 12px 0' }}>📞 Call Strike Prices ({selectedCallStrikes.length}/5)</h4>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 'bold', display: 'block', marginBottom: 6, color: '#333' }}>Select Call Strike:</label>
              <select
                onChange={(e) => {
                  if (e.target.value) handleAddCallStrike(Number(e.target.value))
                  e.target.value = ''
                }}
                style={{
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: '1px solid #0066cc',
                  width: '100%',
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                <option value="">-- Add Call Strike --</option>
                {uniqueStrikes.map(s => (
                  <option key={s.strike} value={s.strike}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {selectedCallStrikes.map(strike => (
                <div
                  key={strike}
                  style={{
                    background: '#0066cc',
                    color: '#fff',
                    padding: '6px 12px',
                    borderRadius: 16,
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  {strike}
                  <button
                    onClick={() => handleRemoveCallStrike(strike)}
                    style={{
                      background: 'rgba(255,255,255,0.3)',
                      border: 'none',
                      color: '#fff',
                      borderRadius: '50%',
                      width: 16,
                      height: 16,
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 10
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* Put Strike Selector */}
          <div style={{ background: '#ffe8f0', padding: 16, borderRadius: 8, border: '2px solid #cc0066' }}>
            <h4 style={{ color: '#cc0066', margin: '0 0 12px 0' }}>📱 Put Strike Prices ({selectedPutStrikes.length}/5)</h4>
            <div style={{ marginBottom: 12 }}>
              <label style={{ fontSize: 12, fontWeight: 'bold', display: 'block', marginBottom: 6, color: '#333' }}>Select Put Strike:</label>
              <select
                onChange={(e) => {
                  if (e.target.value) handleAddPutStrike(Number(e.target.value))
                  e.target.value = ''
                }}
                style={{
                  padding: '8px 12px',
                  borderRadius: 4,
                  border: '1px solid #cc0066',
                  width: '100%',
                  fontSize: 12,
                  cursor: 'pointer'
                }}
              >
                <option value="">-- Add Put Strike --</option>
                {uniqueStrikes.map(s => (
                  <option key={s.strike} value={s.strike}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {selectedPutStrikes.map(strike => (
                <div
                  key={strike}
                  style={{
                    background: '#cc0066',
                    color: '#fff',
                    padding: '6px 12px',
                    borderRadius: 16,
                    fontSize: 12,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6
                  }}
                >
                  {strike}
                  <button
                    onClick={() => handleRemovePutStrike(strike)}
                    style={{
                      background: 'rgba(255,255,255,0.3)',
                      border: 'none',
                      color: '#fff',
                      borderRadius: '50%',
                      width: 16,
                      height: 16,
                      cursor: 'pointer',
                      padding: 0,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 10
                    }}
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Data Display */}
        {(selectedCallStrikes.length > 0 || selectedPutStrikes.length > 0) && (
          <div>
            <div style={{ marginBottom: 12, padding: 10, background: '#e8f5e9', borderRadius: 6, fontSize: 11, color: '#2e7d32' }}>
              ✅ Last Updated: {lastUpdated ? lastUpdated.toLocaleString() : 'Never'}
            </div>

            {/* Call Strikes Table */}
            {selectedCallStrikes.length > 0 && (
              <div style={{ marginBottom: 24 }}>
                <h4 style={{ color: '#0066cc', marginBottom: 12 }}>📞 Call OI Monitoring</h4>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                    <thead>
                      <tr style={{ background: '#e3f2fd', borderBottom: '2px solid #0066cc' }}>
                        <th style={{ padding: 10, textAlign: 'left', fontWeight: 'bold', color: '#0066cc' }}>Strike</th>
                        <th style={{ padding: 10, textAlign: 'right', fontWeight: 'bold', color: '#0066cc' }}>Current OI</th>
                        <th style={{ padding: 10, textAlign: 'right', fontWeight: 'bold', color: '#0066cc' }}>Δ Call OI</th>
                        <th style={{ padding: 10, textAlign: 'center', fontWeight: 'bold', color: '#0066cc' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedCallStrikes.map((strike, idx) => {
                        const data = getStrikeData(strike)
                        const callOI = Number(data?.CALL_OI ?? data?.call_oi ?? 0) || 0
                        const callChange = Number(data?.CALL_OI_CHANGE ?? data?.DELTA_CALL_OI ?? 0) || 0
                        const changeInfo = formatOIChange(callChange)

                        return (
                          <tr key={idx} style={{ borderBottom: '1px solid #ddd', background: idx % 2 === 0 ? '#fff' : '#f9f9f9' }}>
                            <td style={{ padding: 10, fontWeight: 'bold' }}>
                              {strike}
                            </td>
                            <td style={{ padding: 10, textAlign: 'right' }}>
                              {callOI.toLocaleString()}
                            </td>
                            <td style={{ padding: 10, textAlign: 'right', color: changeInfo.color, fontWeight: 'bold' }}>
                              {changeInfo.sign}{changeInfo.value}
                            </td>
                            <td style={{ padding: 10, textAlign: 'center', color: changeInfo.color }}>
                              {changeInfo.sign > '' ? '📈 Buying' : changeInfo.sign === '−' ? '📉 Selling' : '➡️ Neutral'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Put Strikes Table */}
            {selectedPutStrikes.length > 0 && (
              <div>
                <h4 style={{ color: '#cc0066', marginBottom: 12 }}>📱 Put OI Monitoring</h4>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 11 }}>
                    <thead>
                      <tr style={{ background: '#fce4ec', borderBottom: '2px solid #cc0066' }}>
                        <th style={{ padding: 10, textAlign: 'left', fontWeight: 'bold', color: '#cc0066' }}>Strike</th>
                        <th style={{ padding: 10, textAlign: 'right', fontWeight: 'bold', color: '#cc0066' }}>Current OI</th>
                        <th style={{ padding: 10, textAlign: 'right', fontWeight: 'bold', color: '#cc0066' }}>Δ Put OI</th>
                        <th style={{ padding: 10, textAlign: 'center', fontWeight: 'bold', color: '#cc0066' }}>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedPutStrikes.map((strike, idx) => {
                        const data = getStrikeData(strike)
                        const putOI = Number(data?.PUT_OI ?? data?.put_oi ?? 0) || 0
                        const putChange = Number(data?.PUT_OI_CHANGE ?? data?.DELTA_PUT_OI ?? 0) || 0
                        const changeInfo = formatOIChange(putChange)

                        return (
                          <tr key={idx} style={{ borderBottom: '1px solid #ddd', background: idx % 2 === 0 ? '#fff' : '#f9f9f9' }}>
                            <td style={{ padding: 10, fontWeight: 'bold' }}>
                              {strike}
                            </td>
                            <td style={{ padding: 10, textAlign: 'right' }}>
                              {putOI.toLocaleString()}
                            </td>
                            <td style={{ padding: 10, textAlign: 'right', color: changeInfo.color, fontWeight: 'bold' }}>
                              {changeInfo.sign}{changeInfo.value}
                            </td>
                            <td style={{ padding: 10, textAlign: 'center', color: changeInfo.color }}>
                              {changeInfo.sign > '' ? '📈 Buying' : changeInfo.sign === '−' ? '📉 Selling' : '➡️ Neutral'}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}

        {selectedCallStrikes.length === 0 && selectedPutStrikes.length === 0 && (
          <div style={{ padding: 40, textAlign: 'center', color: '#999' }}>
            <p style={{ fontSize: 14, margin: 0 }}>👆 Select strike prices above to start monitoring</p>
          </div>
        )}
    </div>
  )
}
