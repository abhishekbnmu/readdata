import React, { useState } from 'react';

const OptionChainTable = ({ data, spotPrice, title = "Option Chain" }) => {
  const [filter, setFilter] = useState('ALL'); // ALL, ATM, ITM, OTM
  const [sortBy, setSortBy] = useState(null);

  if (!data || data.length === 0) return null;

  // Filter data based on selection
  const getFilteredData = () => {
    let filtered = [...data];

    if (spotPrice) {
      if (filter === 'ATM') {
        filtered = filtered.filter(row => 
          Math.abs(row.strike - spotPrice) < 200
        );
      } else if (filter === 'ITM') {
        filtered = filtered.filter(row => row.strike < spotPrice);
      } else if (filter === 'OTM') {
        filtered = filtered.filter(row => row.strike > spotPrice);
      }
    }

    return filtered;
  };

  const filteredData = getFilteredData();

  const getOIChangeColor = (change) => {
    if (change > 1000) return '#10b981';
    if (change > 0) return '#22c55e';
    if (change < -1000) return '#ef4444';
    if (change < 0) return '#f87171';
    return '#94a3b8';
  };

  const getPriceChangeColor = (change) => {
    if (change > 0) return '#10b981';
    if (change < 0) return '#ef4444';
    return '#94a3b8';
  };

  const isATM = (strike) => {
    if (!spotPrice) return false;
    return Math.abs(strike - spotPrice) < 100;
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>{title}</h3>
        <div style={styles.filters}>
          {['ALL', 'ATM', 'ITM', 'OTM'].map(f => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              style={{
                ...styles.filterBtn,
                ...(filter === f ? styles.filterBtnActive : {}),
              }}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div style={styles.tableWrapper}>
        <table style={styles.table}>
          <thead>
            <tr style={styles.headerRow}>
              <th colSpan="5" style={{ ...styles.th, textAlign: 'center', color: '#10b981' }}>CALLS</th>
              <th style={{ ...styles.th, textAlign: 'center', background: 'rgba(59, 130, 246, 0.1)' }}>STRIKE</th>
              <th colSpan="5" style={{ ...styles.th, textAlign: 'center', color: '#ef4444' }}>PUTS</th>
            </tr>
            <tr style={styles.subHeaderRow}>
              <th style={styles.th}>OI</th>
              <th style={styles.th}>Chng</th>
              <th style={styles.th}>Vol</th>
              <th style={styles.th}>LTP</th>
              <th style={styles.th}>IV</th>
              <th style={{ ...styles.th, background: 'rgba(59, 130, 246, 0.1)' }}>Price</th>
              <th style={styles.th}>IV</th>
              <th style={styles.th}>LTP</th>
              <th style={styles.th}>Vol</th>
              <th style={styles.th}>Chng</th>
              <th style={styles.th}>OI</th>
            </tr>
          </thead>
          <tbody>
            {filteredData.map((row, index) => (
              <tr 
                key={index} 
                style={{
                  ...styles.dataRow,
                  ...(isATM(row.strike) ? styles.atmRow : {}),
                }}
              >
                {/* Calls */}
                <td style={styles.td}>{row.call.oi.toLocaleString()}</td>
                <td style={{ ...styles.td, color: getOIChangeColor(row.call.oiChange), fontWeight: '600' }}>
                  {row.call.oiChange > 0 ? '+' : ''}{row.call.oiChange.toLocaleString()}
                </td>
                <td style={styles.td}>{row.call.volume.toLocaleString()}</td>
                <td style={{ ...styles.td, color: getPriceChangeColor(row.call.change), fontWeight: '600' }}>
                  {row.call.ltp.toFixed(2)}
                </td>
                <td style={styles.td}>{row.call.iv > 0 ? row.call.iv.toFixed(2) : '-'}</td>
                
                {/* Strike */}
                <td style={{
                  ...styles.td,
                  ...styles.strikeCell,
                  ...(isATM(row.strike) ? styles.atmStrike : {}),
                }}>
                  {row.strike.toLocaleString()}
                  {isATM(row.strike) && <span style={styles.atmBadge}>ATM</span>}
                </td>
                
                {/* Puts */}
                <td style={styles.td}>{row.put.iv > 0 ? row.put.iv.toFixed(2) : '-'}</td>
                <td style={{ ...styles.td, color: getPriceChangeColor(row.put.change), fontWeight: '600' }}>
                  {row.put.ltp.toFixed(2)}
                </td>
                <td style={styles.td}>{row.put.volume.toLocaleString()}</td>
                <td style={{ ...styles.td, color: getOIChangeColor(row.put.oiChange), fontWeight: '600' }}>
                  {row.put.oiChange > 0 ? '+' : ''}{row.put.oiChange.toLocaleString()}
                </td>
                <td style={styles.td}>{row.put.oi.toLocaleString()}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div style={styles.footer}>
        <div style={styles.footerItem}>
          <div style={{ ...styles.footerDot, background: '#10b981' }} />
          <span style={styles.footerText}>Positive OI Change</span>
        </div>
        <div style={styles.footerItem}>
          <div style={{ ...styles.footerDot, background: '#ef4444' }} />
          <span style={styles.footerText}>Negative OI Change</span>
        </div>
        <div style={styles.footerItem}>
          <div style={{ ...styles.footerDot, background: '#60a5fa' }} />
          <span style={styles.footerText}>ATM Strike</span>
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
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '20px',
    flexWrap: 'wrap',
    gap: '12px',
  },
  title: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#f1f5f9',
    margin: 0,
  },
  filters: {
    display: 'flex',
    gap: '8px',
  },
  filterBtn: {
    padding: '6px 16px',
    background: 'rgba(30, 41, 59, 0.5)',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    borderRadius: '8px',
    color: '#94a3b8',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  filterBtnActive: {
    background: 'rgba(59, 130, 246, 0.2)',
    border: '1px solid rgba(59, 130, 246, 0.3)',
    color: '#60a5fa',
  },
  tableWrapper: {
    overflowX: 'auto',
    marginBottom: '16px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '13px',
  },
  headerRow: {
    background: 'rgba(30, 41, 59, 0.5)',
  },
  subHeaderRow: {
    background: 'rgba(30, 41, 59, 0.3)',
  },
  th: {
    padding: '12px 8px',
    textAlign: 'right',
    color: '#cbd5e1',
    fontWeight: '600',
    fontSize: '12px',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
  },
  dataRow: {
    borderBottom: '1px solid rgba(148, 163, 184, 0.05)',
    transition: 'background 0.2s',
    cursor: 'default',
  },
  atmRow: {
    background: 'rgba(59, 130, 246, 0.05)',
  },
  td: {
    padding: '10px 8px',
    textAlign: 'right',
    color: '#e2e8f0',
  },
  strikeCell: {
    textAlign: 'center',
    fontWeight: '700',
    fontSize: '14px',
    background: 'rgba(30, 41, 59, 0.3)',
    position: 'relative',
  },
  atmStrike: {
    background: 'rgba(59, 130, 246, 0.2)',
    color: '#60a5fa',
  },
  atmBadge: {
    display: 'block',
    fontSize: '9px',
    color: '#60a5fa',
    marginTop: '2px',
    fontWeight: '600',
    letterSpacing: '0.5px',
  },
  footer: {
    display: 'flex',
    gap: '20px',
    paddingTop: '12px',
    borderTop: '1px solid rgba(148, 163, 184, 0.1)',
  },
  footerItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  footerDot: {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
  },
  footerText: {
    fontSize: '12px',
    color: '#94a3b8',
  },
};

export default OptionChainTable;
