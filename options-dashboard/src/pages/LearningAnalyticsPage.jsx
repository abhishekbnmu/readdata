import React, { useEffect, useMemo, useState } from 'react';
import { getAdaptiveSignalProfile } from '../utils/dbApi';

const numberOrDash = (value, digits = 2) => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toFixed(digits) : '--';
};

const intOrDash = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? n.toLocaleString() : '--';
};

const bucketRows = (obj) => {
  const entries = Object.entries(obj || {});
  return entries
    .map(([key, val]) => ({ key, ...(val || {}) }))
    .sort((a, b) => Number(b.totalTrades || 0) - Number(a.totalTrades || 0));
};

const MetricsCard = ({ title, stats }) => (
  <div style={styles.card}>
    <div style={styles.cardTitle}>{title}</div>
    <div style={styles.grid}>
      <div style={styles.metric}><span>Total</span><strong>{intOrDash(stats?.totalTrades)}</strong></div>
      <div style={styles.metric}><span>Win Rate</span><strong>{numberOrDash(stats?.winRate)}%</strong></div>
      <div style={styles.metric}><span>Expectancy</span><strong>{numberOrDash(stats?.expectancy)}</strong></div>
      <div style={styles.metric}><span>Multiplier</span><strong>{numberOrDash(stats?.adaptiveMultiplier, 3)}</strong></div>
      <div style={styles.metric}><span>Guard</span><strong>{stats?.tradeBlock ? 'BLOCKED' : 'OPEN'}</strong></div>
    </div>
  </div>
);

const BucketTable = ({ title, rows }) => (
  <div style={styles.card}>
    <div style={styles.cardTitle}>{title}</div>
    <div style={styles.tableWrap}>
      <table style={styles.table}>
        <thead>
          <tr>
            <th style={styles.th}>Bucket</th>
            <th style={styles.th}>Trades</th>
            <th style={styles.th}>Win %</th>
            <th style={styles.th}>Expectancy</th>
            <th style={styles.th}>Multiplier</th>
            <th style={styles.th}>Guard</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 && (
            <tr>
              <td style={styles.td} colSpan={6}>No data</td>
            </tr>
          )}
          {rows.map((row) => (
            <tr key={row.key}>
              <td style={styles.td}>{row.key}</td>
              <td style={styles.td}>{intOrDash(row.totalTrades)}</td>
              <td style={styles.td}>{numberOrDash(row.winRate)}%</td>
              <td style={styles.td}>{numberOrDash(row.expectancy)}</td>
              <td style={styles.td}>{numberOrDash(row.adaptiveMultiplier, 3)}</td>
              <td style={styles.td}>{row.tradeBlock ? 'BLOCKED' : 'OPEN'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </div>
);

const SideSection = ({ label, data }) => {
  const regimeRows = useMemo(() => bucketRows(data?.byRegime), [data]);
  const flowRows = useMemo(() => bucketRows(data?.byFlowBias), [data]);
  const ivRows = useMemo(() => bucketRows(data?.byIvBucket), [data]);

  return (
    <section style={styles.section}>
      <h2 style={styles.h2}>{label}</h2>
      <MetricsCard title="Overall Stats" stats={data?.overall} />
      <BucketTable title="By Market Regime" rows={regimeRows} />
      <BucketTable title="By Flow Bias" rows={flowRows} />
      <BucketTable title="By IV Bucket" rows={ivRows} />
    </section>
  );
};

const ModelCard = ({ model }) => (
  <div style={styles.card}>
    <div style={styles.cardTitle}>Model Learning (Train/Test Gate)</div>
    <div style={styles.grid}>
      <div style={styles.metric}><span>Enabled</span><strong>{model?.enabled ? 'YES' : 'NO'}</strong></div>
      <div style={styles.metric}><span>Sample</span><strong>{intOrDash(model?.sampleSize)}</strong></div>
      <div style={styles.metric}><span>Threshold</span><strong>{numberOrDash(model?.threshold, 2)}</strong></div>
      <div style={styles.metric}><span>Test Uplift</span><strong>{numberOrDash(model?.upliftExpectancy, 3)}</strong></div>
      <div style={styles.metric}><span>Reason</span><strong>{model?.reason || 'Gate passed'}</strong></div>
    </div>
    <div style={{ marginTop: '10px', color: '#94a3b8', fontSize: '12px' }}>
      CE Floor: {model?.optimizedParameters?.BUY_CE?.enabled ? model.optimizedParameters.BUY_CE.bestFloor : '--'} |
      PE Floor: {model?.optimizedParameters?.BUY_PE?.enabled ? model.optimizedParameters.BUY_PE.bestFloor : '--'}
    </div>
  </div>
);

const LearningAnalyticsPage = () => {
  const [days, setDays] = useState(90);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [payload, setPayload] = useState(null);

  const load = async (lookbackDays) => {
    setLoading(true);
    setError('');
    try {
      const response = await getAdaptiveSignalProfile(lookbackDays);
      if (!response?.ok) throw new Error('Adaptive profile request failed');
      setPayload(response);
    } catch (e) {
      setError(e.message || 'Failed to load adaptive profile');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load(days);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refresh = () => load(days);
  const profile = payload?.profile || {};

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1 style={styles.h1}>Learning Analytics</h1>
        <div style={styles.controls}>
          <label style={styles.label}>Lookback Days</label>
          <input
            type="number"
            min={7}
            max={3650}
            value={days}
            onChange={(e) => setDays(Math.max(7, Math.min(3650, Number(e.target.value) || 90)))}
            style={styles.input}
          />
          <button onClick={refresh} style={styles.button} disabled={loading}>
            {loading ? 'Loading...' : 'Refresh'}
          </button>
        </div>
      </div>

      <div style={styles.meta}>
        <span>Closed Signals: {intOrDash(payload?.closedSignals)}</span>
        <span>Lookback: {payload?.lookbackDays ?? days} days</span>
      </div>

      {error && <div style={styles.error}>{error}</div>}
      <ModelCard model={profile.MODEL} />

      <SideSection label="All Signals" data={profile.ALL} />
      <SideSection label="BUY_CE" data={profile.BUY_CE} />
      <SideSection label="BUY_PE" data={profile.BUY_PE} />
    </div>
  );
};

const styles = {
  page: { minHeight: '100vh', background: '#0b1220', color: '#e2e8f0', padding: '24px', fontFamily: 'Segoe UI, Arial, sans-serif' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '12px' },
  h1: { margin: 0, fontSize: '28px', color: '#f8fafc' },
  h2: { margin: '0 0 12px 0', fontSize: '20px', color: '#cbd5e1' },
  section: { marginTop: '20px' },
  controls: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  label: { fontSize: '12px', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' },
  input: { width: '110px', padding: '8px', borderRadius: '8px', border: '1px solid #334155', background: '#111827', color: '#e2e8f0' },
  button: { padding: '9px 14px', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, cursor: 'pointer' },
  meta: { display: 'flex', gap: '16px', color: '#94a3b8', fontSize: '13px', marginBottom: '10px' },
  error: { marginTop: '10px', color: '#fca5a5' },
  card: { background: '#111827', border: '1px solid #1f2937', borderRadius: '12px', padding: '14px', marginBottom: '12px' },
  cardTitle: { fontSize: '15px', fontWeight: 700, color: '#93c5fd', marginBottom: '10px' },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '10px' },
  metric: { display: 'flex', flexDirection: 'column', gap: '4px', background: '#0f172a', border: '1px solid #1e293b', borderRadius: '8px', padding: '8px' },
  tableWrap: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: '13px' },
  th: { textAlign: 'left', padding: '8px', borderBottom: '1px solid #334155', color: '#93c5fd' },
  td: { padding: '8px', borderBottom: '1px solid #1f2937', color: '#e2e8f0' },
};

export default LearningAnalyticsPage;
