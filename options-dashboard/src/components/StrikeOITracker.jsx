import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceDot, ResponsiveContainer } from 'recharts';
import { getOIStrikeHistory } from '../utils/dbApi';

/**
 * ═══════════════════════════════════════════════════════════
 * STRIKE OI TRACKER — Time Series Chart
 * ═══════════════════════════════════════════════════════════
 * Tracks Call OI (green) and Put OI (red) for a selected strike
 * over time across multiple data refreshes.
 * 
 * Features:
 * - Real-time OI tracking as data refreshes
 * - Strike selector dropdown
 * - IV change annotations (notes on chart)
 * - Separate lines for Call and Put OI
 * - Automatic updates on new data
 */

const StrikeOITracker = ({ 
  oiHistory,           // { timestamps: [], strikes: { '25500': { callOI: [], putOI: [], callIV: [], putIV: [] } } }
  availableStrikes,    // [25000, 25050, 25100, ...]
  selectedStrike,
  onStrikeChange,
  expiry               // 'WEEKLY', 'MONTHLY', 'NEXT_MONTH'
}) => {
  
  const [ivAnnotations, setIvAnnotations] = useState([]);
  const [dbSeries, setDbSeries] = useState([]);

  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      if (!selectedStrike) {
        setDbSeries([]);
        return;
      }
      try {
        const expiryType = (expiry || 'WEEKLY').replace(/\s+/g, '_').toUpperCase();
        const result = await getOIStrikeHistory(expiryType, Number(selectedStrike), 1000);
        if (cancelled) return;
        const rows = Array.isArray(result?.rows) ? result.rows : [];
        const mapped = rows.map((r) => ({
          time: new Date(r.ImportedAt).toLocaleTimeString('en-US', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          }),
          callOI: Number(r.CallOI) || 0,
          putOI: Number(r.PutOI) || 0,
          callIV: 0,
          putIV: 0,
        }));
        setDbSeries(mapped);
      } catch (_err) {
        if (!cancelled) setDbSeries([]);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [selectedStrike, expiry]);

  // ── Compute IV change annotations whenever history updates ──
  useEffect(() => {
    if (!oiHistory || !selectedStrike || !oiHistory.strikes[selectedStrike]) return;

    const strikeData = oiHistory.strikes[selectedStrike];
    const callIVs = strikeData.callIV || [];
    const putIVs = strikeData.putIV || [];
    const annotations = [];

    // Detect significant IV changes (>2 points change)
    for (let i = 1; i < callIVs.length; i++) {
      const ivChange = callIVs[i] - callIVs[i - 1];
      if (Math.abs(ivChange) > 2) {
        annotations.push({
          index: i,
          type: 'CALL',
          ivChange: ivChange.toFixed(1),
          label: `CE IV ${ivChange > 0 ? '+' : ''}${ivChange.toFixed(1)}`,
          color: ivChange > 0 ? '#10b981' : '#ef4444',
        });
      }
    }

    for (let i = 1; i < putIVs.length; i++) {
      const ivChange = putIVs[i] - putIVs[i - 1];
      if (Math.abs(ivChange) > 2) {
        annotations.push({
          index: i,
          type: 'PUT',
          ivChange: ivChange.toFixed(1),
          label: `PE IV ${ivChange > 0 ? '+' : ''}${ivChange.toFixed(1)}`,
          color: ivChange > 0 ? '#10b981' : '#ef4444',
        });
      }
    }

    setIvAnnotations(annotations);
  }, [oiHistory, selectedStrike]);

  // ── Build chart data from history ──
  const buildChartData = () => {
    if (!oiHistory || !selectedStrike || !oiHistory.strikes[selectedStrike]) {
      return [];
    }

    const strikeData = oiHistory.strikes[selectedStrike];
    const timestamps = oiHistory.timestamps;

    return timestamps.map((ts, idx) => ({
      time: ts,
      callOI: strikeData.callOI[idx] || 0,
      putOI: strikeData.putOI[idx] || 0,
      callIV: strikeData.callIV?.[idx] || 0,
      putIV: strikeData.putIV?.[idx] || 0,
    }));
  };

  const chartData = dbSeries.length > 0 ? dbSeries : buildChartData();
  const hasData = chartData.length > 0;

  // ── Format numbers for display ──
  const formatOI = (value) => {
    if (value >= 100000) return `${(value / 100000).toFixed(1)}L`;
    if (value >= 1000) return `${(value / 1000).toFixed(0)}K`;
    return value.toString();
  };

  // ── Custom tooltip ──
  const CustomTooltip = ({ active, payload }) => {
    if (!active || !payload || payload.length === 0) return null;
    
    const data = payload[0].payload;
    return (
      <div style={styles.tooltip}>
        <div style={styles.tooltipTime}>{data.time}</div>
        <div style={styles.tooltipRow}>
          <span style={{color: '#10b981', fontWeight: '700'}}>●</span>
          <span style={styles.tooltipLabel}>Call OI:</span>
          <span style={styles.tooltipValue}>{formatOI(data.callOI)}</span>
          <span style={styles.tooltipIV}>IV: {data.callIV.toFixed(1)}</span>
        </div>
        <div style={styles.tooltipRow}>
          <span style={{color: '#ef4444', fontWeight: '700'}}>●</span>
          <span style={styles.tooltipLabel}>Put OI:</span>
          <span style={styles.tooltipValue}>{formatOI(data.putOI)}</span>
          <span style={styles.tooltipIV}>IV: {data.putIV.toFixed(1)}</span>
        </div>
      </div>
    );
  };

  return (
    <div style={styles.container}>
      
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <h3 style={styles.title}>📈 Strike OI Tracker Over Time</h3>
          <div style={styles.subtitle}>
            {expiry || 'WEEKLY'} — Tracks Call (green) + Put (red) OI buildup across refreshes
          </div>
        </div>
        
        {/* Strike Selector */}
        <div style={styles.strikeSelector}>
          <label style={styles.label}>Select Strike:</label>
          <select 
            value={selectedStrike || ''}
            onChange={(e) => onStrikeChange(e.target.value)}
            style={styles.select}
          >
            <option value="">-- Choose Strike --</option>
            {availableStrikes.map(strike => (
              <option key={strike} value={strike}>{strike}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Chart or Empty State */}
      {!selectedStrike && (
        <div style={styles.emptyState}>
          <div style={styles.emptyIcon}>📊</div>
          <div style={styles.emptyText}>Select a strike price to track OI changes over time</div>
          <div style={styles.emptyHint}>
            Chart updates automatically every time you click 🔄 Refresh Data
          </div>
        </div>
      )}

      {selectedStrike && !hasData && (
        <div style={styles.emptyState}>
          <div style={styles.emptyIcon}>⏳</div>
          <div style={styles.emptyText}>Waiting for data refresh...</div>
          <div style={styles.emptyHint}>
            Click 🔄 Refresh Data to start tracking {selectedStrike} OI
          </div>
        </div>
      )}

      {selectedStrike && hasData && (
        <>
          {/* Stats Summary */}
          <div style={styles.statsBar}>
            <div style={styles.stat}>
              <span style={styles.statLabel}>Current Call OI:</span>
              <span style={{...styles.statValue, color: '#10b981'}}>
                {formatOI(chartData[chartData.length - 1].callOI)}
              </span>
            </div>
            <div style={styles.stat}>
              <span style={styles.statLabel}>Current Put OI:</span>
              <span style={{...styles.statValue, color: '#ef4444'}}>
                {formatOI(chartData[chartData.length - 1].putOI)}
              </span>
            </div>
            <div style={styles.stat}>
              <span style={styles.statLabel}>Call Change:</span>
              <span style={{
                ...styles.statValue, 
                color: (chartData[chartData.length - 1].callOI - chartData[0].callOI) >= 0 ? '#10b981' : '#ef4444'
              }}>
                {((chartData[chartData.length - 1].callOI - chartData[0].callOI) >= 0 ? '+' : '')}
                {formatOI(chartData[chartData.length - 1].callOI - chartData[0].callOI)}
              </span>
            </div>
            <div style={styles.stat}>
              <span style={styles.statLabel}>Put Change:</span>
              <span style={{
                ...styles.statValue,
                color: (chartData[chartData.length - 1].putOI - chartData[0].putOI) >= 0 ? '#ef4444' : '#10b981'
              }}>
                {((chartData[chartData.length - 1].putOI - chartData[0].putOI) >= 0 ? '+' : '')}
                {formatOI(chartData[chartData.length - 1].putOI - chartData[0].putOI)}
              </span>
            </div>
            <div style={styles.stat}>
              <span style={styles.statLabel}>Data Points:</span>
              <span style={styles.statValue}>{chartData.length}</span>
            </div>
          </div>

          {/* IV Change Annotations Summary */}
          {ivAnnotations.length > 0 && (
            <div style={styles.annotationsBar}>
              <span style={styles.annotationsTitle}>📌 Major IV Changes Detected:</span>
              {ivAnnotations.map((ann, idx) => (
                <span key={idx} style={{...styles.annotationBadge, borderColor: ann.color, color: ann.color}}>
                  {ann.label} at refresh #{ann.index + 1}
                </span>
              ))}
            </div>
          )}

          {/* Chart */}
          <ResponsiveContainer width="100%" height={400}>
            <LineChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.1)" />
              <XAxis 
                dataKey="time" 
                stroke="#64748b" 
                style={{ fontSize: '11px' }}
                angle={-15}
                textAnchor="end"
                height={60}
              />
              <YAxis 
                stroke="#64748b" 
                style={{ fontSize: '11px' }}
                tickFormatter={formatOI}
              />
              <Tooltip content={<CustomTooltip />} />
              <Legend 
                wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }}
                iconType="line"
              />
              
              {/* Call OI Line (Green) */}
              <Line 
                type="monotone" 
                dataKey="callOI" 
                stroke="#10b981" 
                strokeWidth={3}
                dot={{ fill: '#10b981', r: 4 }}
                activeDot={{ r: 6 }}
                name={`${selectedStrike} CE OI`}
              />
              
              {/* Put OI Line (Red) */}
              <Line 
                type="monotone" 
                dataKey="putOI" 
                stroke="#ef4444" 
                strokeWidth={3}
                dot={{ fill: '#ef4444', r: 4 }}
                activeDot={{ r: 6 }}
                name={`${selectedStrike} PE OI`}
              />

              {/* IV Change Annotations (Reference Dots) */}
              {ivAnnotations.map((ann, idx) => (
                <ReferenceDot
                  key={idx}
                  x={chartData[ann.index]?.time}
                  y={ann.type === 'CALL' ? chartData[ann.index]?.callOI : chartData[ann.index]?.putOI}
                  r={8}
                  fill={ann.color}
                  stroke="#fff"
                  strokeWidth={2}
                  label={{
                    value: ann.label,
                    position: 'top',
                    fill: ann.color,
                    fontSize: 10,
                    fontWeight: 700,
                  }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>

          {/* Help Text */}
          <div style={styles.helpText}>
            💡 <strong>How to read:</strong> Upward slope = OI building (accumulation), Downward slope = OI unwinding (exit). 
            Watch for divergence: if Call OI rises with price falling → writing/resistance. Put OI rises with price rising → hedging.
          </div>
        </>
      )}

    </div>
  );
};

const styles = {
  container: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '16px',
    padding: '24px',
    marginBottom: '24px',
    border: '1px solid rgba(148,163,184,0.1)',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '20px',
    flexWrap: 'wrap',
    gap: '16px',
  },
  headerLeft: {
    flex: 1,
  },
  title: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#f1f5f9',
    margin: '0 0 4px 0',
  },
  subtitle: {
    fontSize: '13px',
    color: '#64748b',
  },
  strikeSelector: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  label: {
    fontSize: '13px',
    color: '#94a3b8',
    fontWeight: '600',
  },
  select: {
    padding: '8px 16px',
    background: 'rgba(30,41,59,0.5)',
    border: '2px solid rgba(59,130,246,0.3)',
    borderRadius: '8px',
    color: '#f1f5f9',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    outline: 'none',
  },
  emptyState: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '60px 20px',
    textAlign: 'center',
  },
  emptyIcon: {
    fontSize: '48px',
    marginBottom: '16px',
  },
  emptyText: {
    fontSize: '16px',
    color: '#e2e8f0',
    fontWeight: '600',
    marginBottom: '8px',
  },
  emptyHint: {
    fontSize: '13px',
    color: '#64748b',
  },
  statsBar: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '12px',
    marginBottom: '16px',
    padding: '12px',
    background: 'rgba(30,41,59,0.5)',
    borderRadius: '8px',
  },
  stat: {
    display: 'flex',
    flexDirection: 'column',
    gap: '2px',
  },
  statLabel: {
    fontSize: '11px',
    color: '#64748b',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  statValue: {
    fontSize: '15px',
    fontWeight: '800',
  },
  annotationsBar: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '16px',
    padding: '10px',
    background: 'rgba(124,58,237,0.08)',
    borderRadius: '8px',
    border: '1px solid rgba(124,58,237,0.2)',
  },
  annotationsTitle: {
    fontSize: '12px',
    color: '#a78bfa',
    fontWeight: '700',
  },
  annotationBadge: {
    fontSize: '11px',
    padding: '3px 8px',
    borderRadius: '12px',
    border: '1px solid',
    fontWeight: '700',
    background: 'rgba(0,0,0,0.2)',
  },
  helpText: {
    marginTop: '16px',
    padding: '12px',
    background: 'rgba(59,130,246,0.08)',
    borderRadius: '8px',
    fontSize: '12px',
    color: '#94a3b8',
    lineHeight: '1.6',
  },
  tooltip: {
    background: 'rgba(15,23,42,0.95)',
    border: '1px solid rgba(148,163,184,0.2)',
    borderRadius: '8px',
    padding: '10px',
    backdropFilter: 'blur(8px)',
  },
  tooltipTime: {
    fontSize: '11px',
    color: '#64748b',
    marginBottom: '6px',
    fontWeight: '700',
  },
  tooltipRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
    marginBottom: '4px',
    fontSize: '12px',
  },
  tooltipLabel: {
    color: '#94a3b8',
  },
  tooltipValue: {
    color: '#f1f5f9',
    fontWeight: '700',
  },
  tooltipIV: {
    fontSize: '10px',
    color: '#64748b',
    marginLeft: 'auto',
  },
};

export default StrikeOITracker;
