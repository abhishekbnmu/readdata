import React, { useEffect, useMemo, useState } from 'react';
import {
  getExpiryCalendar,
  getExpiryCoverage,
  createOrUpdateExpiryDate,
  bulkGenerateExpiries,
  deleteExpiryDate,
} from '../utils/dbApi';

const API_URLS_STORAGE_KEY = 'options_dashboard_api_urls_v1';

const NSE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatIsoToNseExpiry = (isoDate) => {
  const raw = String(isoDate || '').trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return '';
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return '';
  return `${String(day).padStart(2, '0')}-${NSE_MONTHS[month - 1]}-${year}`;
};

const buildNseOptionChainUrl = (isoDate) => {
  const formatted = formatIsoToNseExpiry(isoDate);
  if (!formatted) return '';
  return `https://www.nseindia.com/api/option-chain-v3?type=Indices&symbol=NIFTY&expiry=${encodeURIComponent(formatted)}`;
};

const ExpiryManagerPage = () => {
  const [rows, setRows] = useState([]);
  const [coverage, setCoverage] = useState(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const [formDate, setFormDate] = useState('');
  const [formIsMonthly, setFormIsMonthly] = useState(false);
  const [formAutoSlot, setFormAutoSlot] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [monthsForward, setMonthsForward] = useState(2);
  const [editingDate, setEditingDate] = useState('');

  const [weeklyDate, setWeeklyDate] = useState('');
  const [monthlyDate, setMonthlyDate] = useState('');
  const [nextMonthDate, setNextMonthDate] = useState('');

  const loadState = async () => {
    const [calendarRes, coverageRes] = await Promise.all([
      getExpiryCalendar(),
      getExpiryCoverage(45),
    ]);
    const list = Array.isArray(calendarRes?.rows) ? calendarRes.rows : [];
    setRows(list);
    setCoverage(coverageRes || null);
  };

  useEffect(() => {
    let mounted = true;
    const run = async () => {
      try {
        await loadState();
      } catch (error) {
        if (mounted) setStatus(`ERROR: ${error.message}`);
      }
    };
    run();
    const t = setInterval(run, 3 * 60 * 1000);
    return () => {
      mounted = false;
      clearInterval(t);
    };
  }, []);

  const sortedRows = useMemo(
    () =>
      [...rows].sort((a, b) =>
        String(a?.ExpiryDate || '').localeCompare(String(b?.ExpiryDate || ''))
      ),
    [rows]
  );

  useEffect(() => {
    if (!sortedRows.length) return;
    const normalized = sortedRows.map((r) => ({
      date: String(r?.ExpiryDate || '').slice(0, 10),
      isMonthly: Number(r?.IsMonthly) === 1,
    }));
    const weekly = normalized.find((r) => !r.isMonthly) || normalized[0];
    const monthlyList = normalized.filter((r) => r.isMonthly);
    const monthly = monthlyList[0] || normalized[0];
    const nextMonthly = monthlyList[1] || normalized[1] || monthly || normalized[0];
    if (!weeklyDate && weekly?.date) setWeeklyDate(weekly.date);
    if (!monthlyDate && monthly?.date) setMonthlyDate(monthly.date);
    if (!nextMonthDate && nextMonthly?.date) setNextMonthDate(nextMonthly.date);
    if (!formDate && weekly?.date) setFormDate(weekly.date);
  }, [sortedRows, weeklyDate, monthlyDate, nextMonthDate, formDate]);

  const handleSave = async () => {
    if (!formDate) {
      setStatus('ERROR: Expiry date is required');
      return;
    }
    try {
      setBusy(true);
      await createOrUpdateExpiryDate({
        expiryDate: formDate,
        isMonthly: formIsMonthly ? 1 : 0,
        autoSlot: formAutoSlot || null,
        notes: formNotes || null,
      });
      await loadState();
      setStatus(`OK: ${editingDate ? 'Updated' : 'Saved'} ${formDate}`);
      setEditingDate('');
    } catch (error) {
      setStatus(`ERROR: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleGenerate = async () => {
    const startDate = formDate || new Date().toISOString().slice(0, 10);
    try {
      setBusy(true);
      const result = await bulkGenerateExpiries({
        startDate,
        monthsForward: Math.max(1, Math.min(6, Number(monthsForward) || 2)),
      });
      await loadState();
      setStatus(`OK: Inserted ${result?.inserted?.length || 0} expiry rows`);
    } catch (error) {
      setStatus(`ERROR: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (date) => {
    if (!date) return;
    try {
      setBusy(true);
      await deleteExpiryDate(date);
      await loadState();
      setStatus(`OK: Deleted ${date}`);
      if (editingDate === date) {
        setEditingDate('');
        setFormDate('');
        setFormIsMonthly(false);
        setFormAutoSlot('');
        setFormNotes('');
      }
    } catch (error) {
      setStatus(`ERROR: ${error.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleEdit = (row) => {
    const date = String(row?.ExpiryDate || '').slice(0, 10);
    setEditingDate(date);
    setFormDate(date);
    setFormIsMonthly(Number(row?.IsMonthly) === 1);
    setFormAutoSlot(String(row?.AutoSlot || ''));
    setFormNotes(String(row?.Notes || ''));
  };

  const applyDatesToDashboardUrls = () => {
    const payload = {
      weekly: buildNseOptionChainUrl(weeklyDate),
      monthly: buildNseOptionChainUrl(monthlyDate),
      nextMonth: buildNseOptionChainUrl(nextMonthDate),
    };
    window.localStorage.setItem(API_URLS_STORAGE_KEY, JSON.stringify(payload));
    setStatus('OK: Dashboard API URLs saved from selected expiry dates');
  };

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Expiry Manager</h1>
          <div style={styles.subTitle}>
            Configure expiry dates and generate NSE option-chain URLs in required format.
          </div>
        </div>
        <div style={styles.headerActions}>
          <a
            href="https://www.nseindia.com/option-chain"
            target="_blank"
            rel="noreferrer noopener"
            style={styles.linkBtn}
          >
            Open NSE Option Chain
          </a>
          <button
            type="button"
            onClick={() => window.location.assign(`${window.location.pathname}`)}
            style={styles.backBtn}
          >
            Back Dashboard
          </button>
        </div>
      </div>

      <div style={styles.card}>
        <div style={styles.rowWrap}>
          <div style={styles.rowItem}>
            <label style={styles.label}>Expiry Date</label>
            <input
              type="date"
              value={formDate}
              onChange={(e) => setFormDate(e.target.value)}
              style={styles.input}
            />
          </div>
          <div style={styles.rowItem}>
            <label style={styles.label}>Months Forward</label>
            <input
              type="number"
              min="1"
              max="6"
              step="1"
              value={monthsForward}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v)) return;
                setMonthsForward(Math.max(1, Math.min(6, Math.round(v))));
              }}
              style={styles.input}
            />
          </div>
          <div style={styles.rowItemCheckbox}>
            <label style={styles.checkboxLabel}>
              <input
                type="checkbox"
                checked={formIsMonthly}
                onChange={(e) => setFormIsMonthly(e.target.checked)}
              />
              <span>Mark as Monthly</span>
            </label>
          </div>
          <div style={styles.rowItem}>
            <label style={styles.label}>Active Auto Slot</label>
            <select
              value={formAutoSlot}
              onChange={(e) => setFormAutoSlot(e.target.value)}
              style={styles.input}
            >
              <option value="">None</option>
              <option value="WEEKLY">WEEKLY</option>
              <option value="MONTHLY">MONTHLY</option>
              <option value="NEXT_MONTH">NEXT_MONTH</option>
            </select>
          </div>
        </div>

        <div style={styles.rowItemFull}>
          <label style={styles.label}>Notes</label>
          <input
            type="text"
            value={formNotes}
            onChange={(e) => setFormNotes(e.target.value)}
            placeholder="Optional notes"
            style={styles.input}
          />
        </div>

        <div style={styles.buttonRow}>
          <button type="button" onClick={handleSave} disabled={busy} style={styles.primaryBtn}>
            {editingDate ? 'Update Expiry' : 'Save Expiry'}
          </button>
          <button type="button" onClick={handleGenerate} disabled={busy} style={styles.secondaryBtn}>
            Generate Future Expiries
          </button>
          <button type="button" onClick={loadState} disabled={busy} style={styles.secondaryBtn}>
            Refresh List
          </button>
        </div>

        <div style={styles.coverageRow}>
          Coverage: <strong>{coverage?.status || 'N/A'}</strong>
          {coverage?.daysForward != null ? ` | Days Forward: ${coverage.daysForward}` : ''}
        </div>
      </div>

      <div style={styles.card}>
        <div style={styles.sectionTitle}>Build Dashboard API URLs</div>
        <div style={styles.rowWrap}>
          <div style={styles.rowItem}>
            <label style={styles.label}>Weekly Date</label>
            <select value={weeklyDate} onChange={(e) => setWeeklyDate(e.target.value)} style={styles.input}>
              {sortedRows.map((r) => {
                const d = String(r?.ExpiryDate || '').slice(0, 10);
                return <option key={`w-${d}`} value={d}>{`${d} (${formatIsoToNseExpiry(d)})`}</option>;
              })}
            </select>
          </div>
          <div style={styles.rowItem}>
            <label style={styles.label}>Monthly Date</label>
            <select value={monthlyDate} onChange={(e) => setMonthlyDate(e.target.value)} style={styles.input}>
              {sortedRows.map((r) => {
                const d = String(r?.ExpiryDate || '').slice(0, 10);
                return <option key={`m-${d}`} value={d}>{`${d} (${formatIsoToNseExpiry(d)})`}</option>;
              })}
            </select>
          </div>
          <div style={styles.rowItem}>
            <label style={styles.label}>Next Month Date</label>
            <select value={nextMonthDate} onChange={(e) => setNextMonthDate(e.target.value)} style={styles.input}>
              {sortedRows.map((r) => {
                const d = String(r?.ExpiryDate || '').slice(0, 10);
                return <option key={`n-${d}`} value={d}>{`${d} (${formatIsoToNseExpiry(d)})`}</option>;
              })}
            </select>
          </div>
        </div>
        <div style={styles.buttonRow}>
          <button type="button" onClick={applyDatesToDashboardUrls} style={styles.primaryBtn}>
            Save URLs to Dashboard
          </button>
        </div>
        <div style={styles.preview}>
          <div style={styles.previewLine}>Weekly: {buildNseOptionChainUrl(weeklyDate) || 'N/A'}</div>
          <div style={styles.previewLine}>Monthly: {buildNseOptionChainUrl(monthlyDate) || 'N/A'}</div>
          <div style={styles.previewLine}>Next Month: {buildNseOptionChainUrl(nextMonthDate) || 'N/A'}</div>
        </div>
      </div>

      <div style={styles.card}>
        <div style={styles.sectionTitle}>Configured Expiry Dates</div>
        <div style={styles.tableWrap}>
          <table style={styles.table}>
            <thead>
              <tr>
                <th style={styles.th}>Date</th>
                <th style={styles.th}>Type</th>
                <th style={styles.th}>Active</th>
                <th style={styles.th}>NSE Format</th>
                <th style={styles.th}>Notes</th>
                <th style={styles.th}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {sortedRows.map((row) => {
                const date = String(row?.ExpiryDate || '').slice(0, 10);
                return (
                  <tr key={date}>
                    <td style={styles.td}>{date}</td>
                    <td style={styles.td}>{Number(row?.IsMonthly) === 1 ? 'Monthly' : 'Weekly'}</td>
                    <td style={styles.td}>{row?.AutoSlot || '-'}</td>
                    <td style={styles.td}>{formatIsoToNseExpiry(date)}</td>
                    <td style={styles.td}>{row?.Notes || '-'}</td>
                    <td style={styles.tdActions}>
                      <button type="button" onClick={() => handleEdit(row)} style={styles.editBtn}>Edit</button>
                      <button type="button" onClick={() => handleDelete(date)} disabled={busy} style={styles.deleteBtn}>Delete</button>
                    </td>
                  </tr>
                );
              })}
              {sortedRows.length === 0 && (
                <tr>
                  <td style={styles.tdEmpty} colSpan={6}>No expiry dates configured.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {status ? <div style={styles.status}>{status}</div> : null}
    </div>
  );
};

const styles = {
  page: { minHeight: '100vh', background: '#0a0e27', padding: '20px', maxWidth: '1300px', margin: '0 auto', color: '#e2e8f0' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '14px', flexWrap: 'wrap', marginBottom: '16px' },
  title: { margin: 0, fontSize: '30px', fontWeight: 800 },
  subTitle: { marginTop: '4px', color: '#94a3b8', fontSize: '14px' },
  headerActions: { display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' },
  linkBtn: { color: '#93c5fd', textDecoration: 'none', fontWeight: 700, border: '1px solid rgba(59,130,246,0.35)', borderRadius: '8px', padding: '10px 12px', background: 'rgba(15,23,42,0.5)' },
  backBtn: { padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.3)', background: '#1e293b', color: '#e2e8f0', cursor: 'pointer', fontWeight: 700 },
  card: { background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', border: '1px solid rgba(148,163,184,0.2)', borderRadius: '12px', padding: '14px', marginBottom: '14px' },
  sectionTitle: { fontSize: '16px', fontWeight: 800, marginBottom: '10px', color: '#10b981' },
  rowWrap: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px' },
  rowItem: { display: 'grid', gap: '6px' },
  rowItemFull: { marginTop: '10px', display: 'grid', gap: '6px' },
  rowItemCheckbox: { display: 'flex', alignItems: 'flex-end' },
  label: { fontSize: '12px', fontWeight: 700, color: '#93c5fd' },
  input: { width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(59,130,246,0.35)', background: 'rgba(15,23,42,0.6)', color: '#e2e8f0' },
  checkboxLabel: { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', fontWeight: 700, marginBottom: '10px' },
  buttonRow: { marginTop: '10px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' },
  primaryBtn: { padding: '10px 14px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)', color: 'white', fontWeight: 700, cursor: 'pointer' },
  secondaryBtn: { padding: '10px 14px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.3)', background: '#1e293b', color: '#e2e8f0', fontWeight: 700, cursor: 'pointer' },
  coverageRow: { marginTop: '10px', fontSize: '13px', color: '#cbd5e1' },
  preview: { marginTop: '10px', padding: '10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.25)', background: 'rgba(15,23,42,0.55)' },
  previewLine: { fontSize: '12px', color: '#cbd5e1', marginBottom: '4px', wordBreak: 'break-all' },
  tableWrap: { overflowX: 'auto' },
  table: { width: '100%', borderCollapse: 'collapse' },
  th: { textAlign: 'left', fontSize: '12px', color: '#93c5fd', fontWeight: 800, padding: '8px', borderBottom: '1px solid rgba(148,163,184,0.25)' },
  td: { fontSize: '13px', color: '#e2e8f0', padding: '8px', borderBottom: '1px solid rgba(148,163,184,0.12)' },
  tdActions: { fontSize: '13px', color: '#e2e8f0', padding: '8px', borderBottom: '1px solid rgba(148,163,184,0.12)', display: 'flex', gap: '8px' },
  tdEmpty: { textAlign: 'center', color: '#94a3b8', fontSize: '13px', padding: '12px' },
  editBtn: { padding: '6px 10px', borderRadius: '6px', border: '1px solid rgba(59,130,246,0.4)', background: 'rgba(30,64,175,0.25)', color: '#bfdbfe', fontWeight: 700, cursor: 'pointer' },
  deleteBtn: { padding: '6px 10px', borderRadius: '6px', border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(127,29,29,0.4)', color: '#fecaca', fontWeight: 700, cursor: 'pointer' },
  status: { marginTop: '10px', fontSize: '13px', fontWeight: 700, color: '#e2e8f0' },
};

export default ExpiryManagerPage;
