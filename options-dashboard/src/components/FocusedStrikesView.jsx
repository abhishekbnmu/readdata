import React from 'react';
import { classifyOIBuildUp } from '../utils/optionAnalysis';

const FocusedStrikesView = ({ data, changes, spotPrice, title, expiry, tableMaxHeight }) => {
  if (!data || data.length === 0) return null;

  const getChangeData = (strike) => {
    if (!changes) return null;
    return changes.find(c => c.strike === strike);
  };

  const isATM = (strike) => {
    if (!spotPrice) return false;
    return Math.abs(strike - spotPrice) < 50;
  };

  const getOIChangeColor = (change) => {
    if (change > 1000) return '#10b981';
    if (change > 0) return '#22c55e';
    if (change < -1000) return '#ef4444';
    if (change < 0) return '#f87171';
    return '#94a3b8';
  };

  const getBuildupBadge = (pattern) => {
    if (!pattern) return null;
    
    const colors = {
      'LONG_BUILDUP': { bg: '#10b98120', color: '#10b981', text: '🔥 LONG BUILD' },
      'SHORT_BUILDUP': { bg: '#ef444420', color: '#ef4444', text: '❄️ SHORT BUILD' },
      'SHORT_COVERING': { bg: '#22c55e20', color: '#22c55e', text: '⚡ COVERING' },
      'LONG_UNWINDING': { bg: '#f59e0b20', color: '#f59e0b', text: '💨 UNWINDING' },
    };
    
    return colors[pattern.type] || null;
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>{title}</h3>
        <div style={styles.spotBadge}>
          Spot: {spotPrice?.toLocaleString()}
        </div>
      </div>

      <div style={{
        ...styles.tableWrapper,
        ...(tableMaxHeight ? { maxHeight: tableMaxHeight, overflowY: 'auto' } : {}),
      }}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.headerRow}>
              <th colSpan="6" style={{ ...styles.th, textAlign: 'center', color: '#10b981', background: 'rgba(16, 185, 129, 0.1)' }}>
                CALLS
              </th>
              <th style={{ ...styles.th, textAlign: 'center', background: 'rgba(59, 130, 246, 0.2)', fontWeight: '800' }}>
                STRIKE
              </th>
              <th colSpan="6" style={{ ...styles.th, textAlign: 'center', color: '#ef4444', background: 'rgba(239, 68, 68, 0.1)' }}>
                PUTS
              </th>
            </tr>
            <tr style={styles.subHeaderRow}>
              {/* Calls */}
              <th style={styles.th}>OI</th>
              <th style={styles.th}>Δ OI</th>
              <th style={styles.th}>Vol</th>
              <th style={styles.th}>LTP</th>
              <th style={styles.th}>IV</th>
              <th style={styles.th}>Pattern</th>
              
              {/* Strike */}
              <th style={{ ...styles.th, background: 'rgba(59, 130, 246, 0.2)' }}>Price</th>
              
              {/* Puts */}
              <th style={styles.th}>Pattern</th>
              <th style={styles.th}>IV</th>
              <th style={styles.th}>LTP</th>
              <th style={styles.th}>Vol</th>
              <th style={styles.th}>Δ OI</th>
              <th style={styles.th}>OI</th>
            </tr>
          </thead>
          <tbody>
            {data.map((row, index) => {
              const changeData = getChangeData(row.strike);
              const buildupResult = classifyOIBuildUp(row);
              const callPattern = buildupResult?.call || null;
              const putPattern = buildupResult?.put || null;
              const callBadge = getBuildupBadge(callPattern);
              const putBadge = getBuildupBadge(putPattern);
              const atmRow = isATM(row.strike);

              return (
                <tr 
                  key={index}
                  style={{
                    ...styles.dataRow,
                    ...(atmRow ? styles.atmRow : {}),
                  }}
                >
                  {/* Calls */}
                  <td style={styles.td}>
                    {row.call.oi.toLocaleString()}
                    {changeData?.call?.oiDiff !== 0 && changeData?.call?.oiDiff && (
                      <div style={{ fontSize: '10px', color: getOIChangeColor(changeData.call.oiDiff), fontWeight: '700' }}>
                        {changeData.call.oiDiff > 0 ? '▲' : '▼'}{Math.abs(changeData.call.oiDiff).toLocaleString()}
                      </div>
                    )}
                  </td>
                  <td style={{ ...styles.td, color: getOIChangeColor(row.call.oiChange), fontWeight: '700' }}>
                    {row.call.oiChange > 0 ? '+' : ''}{row.call.oiChange.toLocaleString()}
                  </td>
                  <td style={styles.td}>
                    {row.call.volume.toLocaleString()}
                  </td>
                  <td style={{ ...styles.td, fontWeight: '600' }}>
                    ₹{row.call.ltp.toFixed(2)}
                    {changeData?.call?.priceDiff !== 0 && changeData?.call?.priceDiff && (
                      <div style={{ fontSize: '10px', color: changeData.call.priceDiff > 0 ? '#10b981' : '#ef4444' }}>
                        {changeData.call.priceDiff > 0 ? '+' : ''}{changeData.call.priceDiff.toFixed(2)}
                      </div>
                    )}
                  </td>
                  <td style={styles.td}>
                    {row.call.iv > 0 ? row.call.iv.toFixed(1) : '-'}
                  </td>
                  <td style={styles.td}>
                    {callBadge && (
                      <div style={{
                        ...styles.patternBadge,
                        background: callBadge.bg,
                        color: callBadge.color,
                      }}>
                        {callBadge.text}
                      </div>
                    )}
                  </td>

                  {/* Strike */}
                  <td style={{
                    ...styles.td,
                    ...styles.strikeCell,
                    ...(atmRow ? styles.atmStrike : {}),
                  }}>
                    <div style={styles.strikeValue}>{row.strike.toLocaleString()}</div>
                    {atmRow && <div style={styles.atmLabel}>ATM</div>}
                  </td>

                  {/* Puts */}
                  <td style={styles.td}>
                    {putBadge && (
                      <div style={{
                        ...styles.patternBadge,
                        background: putBadge.bg,
                        color: putBadge.color,
                      }}>
                        {putBadge.text}
                      </div>
                    )}
                  </td>
                  <td style={styles.td}>
                    {row.put.iv > 0 ? row.put.iv.toFixed(1) : '-'}
                  </td>
                  <td style={{ ...styles.td, fontWeight: '600' }}>
                    ₹{row.put.ltp.toFixed(2)}
                    {changeData?.put?.priceDiff !== 0 && changeData?.put?.priceDiff && (
                      <div style={{ fontSize: '10px', color: changeData.put.priceDiff > 0 ? '#10b981' : '#ef4444' }}>
                        {changeData.put.priceDiff > 0 ? '+' : ''}{changeData.put.priceDiff.toFixed(2)}
                      </div>
                    )}
                  </td>
                  <td style={styles.td}>
                    {row.put.volume.toLocaleString()}
                  </td>
                  <td style={{ ...styles.td, color: getOIChangeColor(row.put.oiChange), fontWeight: '700' }}>
                    {row.put.oiChange > 0 ? '+' : ''}{row.put.oiChange.toLocaleString()}
                  </td>
                  <td style={styles.td}>
                    {row.put.oi.toLocaleString()}
                    {changeData?.put?.oiDiff !== 0 && changeData?.put?.oiDiff && (
                      <div style={{ fontSize: '10px', color: getOIChangeColor(changeData.put.oiDiff), fontWeight: '700' }}>
                        {changeData.put.oiDiff > 0 ? '▲' : '▼'}{Math.abs(changeData.put.oiDiff).toLocaleString()}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div style={styles.legend}>
        <div style={styles.legendItem}>
          <span style={styles.legendText}>🔥 Long Build-up (Bullish Calls / Bearish Puts)</span>
        </div>
        <div style={styles.legendItem}>
          <span style={styles.legendText}>❄️ Short Build-up (Bearish Calls / Bullish Puts)</span>
        </div>
        <div style={styles.legendItem}>
          <span style={styles.legendText}>⚡ Short Covering (Bullish momentum)</span>
        </div>
        <div style={styles.legendItem}>
          <span style={styles.legendText}>💨 Long Unwinding (Bearish momentum)</span>
        </div>
      </div>
    </div>
  );
};

const styles = {
  card: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
    marginBottom: '24px',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
  },
  title: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#f1f5f9',
    margin: 0,
  },
  spotBadge: {
    padding: '6px 16px',
    background: 'rgba(59, 130, 246, 0.2)',
    border: '1px solid rgba(59, 130, 246, 0.3)',
    borderRadius: '8px',
    color: '#60a5fa',
    fontSize: '14px',
    fontWeight: '700',
  },
  tableWrapper: {
    overflowX: 'auto',
    marginBottom: '16px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '12px',
  },
  headerRow: {
    background: 'rgba(30, 41, 59, 0.5)',
  },
  subHeaderRow: {
    background: 'rgba(30, 41, 59, 0.3)',
  },
  th: {
    padding: '10px 8px',
    textAlign: 'center',
    color: '#cbd5e1',
    fontWeight: '600',
    fontSize: '11px',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
  },
  dataRow: {
    borderBottom: '1px solid rgba(148, 163, 184, 0.05)',
    transition: 'background 0.2s',
  },
  atmRow: {
    background: 'rgba(59, 130, 246, 0.08)',
  },
  td: {
    padding: '12px 8px',
    textAlign: 'center',
    color: '#e2e8f0',
    fontSize: '12px',
  },
  strikeCell: {
    fontWeight: '700',
    fontSize: '15px',
    background: 'rgba(30, 41, 59, 0.5)',
    position: 'relative',
  },
  atmStrike: {
    background: 'rgba(59, 130, 246, 0.3)',
    color: '#60a5fa',
  },
  strikeValue: {
    marginBottom: '2px',
  },
  atmLabel: {
    fontSize: '9px',
    color: '#60a5fa',
    fontWeight: '700',
    letterSpacing: '0.5px',
  },
  patternBadge: {
    padding: '3px 6px',
    borderRadius: '4px',
    fontSize: '9px',
    fontWeight: '700',
    display: 'inline-block',
    whiteSpace: 'nowrap',
  },
  legend: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
    gap: '12px',
    paddingTop: '16px',
    borderTop: '1px solid rgba(148, 163, 184, 0.1)',
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
  },
  legendText: {
    fontSize: '12px',
    color: '#94a3b8',
  },
};

export default FocusedStrikesView;
