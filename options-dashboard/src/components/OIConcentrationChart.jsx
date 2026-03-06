import React from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const OIConcentrationChart = ({ data, spotPrice }) => {
  if (!data || data.length === 0) return null;

  // Prepare data for chart
  const chartData = data
    .filter(item => item.concentration > 1) // Only show significant concentrations
    .sort((a, b) => a.strike - b.strike)
    .map(item => ({
      strike: item.strike.toLocaleString(),
      concentration: parseFloat(item.concentration.toFixed(2)),
      zone: item.zone,
      isATM: spotPrice ? Math.abs(item.strike - spotPrice) < 100 : false,
    }));

  const CustomTooltip = ({ active, payload }) => {
    if (active && payload && payload.length) {
      const data = payload[0].payload;
      return (
        <div style={styles.tooltip}>
          <div style={styles.tooltipTitle}>Strike: {data.strike}</div>
          <div style={styles.tooltipValue}>
            Concentration: {data.concentration}%
          </div>
          <div style={styles.tooltipZone}>
            Zone: {data.zone}
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>📊 OI Concentration Zones</h3>
        <div style={styles.legend}>
          <div style={styles.legendItem}>
            <div style={{ ...styles.legendDot, background: '#ef4444' }} />
            <span style={styles.legendText}>Heavy (&gt;5%)</span>
          </div>
          <div style={styles.legendItem}>
            <div style={{ ...styles.legendDot, background: '#f59e0b' }} />
            <span style={styles.legendText}>Medium (2-5%)</span>
          </div>
          <div style={styles.legendItem}>
            <div style={{ ...styles.legendDot, background: '#60a5fa' }} />
            <span style={styles.legendText}>ATM</span>
          </div>
        </div>
      </div>

      <ResponsiveContainer width="100%" height={300}>
        <LineChart data={chartData} margin={{ top: 8, right: 16, left: 8, bottom: 60 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" />
          <XAxis 
            dataKey="strike" 
            stroke="#94a3b8"
            tick={{ fill: '#94a3b8', fontSize: 12 }}
            angle={-45}
            textAnchor="end"
            height={80}
          />
          <YAxis 
            stroke="#94a3b8"
            tick={{ fill: '#94a3b8', fontSize: 12 }}
            label={{ value: 'Concentration %', angle: -90, position: 'insideLeft', fill: '#94a3b8' }}
          />
          <Tooltip content={<CustomTooltip />} />
          <Line
            type="monotone"
            dataKey="concentration"
            name="Concentration %"
            stroke="#60a5fa"
            strokeWidth={2}
            dot={{ r: 4, fill: '#60a5fa' }}
            activeDot={{ r: 6 }}
            connectNulls
          />
        </LineChart>
      </ResponsiveContainer>

      <div style={styles.info}>
        <div style={styles.infoIcon}>💡</div>
        <div style={styles.infoText}>
          High OI concentration indicates key price levels where institutional traders have positioned themselves. 
          These act as magnets during expiry.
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
  legend: {
    display: 'flex',
    gap: '16px',
  },
  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '6px',
  },
  legendDot: {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
  },
  legendText: {
    fontSize: '12px',
    color: '#cbd5e1',
  },
  tooltip: {
    background: 'rgba(15, 23, 42, 0.95)',
    border: '1px solid rgba(148, 163, 184, 0.2)',
    borderRadius: '8px',
    padding: '12px',
    backdropFilter: 'blur(10px)',
  },
  tooltipTitle: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#f1f5f9',
    marginBottom: '6px',
  },
  tooltipValue: {
    fontSize: '13px',
    color: '#60a5fa',
    marginBottom: '4px',
  },
  tooltipZone: {
    fontSize: '12px',
    color: '#94a3b8',
  },
  info: {
    display: 'flex',
    gap: '12px',
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
    marginTop: '20px',
  },
  infoIcon: {
    fontSize: '20px',
    flexShrink: 0,
  },
  infoText: {
    fontSize: '13px',
    color: '#cbd5e1',
    lineHeight: '1.5',
  },
};

export default OIConcentrationChart;
