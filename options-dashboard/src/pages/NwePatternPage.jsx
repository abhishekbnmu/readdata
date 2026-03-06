import React, { useEffect, useMemo, useState } from 'react';
import {
  Brush,
  Customized,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  getLatestOptionChainSnapshot,
  getSpotSeries,
  getStrikePriceSeries,
} from '../utils/dbApi';

const gauss = (x, h) => Math.exp(-((x * x) / (h * h * 2)));

const toIstTime = (isoTs) => {
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
  });
};

const getIstParts = (isoTs) => {
  const d = new Date(isoTs);
  if (Number.isNaN(d.getTime())) return null;
  const ist = new Date(d.getTime() + 330 * 60 * 1000);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth() + 1;
  const day = ist.getUTCDate();
  const hh = ist.getUTCHours();
  const mm = ist.getUTCMinutes();
  return {
    dayKey: `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    minutes: hh * 60 + mm,
  };
};

const filterToIstSession = (rows, tsKey) => {
  const withParts = (rows || [])
    .map((r) => ({ ...r, __p: getIstParts(r[tsKey]) }))
    .filter((r) => r.__p);
  if (!withParts.length) return [];

  const latestDay = withParts[withParts.length - 1].__p.dayKey;
  const sessionStart = 9 * 60 + 15;
  const sessionEnd = 15 * 60 + 30;
  const sessionRows = withParts.filter((r) =>
    r.__p.dayKey === latestDay &&
    r.__p.minutes >= sessionStart &&
    r.__p.minutes <= sessionEnd
  );
  const chosen = sessionRows.length ? sessionRows : withParts;
  return chosen.map(({ __p, ...r }) => r);
};

const computeNwe = (rows, bandwidth, mult) => {
  const n = Array.isArray(rows) ? rows.length : 0;
  if (n === 0) return [];
  const lookback = Math.min(500, n);
  const w = Array.from({ length: lookback }, (_, i) => gauss(i, bandwidth));

  const out = new Array(n).fill(null);
  const absErr = new Array(n).fill(0);
  for (let t = 0; t < n; t += 1) {
    let sum = 0;
    let sumw = 0;
    for (let k = 0; k < lookback; k += 1) {
      const idx = t - k;
      if (idx < 0) break;
      const wk = w[k];
      sum += Number(rows[idx].close || 0) * wk;
      sumw += wk;
    }
    out[t] = sum / Math.max(sumw, 1e-9);
    absErr[t] = Math.abs(Number(rows[t].close || 0) - out[t]);
  }

  const series = [];
  for (let t = 0; t < n; t += 1) {
    const from = Math.max(0, t - lookback + 1);
    const len = t - from + 1;
    let errSum = 0;
    for (let i = from; i <= t; i += 1) errSum += absErr[i];
    const mae = (errSum / Math.max(1, len)) * mult;
    const upper = out[t] + mae;
    const lower = out[t] - mae;
    const prev = t > 0 ? series[t - 1] : null;
    const close = Number(rows[t].close || 0);
    const crossUnder = !!prev && prev.close > prev.lower && close <= lower;
    const crossOver = !!prev && prev.close < prev.upper && close >= upper;

    series.push({
      ...rows[t],
      out: Number(out[t].toFixed(2)),
      upper: Number(upper.toFixed(2)),
      lower: Number(lower.toFixed(2)),
      crossUnder,
      crossOver,
      crossUnderY: crossUnder ? Number(rows[t].low || close) : null,
      crossOverY: crossOver ? Number(rows[t].high || close) : null,
    });
  }
  return series;
};

const UpArrowShape = ({ cx, cy }) => (
  <text x={cx} y={cy} textAnchor="middle" dominantBaseline="ideographic" fill="#22c55e" fontSize="12px" fontWeight={800}>
    ▲
  </text>
);

const DownArrowShape = ({ cx, cy }) => (
  <text x={cx} y={cy} textAnchor="middle" dominantBaseline="hanging" fill="#ef4444" fontSize="12px" fontWeight={800}>
    ▼
  </text>
);

const CandleLayer = (props) => {
  const { rows, data, xAxisMap, yAxisMap, offset } = props || {};
  const drawRows = Array.isArray(rows) && rows.length ? rows : data;
  if (!Array.isArray(drawRows) || !drawRows.length || !xAxisMap || !yAxisMap) return null;
  const yAxis = yAxisMap[Object.keys(yAxisMap)[0]];
  if (!yAxis?.scale) return null;

  const yScale = yAxis.scale;
  const left = Number(offset?.left || 0);
  const width = Number(offset?.width || 1);
  const count = drawRows.length;
  const step = count > 1 ? width / (count - 1) : width;
  const top = Number(offset?.top || 0);
  const bottom = top + Number(offset?.height || 0);
  const clampY = (v) => Math.max(top, Math.min(bottom, v));
  const bodyWidth = Math.max(4, Math.min(10, Math.floor((offset?.width || 600) / Math.max(20, drawRows.length) * 0.7)));

  return (
    <g>
      {drawRows.map((d, i) => {
        const xCenter = left + (count > 1 ? i * step : width / 2);
        const yOpen = clampY(yScale(Number(d.open || 0)));
        const yClose = clampY(yScale(Number(d.close || 0)));
        const yHigh = clampY(yScale(Number(d.high || 0)));
        const yLow = clampY(yScale(Number(d.low || 0)));
        if (![xCenter, yOpen, yClose, yHigh, yLow].every(Number.isFinite)) return null;
        const up = Number(d.close || 0) >= Number(d.open || 0);
        const color = up ? '#10b981' : '#ef4444';
        const bodyTop = Math.min(yOpen, yClose);
        const bodyHeight = Math.max(1, Math.abs(yClose - yOpen));
        return (
          <g key={`cndl-${d.idx}-${i}`}>
            <line x1={xCenter} x2={xCenter} y1={yHigh} y2={yLow} stroke={color} strokeWidth={1} />
            <rect
              x={xCenter - bodyWidth / 2}
              y={bodyTop}
              width={bodyWidth}
              height={bodyHeight}
              fill={up ? '#10b981' : '#ef4444'}
              fillOpacity={0.45}
              stroke={color}
              strokeWidth={1}
              rx={1}
            />
          </g>
        );
      })}
    </g>
  );
};

const NwePatternPage = () => {
  const [expiryType, setExpiryType] = useState('WEEKLY');
  const [bandwidth, setBandwidth] = useState(7);
  const [mult, setMult] = useState(3);
  const [timeframe, setTimeframe] = useState(3);
  const [strikes, setStrikes] = useState([]);
  const [side, setSide] = useState('CE');
  const [strike, setStrike] = useState('');
  const [strikeLtp, setStrikeLtp] = useState(null);
  const [strikeSeriesRows, setStrikeSeriesRows] = useState([]);
  const [spotRows, setSpotRows] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [brushRange, setBrushRange] = useState({ startIndex: 0, endIndex: 0 });

  useEffect(() => {
    let active = true;
    const loadStrikes = async () => {
      try {
        const latest = await getLatestOptionChainSnapshot(expiryType);
        const list = (latest?.rows || [])
          .map((r) => Number(r?.strike || 0))
          .filter((v) => Number.isFinite(v) && v > 0)
          .sort((a, b) => a - b);
        if (!active) return;
        setStrikes(list);
        if (!list.length) setStrike('');
        else if (!list.includes(Number(strike))) setStrike(String(list[Math.floor(list.length / 2)]));
      } catch {
        if (active) setStrikes([]);
      }
    };
    loadStrikes();
    return () => { active = false; };
  }, [expiryType]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    let active = true;
    const loadSpot = async () => {
      setLoading(true);
      setError('');
      try {
        const resp = await getSpotSeries(expiryType, Number(timeframe) || 3, 10000);
        const filtered = filterToIstSession(resp?.rows || [], 'bucketStart');
        const rows = filtered.map((r, i) => ({
          idx: i + 1,
          time: toIstTime(r.bucketStart),
          bucketStart: r.bucketStart,
          open: Number(r.open || 0),
          high: Number(r.high || 0),
          low: Number(r.low || 0),
          close: Number(r.close || 0),
          previousClose: Number(r.previousClose || 0),
        }));
        if (!active) return;
        setSpotRows(rows);
        if (rows.length > 1) {
          setBrushRange({ startIndex: 0, endIndex: rows.length - 1 });
        }
      } catch (e) {
        if (!active) return;
        const msg = String(e?.message || 'Failed to load NIFTY series');
        if (msg.includes('404')) {
          setError('New API not loaded. Restart backend server and refresh this page.');
        } else {
          setError(msg);
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    loadSpot();
    return () => { active = false; };
  }, [expiryType, timeframe, reloadKey]);

  useEffect(() => {
    if (!strike) {
      setStrikeLtp(null);
      setStrikeSeriesRows([]);
      return;
    }
    let active = true;
    const loadStrike = async () => {
      try {
        const resp = await getStrikePriceSeries(expiryType, Number(strike), side, 200);
        const rows = filterToIstSession(resp?.rows || [], 'importedAt');
        if (!active) return;
        setStrikeLtp(rows.length ? Number(rows[rows.length - 1].close || 0) : null);
        const lineRows = rows.map((r, i) => {
          const close = Number(r.close || 0);
          const prev = i > 0 ? Number(rows[i - 1].close || close) : close;
          return {
            idx: i + 1,
            time: toIstTime(r.importedAt),
            bucketStart: r.importedAt,
            open: prev,
            high: Math.max(prev, close),
            low: Math.min(prev, close),
            close,
            previousClose: 0,
          };
        });
        setStrikeSeriesRows(lineRows);
      } catch {
        if (active) {
          setStrikeLtp(null);
          setStrikeSeriesRows([]);
        }
      }
    };
    loadStrike();
    return () => { active = false; };
  }, [expiryType, strike, side, reloadKey]);

  const sourceRows = spotRows.length ? spotRows : strikeSeriesRows;
  const data = useMemo(
    () => computeNwe(sourceRows, Math.max(0.5, Number(bandwidth) || 7), Math.max(0, Number(mult) || 3)),
    [sourceRows, bandwidth, mult]
  );
  useEffect(() => {
    if (!data.length) return;
    setBrushRange((r) => {
      const end = data.length - 1;
      const start = Math.max(0, Math.min(Number(r.startIndex) || 0, end));
      const safeEnd = Math.max(start, Math.min(Number(r.endIndex) || end, end));
      return { startIndex: start, endIndex: safeEnd };
    });
  }, [data.length]);

  const visibleData = useMemo(() => {
    if (!data.length) return [];
    const s = Math.max(0, Math.min(Number(brushRange.startIndex) || 0, data.length - 1));
    const e = Math.max(s, Math.min(Number(brushRange.endIndex) || (data.length - 1), data.length - 1));
    return data.slice(s, e + 1).map((d, i) => ({ ...d, __vx: i + 1 }));
  }, [data, brushRange]);
  const crossUnderPoints = useMemo(() => data.filter((d) => d.crossUnder), [data]);
  const crossOverPoints = useMemo(() => data.filter((d) => d.crossOver), [data]);
  const latest = data.length ? data[data.length - 1] : null;
  const yDomain = useMemo(() => {
    if (!data.length) return ['auto', 'auto'];
    let minV = Infinity;
    let maxV = -Infinity;
    data.forEach((d) => {
      [d.low, d.high, d.lower, d.upper, d.close].forEach((v) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return;
        minV = Math.min(minV, n);
        maxV = Math.max(maxV, n);
      });
    });
    if (!Number.isFinite(minV) || !Number.isFinite(maxV)) return ['auto', 'auto'];
    const pad = Math.max(1, (maxV - minV) * 0.08);
    return [Number((minV - pad).toFixed(2)), Number((maxV + pad).toFixed(2))];
  }, [data]);

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <div>
          <h1 style={styles.title}>Nadaraya-Watson Envelope</h1>
          <div style={styles.sub}>
            TradingView style base: NIFTY spot close series with NWE bands
            {!spotRows.length && strikeSeriesRows.length ? ' (Fallback: Strike series)' : ''}
          </div>
        </div>
        <button
          type="button"
          style={styles.backBtn}
          onClick={() => { window.location.href = `${window.location.origin}${window.location.pathname}`; }}
        >
          Back Dashboard
        </button>
      </div>

      <div style={styles.controls}>
        <label style={styles.control}>
          <span>Expiry</span>
          <select value={expiryType} onChange={(e) => setExpiryType(e.target.value)} style={styles.select}>
            <option value="WEEKLY">Weekly</option>
            <option value="MONTHLY">Monthly</option>
            <option value="NEXT_MONTH">Next Month</option>
          </select>
        </label>
        <label style={styles.control}>
          <span>Strike Price</span>
          <select value={strike} onChange={(e) => setStrike(e.target.value)} style={styles.select}>
            {strikes.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label style={styles.control}>
          <span>Option Type</span>
          <select value={side} onChange={(e) => setSide(e.target.value)} style={styles.select}>
            <option value="CE">CE</option>
            <option value="PE">PE</option>
          </select>
        </label>
        <label style={styles.control}>
          <span>Timeframe (min)</span>
          <input type="number" min={1} max={60} value={timeframe} onChange={(e) => setTimeframe(e.target.value)} style={styles.input} />
        </label>
        <label style={styles.control}>
          <span>Bandwidth</span>
          <input type="number" min={0.5} step={0.5} value={bandwidth} onChange={(e) => setBandwidth(e.target.value)} style={styles.input} />
        </label>
        <label style={styles.control}>
          <span>Mult</span>
          <input type="number" min={0} step={0.5} value={mult} onChange={(e) => setMult(e.target.value)} style={styles.input} />
        </label>
        <label style={styles.control}>
          <span>Source</span>
          <input value="Close" readOnly style={{ ...styles.input, opacity: 0.8 }} />
        </label>
        <label style={styles.control}>
          <span>Action</span>
          <button type="button" style={styles.reloadBtn} onClick={() => setReloadKey((v) => v + 1)}>Reload</button>
        </label>
      </div>

      {error && <div style={styles.error}>{error}</div>}
      {loading && <div style={styles.info}>Loading NIFTY spot candles...</div>}

      <div style={styles.layout}>
        <div style={styles.chartCard}>
          <div style={styles.chartTitle}>Graphic Object Panel</div>
          <div style={styles.zoomHint}>Use bottom slider to zoom and scroll full-day history</div>
          <ResponsiveContainer width="100%" height={540}>
            <ComposedChart data={data} margin={{ top: 16, right: 18, bottom: 16, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
              <XAxis
                type="number"
                dataKey="idx"
                stroke="#94a3b8"
                domain={['dataMin', 'dataMax']}
                minTickGap={24}
                tickFormatter={(v) => (data[v - 1]?.time || '')}
              />
              <YAxis stroke="#94a3b8" domain={yDomain} />
              <Tooltip
                contentStyle={{ background: '#0f172a', border: '1px solid #334155', borderRadius: 8 }}
                labelStyle={{ color: '#e2e8f0' }}
                formatter={(value) => (Number.isFinite(Number(value)) ? Number(value).toFixed(2) : value)}
                labelFormatter={(label) => {
                  const row = data[(Number(label) || 1) - 1];
                  return row ? `${row.time} IST` : '';
                }}
              />
              <Legend />
              <Customized component={(chartProps) => <CandleLayer {...chartProps} rows={visibleData.map((r) => ({ ...r, idx: r.__vx }))} />} />
              <Line type="monotone" dataKey="close" stroke="#e2e8f0" strokeWidth={1.4} dot={false} connectNulls name="Close" />
              <Line type="monotone" dataKey="upper" stroke="#16a34a" strokeWidth={2} dot={false} connectNulls name="Upper Band" />
              <Line type="monotone" dataKey="lower" stroke="#dc2626" strokeWidth={2} dot={false} connectNulls name="Lower Band" />
              <Scatter data={crossUnderPoints} dataKey="crossUnderY" fill="#16a34a" shape={<UpArrowShape />} name="Crossunder" />
              <Scatter data={crossOverPoints} dataKey="crossOverY" fill="#dc2626" shape={<DownArrowShape />} name="Crossover" />
              {latest && <ReferenceLine y={latest.upper} stroke="#16a34a" strokeDasharray="4 4" />}
              {latest && <ReferenceLine y={latest.lower} stroke="#dc2626" strokeDasharray="4 4" />}
              <Brush
                dataKey="idx"
                height={24}
                stroke="#38bdf8"
                travellerWidth={10}
                startIndex={brushRange.startIndex}
                endIndex={brushRange.endIndex}
                onChange={(r) => {
                  if (!r) return;
                  setBrushRange({
                    startIndex: Number.isFinite(r.startIndex) ? r.startIndex : 0,
                    endIndex: Number.isFinite(r.endIndex) ? r.endIndex : Math.max(0, data.length - 1),
                  });
                }}
                tickFormatter={(v) => (data[v - 1]?.time || '')}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        <div style={styles.sideCard}>
          <div style={styles.sideTitle}>Level Line Table</div>
          <table style={styles.table}>
            <tbody>
              <tr><td>Bandwidth</td><td>{Number(bandwidth)}</td></tr>
              <tr><td>Mult</td><td>{Number(mult)}</td></tr>
              <tr><td>Source</td><td>Close</td></tr>
              <tr><td>Expiry</td><td>{expiryType}</td></tr>
              <tr><td>Strike ({side})</td><td>{strike || '--'}</td></tr>
              <tr><td>Strike LTP</td><td>{Number.isFinite(strikeLtp) ? strikeLtp.toFixed(2) : '--'}</td></tr>
              <tr><td>Upper</td><td style={{ color: '#22c55e' }}>{latest ? latest.upper.toFixed(2) : '--'}</td></tr>
              <tr><td>Close</td><td>{latest ? latest.close.toFixed(2) : '--'}</td></tr>
              <tr><td>Lower</td><td style={{ color: '#ef4444' }}>{latest ? latest.lower.toFixed(2) : '--'}</td></tr>
              <tr><td>Crossunder</td><td>{crossUnderPoints.length}</td></tr>
              <tr><td>Crossover</td><td>{crossOverPoints.length}</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

const styles = {
  page: { minHeight: '100vh', background: '#050b18', color: '#e2e8f0', padding: '20px' },
  header: { display: 'flex', justifyContent: 'space-between', gap: '12px', alignItems: 'center', flexWrap: 'wrap', marginBottom: '14px' },
  title: { margin: 0, fontSize: '28px', fontWeight: 800 },
  sub: { color: '#93c5fd', fontSize: 13, marginTop: 4 },
  backBtn: { padding: '10px 14px', borderRadius: 8, border: 'none', background: '#1d4ed8', color: '#fff', fontWeight: 700, cursor: 'pointer' },
  controls: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: '10px', marginBottom: '12px' },
  control: { display: 'flex', flexDirection: 'column', gap: 4, fontSize: 12, color: '#93c5fd' },
  select: { border: '1px solid #334155', borderRadius: 8, background: '#0f172a', color: '#e2e8f0', padding: '8px 10px' },
  input: { border: '1px solid #334155', borderRadius: 8, background: '#0f172a', color: '#e2e8f0', padding: '8px 10px' },
  reloadBtn: { border: '1px solid #334155', borderRadius: 8, background: '#1e293b', color: '#e2e8f0', padding: '8px 10px', cursor: 'pointer', fontWeight: 700 },
  error: { background: '#7f1d1d', color: '#fecaca', border: '1px solid #b91c1c', borderRadius: 8, padding: 10, marginBottom: 10 },
  info: { color: '#93c5fd', marginBottom: 10, fontSize: 13 },
  layout: { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 300px', gap: '12px' },
  chartCard: { border: '1px solid #1f2937', borderRadius: 12, background: '#0b1220', padding: 12 },
  chartTitle: { fontWeight: 700, color: '#93c5fd', marginBottom: 8 },
  zoomHint: { color: '#93c5fd', fontSize: 12, marginBottom: 8 },
  sideCard: { border: '1px solid #1f2937', borderRadius: 12, background: '#0b1220', padding: 12 },
  sideTitle: { fontWeight: 700, color: '#93c5fd', marginBottom: 8 },
  table: { width: '100%', borderCollapse: 'collapse', fontSize: 13 },
};

export default NwePatternPage;
