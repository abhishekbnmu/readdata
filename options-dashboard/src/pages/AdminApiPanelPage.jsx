import React, { useMemo, useState } from 'react';

const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

const API_DOCS = [
  { method: 'GET', path: '/health', purpose: 'Server/database health check.', sample: null },
  { method: 'POST', path: '/external/fetch-option-chain', purpose: 'Fetch NSE option-chain via backend proxy.', sample: { url: 'https://www.nseindia.com/api/option-chain-v3?type=Indices&symbol=NIFTY&expiry=10-Mar-2026' } },
  { method: 'POST', path: '/snapshots/import', purpose: 'Import parsed option chain rows into DB.', sample: { expiryType: 'WEEKLY', fileName: 'WEEKLY_API_10-Mar-2026', fileLastModified: '2026-03-03T10:00:00.000Z', sourceFolder: 'API_URL', underlyingValue: 25364.5, previousClose: 25420.1, rows: [] } },
  { method: 'GET', path: '/snapshots/latest/WEEKLY', purpose: 'Get latest weekly snapshot + rows.', sample: null },
  { method: 'GET', path: '/snapshots/latest/MONTHLY', purpose: 'Get latest monthly snapshot + rows.', sample: null },
  { method: 'GET', path: '/snapshots/latest/NEXT_MONTH', purpose: 'Get latest next-month snapshot + rows.', sample: null },
  { method: 'POST', path: '/signals/decision-log', purpose: 'Persist every evaluated decision (BUY/NO_TRADE/HOLD).', sample: { expiryType: 'MONTHLY', signal: { signal: 'NO_TRADE', reason: 'Manual test decision' }, spotPrice: 25364.5, snapshotCount: 3, dataAgeMinutes: 1.1, source: 'dashboard' } },
  { method: 'POST', path: '/signals/log', purpose: 'Persist only BUY trade signals into trade table.', sample: { expiryType: 'MONTHLY', signal: { signal: 'BUY_CE', strike: 25500, entryPrice: 120, stoploss: 90, target1: 140, target2: 160, target3: 185, confidence: 72, strength: 'MODERATE_TREND' }, spotPrice: 25364.5, snapshotCount: 3, dataAgeMinutes: 1.1, source: 'dashboard' } },
  { method: 'GET', path: '/signals/decision-log?days=1&limit=200', purpose: 'Read decision logs.', sample: null },
  { method: 'GET', path: '/signals/stats?days=30', purpose: 'Closed-trade performance and sharpe stats.', sample: null },
  { method: 'GET', path: '/signals/adaptive-profile?days=90', purpose: 'Adaptive profile currently in use.', sample: null },
  { method: 'GET', path: '/signals/learning-state?runs=20', purpose: 'Self-learning state + recent runs.', sample: null },
  { method: 'POST', path: '/signals/learning/run-now', purpose: 'Run self-learning cycle manually now.', sample: {} },
  { method: 'POST', path: '/signals/evaluate-open', purpose: 'Evaluate open signals for closure logic.', sample: { expiryType: 'MONTHLY' } },
  { method: 'GET', path: '/signals/risk-state', purpose: 'Daily risk guard metrics/block state.', sample: null },
  { method: 'GET', path: '/signals/export-csv?days=30', purpose: 'Export trade records CSV.', sample: null },
  { method: 'GET', path: '/expiry', purpose: 'List configured expiry calendar.', sample: null },
  { method: 'POST', path: '/expiry', purpose: 'Create/update expiry row and optional AutoSlot.', sample: { expiryDate: '2026-03-30', isMonthly: 1, autoSlot: 'MONTHLY', notes: 'Monthly test' } },
  { method: 'POST', path: '/expiry/bulk', purpose: 'Generate and insert Thursday expiries in bulk.', sample: { startDate: '2026-03-01', monthsForward: 2 } },
  { method: 'DELETE', path: '/expiry/2026-03-30', purpose: 'Delete expiry row (blocked if open trade exists).', sample: null },
  { method: 'GET', path: '/expiry/coverage?minForwardDays=45', purpose: 'Check expiry coverage health.', sample: null },
  { method: 'POST', path: '/market/vix/fetch', purpose: 'Fetch and persist latest India VIX.', sample: {} },
  { method: 'GET', path: '/market/vix/latest', purpose: 'Read latest India VIX row.', sample: null },
  { method: 'GET', path: '/market/vix/history?limit=200', purpose: 'Read India VIX history.', sample: null },
  { method: 'POST', path: '/alerts/send-signal-email', purpose: 'Send Gmail alert for BUY signal.', sample: { expiryType: 'MONTHLY', signalTime: '2026-03-03T10:00:00.000Z', spotPrice: 25364.5, toEmails: ['abhishekbnmu@gmail.com'], signal: { signal: 'BUY_CE', strike: 25500, entryPrice: 120, stoploss: 90, target1: 140, target2: 160, target3: 185, confidence: 72, strength: 'MODERATE_TREND', message: 'Manual email test' } } },
];

const AdminApiPanelPage = () => {
  const [method, setMethod] = useState('GET');
  const [path, setPath] = useState('/health');
  const [bodyText, setBodyText] = useState('{}');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');

  const endpointUrl = useMemo(() => `${API_BASE}${path}`, [path]);

  const useExample = (item) => {
    setMethod(item.method);
    setPath(item.path);
    setBodyText(item.sample ? JSON.stringify(item.sample, null, 2) : '{}');
    setResult('');
    setError('');
  };

  const callApi = async () => {
    setLoading(true);
    setError('');
    setResult('');
    try {
      const options = { method, headers: {} };
      if (method === 'POST' || method === 'PUT' || method === 'PATCH') {
        options.headers['Content-Type'] = 'application/json';
        options.body = bodyText?.trim() ? bodyText : '{}';
      }
      const res = await fetch(endpointUrl, options);
      const text = await res.text();
      let parsed = text;
      try {
        parsed = JSON.parse(text);
      } catch (_e) {}
      if (!res.ok) {
        throw new Error(typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2));
      }
      setResult(typeof parsed === 'string' ? parsed : JSON.stringify(parsed, null, 2));
    } catch (e) {
      setError(e.message || 'API call failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Admin API Panel</h1>
          <div style={styles.subTitle}>Reference + manual caller for backend APIs.</div>
        </div>
        <button type="button" onClick={() => window.location.assign(`${window.location.pathname}`)} style={styles.backBtn}>
          Back Dashboard
        </button>
      </div>

      <div style={styles.card}>
        <div style={styles.sectionTitle}>Live API Caller</div>
        <div style={styles.formRow}>
          <select value={method} onChange={(e) => setMethod(e.target.value)} style={styles.inputSmall}>
            <option>GET</option>
            <option>POST</option>
            <option>DELETE</option>
          </select>
          <input value={path} onChange={(e) => setPath(e.target.value)} style={styles.input} />
          <button type="button" onClick={callApi} style={styles.callBtn} disabled={loading}>
            {loading ? 'Calling...' : 'Call API'}
          </button>
        </div>
        <div style={styles.urlText}>URL: {endpointUrl}</div>
        <textarea value={bodyText} onChange={(e) => setBodyText(e.target.value)} rows={8} style={styles.textarea} />
        {error ? <pre style={styles.error}>{error}</pre> : null}
        {result ? <pre style={styles.result}>{result}</pre> : null}
      </div>

      <div style={styles.card}>
        <div style={styles.sectionTitle}>API Catalog (What + How)</div>
        <div style={styles.list}>
          {API_DOCS.map((item) => (
            <div key={`${item.method}-${item.path}`} style={styles.item}>
              <div style={styles.itemTop}>
                <span style={styles.badgeMethod}>{item.method}</span>
                <span style={styles.badgePath}>{item.path}</span>
                <button type="button" onClick={() => useExample(item)} style={styles.useBtn}>Use Example</button>
              </div>
              <div style={styles.purpose}>{item.purpose}</div>
              {item.sample ? <pre style={styles.sample}>{JSON.stringify(item.sample, null, 2)}</pre> : <div style={styles.sampleMuted}>No request body needed.</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

const styles = {
  page: { minHeight: '100vh', background: '#081228', color: '#e2e8f0', padding: '20px', maxWidth: '1350px', margin: '0 auto' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '16px' },
  title: { margin: 0, fontSize: '30px', fontWeight: 800 },
  subTitle: { marginTop: '4px', color: '#94a3b8', fontSize: '14px' },
  backBtn: { padding: '10px 12px', border: '1px solid rgba(148,163,184,0.4)', borderRadius: '8px', color: '#e2e8f0', background: '#1e293b', fontWeight: 700, cursor: 'pointer' },
  card: { background: 'linear-gradient(135deg,#0f172a 0%,#1e293b 100%)', border: '1px solid rgba(148,163,184,0.2)', borderRadius: '10px', padding: '14px', marginBottom: '12px' },
  sectionTitle: { color: '#93c5fd', fontWeight: 800, fontSize: '15px', marginBottom: '10px' },
  formRow: { display: 'grid', gridTemplateColumns: '110px 1fr 130px', gap: '8px', alignItems: 'center' },
  inputSmall: { padding: '10px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#0b162f', color: '#e2e8f0' },
  input: { padding: '10px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#0b162f', color: '#e2e8f0' },
  callBtn: { padding: '10px 10px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg,#3b82f6 0%,#8b5cf6 100%)', color: '#fff', fontWeight: 700, cursor: 'pointer' },
  urlText: { marginTop: '8px', marginBottom: '8px', color: '#94a3b8', fontSize: '12px' },
  textarea: { width: '100%', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#0b162f', color: '#e2e8f0', padding: '10px', fontFamily: 'Consolas, monospace' },
  error: { marginTop: '8px', background: 'rgba(127,29,29,0.45)', color: '#fecaca', border: '1px solid rgba(239,68,68,0.45)', borderRadius: '8px', padding: '10px', whiteSpace: 'pre-wrap' },
  result: { marginTop: '8px', background: 'rgba(15,23,42,0.65)', color: '#c7d2fe', border: '1px solid rgba(99,102,241,0.35)', borderRadius: '8px', padding: '10px', whiteSpace: 'pre-wrap' },
  list: { display: 'grid', gap: '10px' },
  item: { border: '1px solid rgba(148,163,184,0.2)', borderRadius: '8px', padding: '10px', background: 'rgba(2,6,23,0.35)' },
  itemTop: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' },
  badgeMethod: { fontSize: '11px', fontWeight: 800, color: '#fff', background: '#0ea5e9', borderRadius: '999px', padding: '3px 9px' },
  badgePath: { fontSize: '12px', color: '#bfdbfe', fontWeight: 700 },
  useBtn: { marginLeft: 'auto', padding: '6px 9px', borderRadius: '7px', border: '1px solid rgba(148,163,184,0.35)', background: '#1e293b', color: '#e2e8f0', fontSize: '12px', fontWeight: 700, cursor: 'pointer' },
  purpose: { fontSize: '13px', color: '#cbd5e1', marginBottom: '6px' },
  sample: { margin: 0, fontSize: '12px', color: '#a5b4fc', background: 'rgba(15,23,42,0.65)', border: '1px solid rgba(99,102,241,0.3)', borderRadius: '8px', padding: '8px', whiteSpace: 'pre-wrap' },
  sampleMuted: { fontSize: '12px', color: '#94a3b8' },
};

export default AdminApiPanelPage;

