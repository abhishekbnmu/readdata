import React, { useEffect, useMemo, useState } from 'react';
import { generateNiftyOptionSignal } from '../utils/niftyOptionEngine';
import { calculatePCR, findSupportResistance } from '../utils/optionAnalysis';
import {
  getAdaptiveSignalProfile,
  getExpiryCalendar,
  getLatestIndiaVix,
  getLatestOptionChainSnapshot,
  getSignalRiskState,
} from '../utils/dbApi';

const HIGHLIGHT_RED = '#ff2e2e';
const HIGHLIGHT_ORANGE = '#f59e0b';
const HIGHLIGHT_GREEN = '#16a34a';

const daysToExpiryFromIso = (isoDate) => {
  if (!isoDate) return 30;
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const exp = new Date(`${isoDate}T00:00:00.000Z`);
  if (Number.isNaN(exp.getTime())) return 30;
  const end = Date.UTC(exp.getUTCFullYear(), exp.getUTCMonth(), exp.getUTCDate());
  return Math.max(0, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
};

const toFlowCr = (v) => Number((Number(v || 0) / 10000000).toFixed(2));

const barColor = (score) => {
  if (score >= 70) return HIGHLIGHT_RED;
  if (score >= 50) return HIGHLIGHT_ORANGE;
  return HIGHLIGHT_GREEN;
};

const deriveAlert = (radar) => {
  const d = Number(radar?.downsideProbability || 0);
  const u = Number(radar?.upsideProbability || 0);
  const v = Number(radar?.volatilityProbability || 0);
  if (d >= 70 || u >= 70 || v >= 75) return 'HIGH';
  if (d >= 50 || u >= 50 || v >= 50) return 'MEDIUM';
  return 'NORMAL';
};

const computeIvPercentile = (rows, spot) => {
  if (!Array.isArray(rows) || rows.length === 0 || !Number.isFinite(Number(spot))) return 50;
  const atm = rows.reduce((best, curr) =>
    Math.abs(Number(curr.strike || 0) - Number(spot)) < Math.abs(Number(best.strike || 0) - Number(spot))
      ? curr
      : best
  );
  const callIv = Number(atm?.call?.iv || 14);
  const putIv = Number(atm?.put?.iv || 14);
  const avg = (callIv + putIv) / 2;
  return Math.min(100, Math.max(1, Math.round((avg / 14) * 50)));
};

const IntelligencePage = () => {
  const [bucket, setBucket] = useState('MONTHLY');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [signal, setSignal] = useState(null);
  const [meta, setMeta] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const [snapshotRes, expiryRes, vixRes, adaptiveRes, riskRes] = await Promise.all([
        getLatestOptionChainSnapshot(bucket),
        getExpiryCalendar(),
        getLatestIndiaVix(),
        getAdaptiveSignalProfile(90),
        getSignalRiskState(),
      ]);
      const rows = Array.isArray(snapshotRes?.rows) ? snapshotRes.rows : [];
      if (!rows.length) {
        setSignal(null);
        setMeta(null);
        setError(`No snapshot rows for ${bucket}`);
        return;
      }

      const snapshot = snapshotRes?.snapshot || {};
      const expiryCalendar = Array.isArray(expiryRes?.rows) ? expiryRes.rows : [];
      const slotRow = expiryCalendar.find((r) => String(r?.AutoSlot || '').toUpperCase() === bucket) || null;
      const expiryDate = slotRow ? String(slotRow.ExpiryDate || '').slice(0, 10) : null;
      const isMonthly = slotRow ? Number(slotRow.IsMonthly || 0) : Number(bucket === 'MONTHLY' ? 1 : 0);
      const daysToExpiry = daysToExpiryFromIso(expiryDate);

      const spot = Number(snapshot?.UnderlyingValue || snapshot?.underlyingValue || 0) || Number(rows[Math.floor(rows.length / 2)]?.strike || 0);
      const pcr = calculatePCR(rows) || { oiRatio: 1 };
      const walls = findSupportResistance(rows);
      const ivPercentile = computeIvPercentile(rows, spot);
      const vixValue = Number(vixRes?.row?.VixValue ?? vixRes?.row?.vixValue ?? 0) || null;
      const dataAgeMinutes = snapshot?.ImportedAt
        ? (Date.now() - new Date(snapshot.ImportedAt).getTime()) / 60000
        : null;

      const generated = generateNiftyOptionSignal({
        optionChain: rows,
        previousData: null,
        spotPrice: spot,
        pcr,
        walls,
        ivPercentile,
        daysToExpiry,
        expiryDate,
        isMonthly,
        expiryCalendar: expiryCalendar.map((r) => ({ ExpiryDate: r.ExpiryDate, IsMonthly: Number(r.IsMonthly || 0) })),
        snapshotCount: 3,
        dataAgeMinutes,
        adaptiveProfile: adaptiveRes?.profile || null,
        riskGuard: riskRes || null,
        indiaVix: vixValue,
      });

      setSignal(generated || null);
      setMeta({
        bucket,
        rows: rows.length,
        spot,
        expiryDate,
        daysToExpiry,
        isMonthly,
        ivPercentile,
      });
      setLastUpdated(new Date());
    } catch (e) {
      setError(e.message || 'Failed to load intelligence');
      setSignal(null);
      setMeta(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    const t = setInterval(load, 60 * 1000);
    return () => clearInterval(t);
  }, [bucket]);

  const radar = signal?.expansionRadar || {
    downsideProbability: 0,
    upsideProbability: 0,
    volatilityProbability: 0,
    dominanceRatio: 1,
  };
  const structuralMoveScore = Number(signal?.structuralMoveScore ?? radar?.structuralMoveScore ?? 0);
  const structuralAcceleration = Number(signal?.structuralAcceleration ?? radar?.acceleration ?? 0);
  const structuralRangeExpansion = Number(signal?.rangeExpansion ?? radar?.rangeExpansion ?? 0);
  const structuralColor = barColor(structuralMoveScore);
  const gammaPressureScore = Number(signal?.gammaPressureScore ?? radar?.gammaPressure ?? 0);
  const nearestGammaWall = signal?.nearestGammaWall;
  const oiImbalance = Number(signal?.oiImbalance ?? 0);
  const gammaPressureColor =
    gammaPressureScore > 40 ? HIGHLIGHT_RED : gammaPressureScore >= 25 ? HIGHLIGHT_ORANGE : '#94a3b8';
  const alert = deriveAlert(radar);
  const alertBanner = useMemo(() => {
    if (alert === 'NORMAL') return null;
    const bg = alert === 'HIGH' ? HIGHLIGHT_RED : HIGHLIGHT_ORANGE;
    const label = alert === 'HIGH' ? 'HIGH EXPANSION RISK DETECTED' : 'MEDIUM EXPANSION WARNING';
    return (
      <div style={{ ...styles.banner, background: bg }}>
        {label} | Downside: {radar.downsideProbability}% | Upside: {radar.upsideProbability}% | Volatility: {radar.volatilityProbability}%
      </div>
    );
  }, [alert, radar.downsideProbability, radar.upsideProbability, radar.volatilityProbability]);

  return (
    <div style={styles.page}>
      {alertBanner}
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Market Intelligence / Pressure Radar</h1>
          <div style={styles.subTitle}>Observational warning layer only. Trade engine remains unchanged.</div>
        </div>
        <div style={styles.actions}>
          <select value={bucket} onChange={(e) => setBucket(e.target.value)} style={styles.select}>
            <option value="WEEKLY">WEEKLY</option>
            <option value="MONTHLY">MONTHLY</option>
            <option value="NEXT_MONTH">NEXT_MONTH</option>
          </select>
          <button type="button" onClick={load} style={styles.btn}>Reload</button>
          <button type="button" onClick={() => window.location.assign(`${window.location.pathname}`)} style={styles.btnSecondary}>Back Dashboard</button>
        </div>
      </div>

      {loading && <div style={styles.card}>Loading intelligence...</div>}
      {!loading && error && <div style={styles.cardError}>{error}</div>}

      {!loading && !error && (
        <>
          <div style={styles.grid2}>
            <div style={styles.card}>
              <div style={styles.cardTitle}>Structural Regime Status</div>
              <div style={styles.kv}>Dealer Gamma Regime: <strong>{signal?.gammaRegime || signal?.regime || 'UNKNOWN'}</strong></div>
              <div style={styles.kv}>Structural Bias: <strong>{signal?.structuralBias || 'UNKNOWN'}</strong></div>
              <div style={styles.kv}>Market Regime: <strong>{signal?.marketRegime || 'UNKNOWN'}</strong></div>
            </div>
            <div style={styles.card}>
              <div style={styles.cardTitle}>Flow Dominance Box</div>
              <div style={styles.kv}>Dominance Ratio: <strong>{radar?.dominanceRatio ?? 1}</strong></div>
              <div style={styles.kv}>Net Flow (Cr): <strong>{toFlowCr(signal?.netFlow)}</strong></div>
              <div style={styles.kv}>Flow Bias: <strong>{signal?.flowBias || 'UNKNOWN'}</strong></div>
            </div>
            <div style={styles.card}>
              <div style={styles.cardTitle}>Silent Accumulation Box</div>
              <div style={styles.kv}>Detected: <strong>{signal?.silentAccumulation?.detected ? 'YES' : 'NO'}</strong></div>
              <div style={styles.kv}>Score: <strong>{signal?.silentAccumulation?.accumulationScore ?? 0}</strong></div>
              <div style={styles.kv}>Threshold: <strong>{signal?.silentAccumulation?.threshold ?? 0}</strong></div>
            </div>
            <div style={styles.card}>
              <div style={styles.cardTitle}>Gamma Instability Box</div>
              <div style={styles.kv}>Net GEX: <strong>{Number(signal?.gamma?.netGEX || 0).toFixed(2)}</strong></div>
              <div style={styles.kv}>Threshold: <strong>{Number(signal?.gamma?.gexThreshold || 0).toFixed(2)}</strong></div>
              <div style={styles.kv}>Gamma Bias: <strong>{signal?.gamma?.bias || 'UNKNOWN'}</strong></div>
            </div>
          </div>

          <div style={styles.card}>
            <div style={styles.cardTitle}>Structural Pressure</div>
            <div style={styles.kv}>
              Structural Move Score: <strong style={{ color: structuralColor }}>{structuralMoveScore.toFixed(2)}</strong>
            </div>
            <div style={styles.kv}>Acceleration: <strong>{structuralAcceleration.toFixed(2)}</strong></div>
            <div style={styles.kv}>Range Expansion: <strong>{structuralRangeExpansion.toFixed(2)}</strong></div>
            <div style={{ ...styles.kv, color: structuralMoveScore > 70 ? HIGHLIGHT_RED : structuralMoveScore >= 50 ? HIGHLIGHT_ORANGE : '#94a3b8', fontWeight: 700 }}>
              {structuralMoveScore > 70
                ? 'Institutional Pressure Building'
                : structuralMoveScore >= 50
                  ? 'Pressure Watch Zone'
                  : 'Structural Pressure Normal'}
            </div>
          </div>

          <div style={styles.card}>
            <div style={styles.cardTitle}>Dealer Gamma Pressure</div>
            <div style={styles.kv}>
              Gamma Pressure Score: <strong style={{ color: gammaPressureColor }}>{gammaPressureScore.toFixed(2)}</strong>
            </div>
            <div style={styles.kv}>
              Nearest Gamma Wall: <strong>{nearestGammaWall == null ? 'N/A' : Number(nearestGammaWall).toFixed(2)}</strong>
            </div>
            <div style={styles.kv}>OI Imbalance: <strong>{oiImbalance.toFixed(4)}</strong></div>
            <div style={{ ...styles.kv, color: gammaPressureColor, fontWeight: 700 }}>
              {gammaPressureScore > 40
                ? 'Dealer hedging pressure rising'
                : gammaPressureScore >= 25
                  ? 'Gamma pressure watch zone'
                  : 'Gamma pressure normal'}
            </div>
          </div>

          <div style={styles.card}>
            <div style={styles.cardTitle}>Big Move Probability Meter</div>
            <div style={styles.barRow}>
              <div style={styles.barLabel}>Downside Expansion</div>
              <div style={styles.barTrack}><div style={{ ...styles.barFill, width: `${radar.downsideProbability}%`, background: barColor(radar.downsideProbability) }} /></div>
              <div style={styles.barValue}>{radar.downsideProbability}%</div>
            </div>
            <div style={styles.barRow}>
              <div style={styles.barLabel}>Upside Expansion</div>
              <div style={styles.barTrack}><div style={{ ...styles.barFill, width: `${radar.upsideProbability}%`, background: barColor(radar.upsideProbability) }} /></div>
              <div style={styles.barValue}>{radar.upsideProbability}%</div>
            </div>
            <div style={styles.barRow}>
              <div style={styles.barLabel}>Volatility Expansion</div>
              <div style={styles.barTrack}><div style={{ ...styles.barFill, width: `${radar.volatilityProbability}%`, background: barColor(radar.volatilityProbability) }} /></div>
              <div style={styles.barValue}>{radar.volatilityProbability}%</div>
            </div>
          </div>

          <div style={styles.card}>
            <div style={styles.cardTitle}>Additional Info</div>
            <div style={styles.kv}>Selected Bucket: <strong>{meta?.bucket}</strong></div>
            <div style={styles.kv}>Spot: <strong>{meta?.spot}</strong></div>
            <div style={styles.kv}>Expiry Date: <strong>{meta?.expiryDate || 'N/A'}</strong></div>
            <div style={styles.kv}>Days To Expiry: <strong>{meta?.daysToExpiry}</strong></div>
            <div style={styles.kv}>IV Percentile: <strong>{meta?.ivPercentile}</strong></div>
            <div style={styles.kv}>Rows: <strong>{meta?.rows}</strong></div>
            <div style={styles.kv}>Acceleration Strength: <strong>{Math.abs(Number(signal?.flowShock?.bearishDeltaCr || 0)) + Math.abs(Number(signal?.flowShock?.bullishDeltaCr || 0))}</strong></div>
            <div style={styles.kv}>Last Updated: <strong>{lastUpdated ? lastUpdated.toLocaleTimeString() : 'N/A'}</strong></div>
          </div>
        </>
      )}
    </div>
  );
};

const styles = {
  page: { minHeight: '100vh', background: '#07122a', color: '#e2e8f0', padding: '20px', maxWidth: '1300px', margin: '0 auto' },
  banner: { position: 'sticky', top: 0, zIndex: 40, padding: '12px', borderRadius: '8px', color: '#fff', fontWeight: 800, marginBottom: '12px' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' },
  title: { margin: 0, fontSize: '30px', fontWeight: 800 },
  subTitle: { color: '#94a3b8', fontSize: '14px', marginTop: '4px' },
  actions: { display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  select: { padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#0f172a', color: '#e2e8f0' },
  btn: { padding: '10px 12px', borderRadius: '8px', border: 'none', background: 'linear-gradient(135deg, #2563eb 0%, #7c3aed 100%)', color: '#fff', fontWeight: 700, cursor: 'pointer' },
  btnSecondary: { padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.35)', background: '#1e293b', color: '#e2e8f0', fontWeight: 700, cursor: 'pointer' },
  grid2: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '12px' },
  card: { background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', border: '1px solid rgba(148,163,184,0.22)', borderRadius: '10px', padding: '14px', marginBottom: '12px' },
  cardError: { background: 'rgba(127,29,29,0.4)', border: '1px solid rgba(239,68,68,0.5)', borderRadius: '10px', padding: '12px', color: '#fecaca' },
  cardTitle: { fontSize: '15px', fontWeight: 800, color: '#93c5fd', marginBottom: '8px' },
  kv: { fontSize: '13px', marginBottom: '6px', color: '#cbd5e1' },
  barRow: { display: 'grid', gridTemplateColumns: '220px 1fr 70px', gap: '10px', alignItems: 'center', marginBottom: '8px' },
  barLabel: { fontSize: '13px', fontWeight: 700, color: '#cbd5e1' },
  barTrack: { width: '100%', height: '16px', borderRadius: '999px', background: 'rgba(148,163,184,0.2)', overflow: 'hidden' },
  barFill: { height: '100%', borderRadius: '999px', transition: 'width 0.35s ease' },
  barValue: { fontSize: '13px', fontWeight: 800, textAlign: 'right' },
};

export default IntelligencePage;
