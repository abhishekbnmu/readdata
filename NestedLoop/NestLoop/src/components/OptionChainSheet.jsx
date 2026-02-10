import React from 'react'
// Display current OI, previous OI, and delta changes (Δ Call and Δ Put)
// This shows historical OI tracking from localStorage - allows tracking smart money accumulation/distribution

export default function OptionChainSheet({ title, rows }) {
  // show rows with current and previous OI if available
  return (
    <div style={{ marginBottom: 20 }}>
      <div style={{ maxHeight: 260, overflow: 'auto', border: '1px solid #ddd' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
        <thead>
          <tr style={{ background: '#f5f5f5' }}>
            <th style={{ borderBottom: '1px solid #ccc', padding: '6px 8px', textAlign: 'left' }}>
              <strong>Strike</strong>
              <div style={{ fontSize: 11, color: '#666', fontWeight: 'normal', marginTop: 2 }}>Option price level</div>
            </th>
            <th style={{ borderBottom: '1px solid #ccc', padding: '6px 8px', textAlign: 'right' }}>
              <strong>Call OI</strong>
              <div style={{ fontSize: 11, color: '#666', fontWeight: 'normal' }}>Current upside bets</div>
            </th>
            <th style={{ borderBottom: '1px solid #ccc', padding: '6px 8px', textAlign: 'right', color: '#999' }}>
              <strong>Prev Call</strong>
              <div style={{ fontSize: 11, color: '#aaa', fontWeight: 'normal' }}>Previous level</div>
            </th>
            <th style={{ borderBottom: '1px solid #ccc', padding: '6px 8px', textAlign: 'right', color: '#d9534f' }}>
              <strong>Δ Call*</strong>
              <div style={{ fontSize: 11, color: '#d9534f', fontWeight: 'normal' }}>Change (🟢 green = buying)</div>
            </th>
            <th style={{ borderBottom: '1px solid #ccc', padding: '6px 8px', textAlign: 'right' }}>
              <strong>Put OI</strong>
              <div style={{ fontSize: 11, color: '#666', fontWeight: 'normal' }}>Current downside bets</div>
            </th>
            <th style={{ borderBottom: '1px solid #ccc', padding: '6px 8px', textAlign: 'right', color: '#999' }}>
              <strong>Prev Put</strong>
              <div style={{ fontSize: 11, color: '#aaa', fontWeight: 'normal' }}>Previous level</div>
            </th>
            <th style={{ borderBottom: '1px solid #ccc', padding: '6px 8px', textAlign: 'right', color: '#d9534f' }}>
              <strong>Δ Put*</strong>
              <div style={{ fontSize: 11, color: '#d9534f', fontWeight: 'normal' }}>Change (🟢 green = buying)</div>
            </th>
          </tr>
        </thead>
        <tbody>
            {rows.map((r, i) => {
              const deltaCallOI = r.DELTA_CALL_OI ?? null
              const deltaPutOI = r.DELTA_PUT_OI ?? null
              const callColor = deltaCallOI === null ? '#999' : deltaCallOI > 0 ? '#5cb85c' : '#d9534f'
              const putColor = deltaPutOI === null ? '#999' : deltaPutOI > 0 ? '#5cb85c' : '#d9534f'
              
              return (
                <tr key={i}>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f1f1f1' }}>
                    <strong>{r.STRIKE ?? r.Strike ?? r.strike}</strong>
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f1f1f1', textAlign: 'right' }}>
                    {r.CALL_OI ?? r.call_oi ?? ''}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f1f1f1', textAlign: 'right', color: '#999', fontSize: 12 }}>
                    {r.PREV_CALL_OI ?? '—'}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f1f1f1', textAlign: 'right', color: callColor, fontWeight: 'bold' }}>
                    {deltaCallOI === null ? '—' : (deltaCallOI > 0 ? '+' : '') + deltaCallOI}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f1f1f1', textAlign: 'right' }}>
                    {r.PUT_OI ?? r.put_oi ?? ''}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f1f1f1', textAlign: 'right', color: '#999', fontSize: 12 }}>
                    {r.PREV_PUT_OI ?? '—'}
                  </td>
                  <td style={{ padding: '6px 8px', borderBottom: '1px solid #f1f1f1', textAlign: 'right', color: putColor, fontWeight: 'bold' }}>
                    {deltaPutOI === null ? '—' : (deltaPutOI > 0 ? '+' : '') + deltaPutOI}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      <div style={{ marginTop: 12, padding: 10, background: '#f9f9f9', borderRadius: 4, fontSize: 12, lineHeight: 1.6 }}>
        <strong>* Δ (Delta) = Current OI − Previous OI</strong>
        <ul style={{ margin: '6px 0 0 0', paddingLeft: 16 }}>
          <li><span style={{ color: '#28a745' }}>🟢 Green/Positive</span> = Smart money BUYING more contracts (accumulating positions) — Bullish signal for that strike</li>
          <li><span style={{ color: '#dc3545' }}>🔴 Red/Negative</span> = Smart money SELLING/reducing contracts (distributing positions) — Bearish signal for that strike</li>
          <li><span style={{ color: '#999' }}>Gray dash (—)</span> = First time seeing this strike (no previous data to compare)</li>
        </ul>
      </div>
    </div>
  )
}
