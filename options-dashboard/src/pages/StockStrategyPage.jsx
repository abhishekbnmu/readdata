import React, { useState, useRef, useMemo, useEffect } from 'react';
import {
  parseOptionChainCSV,
  filterStrikesAroundSpot,
  getSmartMoneyPositionSummary,
} from '../utils/optionAnalysis';
import { generateStockStrategy } from '../utils/stockOptionStrategy';
import {
  importOptionChainSnapshot,
  getLatestOptionChainSnapshot,
} from '../utils/dbApi';
import FocusedStrikesView from '../components/FocusedStrikesView';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts';
import { generateReportPdf } from '../utils/generateReportPdf';

// Distinct colors for strike lines (max 12)
const STRIKE_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899',
  '#06b6d4', '#84cc16', '#f97316', '#6366f1', '#14b8a6', '#a855f7',
];

const StockStrategyPage = ({ onBack }) => {
  const [dataFolder, setDataFolder] = useState('');
  const [currentMonthData, setCurrentMonthData] = useState(null);
  const [nextMonthData, setNextMonthData] = useState(null);
  const [spotPrice, setSpotPrice] = useState(1500); // default e.g. INFY
  const [loading, setLoading] = useState(false);
  const [fileMetadata, setFileMetadata] = useState({ currentMonth: null, nextMonth: null });
  const [chainView, setChainView] = useState('complete'); // 'complete' | 'focused'
  const [selectedStrikes, setSelectedStrikes] = useState([]); // strike prices to track
  const [oiHistory, setOiHistory] = useState([]); // { timestamp, label, currentMonth: { [strike]: { callOI, putOI } }, nextMonth: { ... } }
  const lastPushedDataRef = useRef({ current: null, next: null });
  const fileInputRef = useRef(null);
  const reportContentRef = useRef(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  // All unique strikes from loaded CSV(s)
  const allStrikes = useMemo(() => {
    const set = new Set();
    (currentMonthData || []).forEach(row => set.add(row.strike));
    (nextMonthData || []).forEach(row => set.add(row.strike));
    return Array.from(set).sort((a, b) => a - b);
  }, [currentMonthData, nextMonthData]);

  const buildOISnapshot = (chain, strikes) => {
    if (!chain || strikes.length === 0) return null;
    const byStrike = {};
    const map = new Map(chain.map(r => [r.strike, r]));
    strikes.forEach(strike => {
      const row = map.get(strike);
      if (row) {
        byStrike[strike] = {
          callOI: row.call.oi,
          putOI: row.put.oi,
          totalOI: row.call.oi + row.put.oi,
        };
      }
    });
    return Object.keys(byStrike).length ? byStrike : null;
  };

  // Push OI snapshot when new CSV data loads or when user first selects strikes (so we have at least one point)
  useEffect(() => {
    if (selectedStrikes.length === 0) return;
    const hasCurrent = currentMonthData && currentMonthData.length > 0;
    const hasNext = nextMonthData && nextMonthData.length > 0;
    if (!hasCurrent && !hasNext) return;

    const now = Date.now();
    const label = new Date(now).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const currentSnapshot = hasCurrent ? buildOISnapshot(currentMonthData, selectedStrikes) : null;
    const nextSnapshot = hasNext ? buildOISnapshot(nextMonthData, selectedStrikes) : null;

    const dataChanged =
      currentMonthData !== lastPushedDataRef.current.current ||
      nextMonthData !== lastPushedDataRef.current.next;

    setOiHistory(prev => {
      const shouldPush = dataChanged || prev.length === 0;
      if (!shouldPush) return prev;
      lastPushedDataRef.current = { current: currentMonthData, next: nextMonthData };
      return [
        ...prev,
        { timestamp: now, label, currentMonth: currentSnapshot, nextMonth: nextSnapshot },
      ];
    });
  }, [currentMonthData, nextMonthData, selectedStrikes]);

  const toggleStrike = (strike) => {
    setSelectedStrikes(prev =>
      prev.includes(strike) ? prev.filter(s => s !== strike) : [...prev, strike].sort((a, b) => a - b)
    );
  };

  const selectAllStrikes = () => setSelectedStrikes([...allStrikes]);
  const clearStrikes = () => setSelectedStrikes([]);

  const handleGeneratePdf = async () => {
    const el = reportContentRef.current;
    if (!el) return;
    setGeneratingPdf(true);
    try {
      await generateReportPdf(el, `stock-options-report-${new Date().toISOString().slice(0, 10)}.pdf`);
    } catch (err) {
      console.error('PDF generation failed:', err);
      alert('Could not generate PDF. Try again.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  // Chart data: one point per snapshot, one key per strike (total OI)
  const chartDataCurrent = useMemo(() => {
    if (oiHistory.length === 0 || selectedStrikes.length === 0) return [];
    return oiHistory.map(snap => {
      const point = { label: snap.label };
      selectedStrikes.forEach(s => {
        point[`s${s}`] = snap.currentMonth?.[s]?.totalOI ?? null;
      });
      return point;
    });
  }, [oiHistory, selectedStrikes]);

  const chartDataNext = useMemo(() => {
    if (oiHistory.length === 0 || selectedStrikes.length === 0) return [];
    return oiHistory.map(snap => {
      const point = { label: snap.label };
      selectedStrikes.forEach(s => {
        point[`s${s}`] = snap.nextMonth?.[s]?.totalOI ?? null;
      });
      return point;
    });
  }, [oiHistory, selectedStrikes]);

  // Changes in OI: latest vs previous snapshot
  const oiChanges = useMemo(() => {
    if (oiHistory.length < 2 || selectedStrikes.length === 0) return null;
    const prev = oiHistory[oiHistory.length - 2];
    const curr = oiHistory[oiHistory.length - 1];
    const currentMonth = curr.currentMonth || curr.nextMonth || {};
    const prevMonth = prev.currentMonth || prev.nextMonth || {};
    return selectedStrikes.map(strike => {
      const c = currentMonth[strike];
      const p = prevMonth[strike];
      const callCur = c?.callOI ?? 0, putCur = c?.putOI ?? 0;
      const callPrev = p?.callOI ?? 0, putPrev = p?.putOI ?? 0;
      return {
        strike,
        callOI: callCur,
        putOI: putCur,
        totalOI: (c?.totalOI ?? 0),
        callChg: callCur - callPrev,
        putChg: putCur - putPrev,
        totalChg: (c?.totalOI ?? 0) - (p?.totalOI ?? 0),
      };
    });
  }, [oiHistory, selectedStrikes]);

  const handleFolderSelect = async (e) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setLoading(true);
    setDataFolder('');
    setCurrentMonthData(null);
    setNextMonthData(null);

    try {
      const persistAndReadFromDb = async ({ expiryType, file, parsedRows, folderName }) => {
        try {
          await importOptionChainSnapshot({
            expiryType,
            fileName: file.name,
            fileLastModified: new Date(file.lastModified).toISOString(),
            sourceFolder: folderName || null,
            rows: parsedRows,
          });
          const latest = await getLatestOptionChainSnapshot(expiryType);
          if (latest?.rows?.length) return latest.rows;
        } catch (dbError) {
          console.error(`DB persistence failed for ${expiryType}:`, dbError);
        }
        return parsedRows;
      };

      const currentMonthFiles = [];
      const nextMonthFiles = [];

      for (let file of files) {
        const path = (file.webkitRelativePath || file.name || '').toLowerCase();
        if (!path.endsWith('.csv')) continue;
        if (path.includes('currentmonth') || path.includes('current_month')) currentMonthFiles.push(file);
        if (path.includes('nextmonth') || path.includes('next_month')) nextMonthFiles.push(file);
      }

      const getLatest = (arr) =>
        arr.length === 0 ? null : [...arr].sort((a, b) => b.lastModified - a.lastModified)[0];

      const latestCurrent = getLatest(currentMonthFiles);
      const latestNext = getLatest(nextMonthFiles);
      const folderName = (files[0].webkitRelativePath || '').split('/')[0] || 'StockIndex';

      if (latestCurrent) {
        const text = await latestCurrent.text();
        const parsed = parseOptionChainCSV(text);
        const rowsFromDb = await persistAndReadFromDb({
          expiryType: 'CURRENT_MONTH',
          file: latestCurrent,
          parsedRows: parsed,
          folderName,
        });
        setCurrentMonthData(rowsFromDb);
        setFileMetadata((prev) => ({
          ...prev,
          currentMonth: { name: latestCurrent.name, lastModified: latestCurrent.lastModified },
        }));
      }
      if (latestNext) {
        const text = await latestNext.text();
        const parsed = parseOptionChainCSV(text);
        const rowsFromDb = await persistAndReadFromDb({
          expiryType: 'NEXT_MONTH_STOCK',
          file: latestNext,
          parsedRows: parsed,
          folderName,
        });
        setNextMonthData(rowsFromDb);
        setFileMetadata((prev) => ({
          ...prev,
          nextMonth: { name: latestNext.name, lastModified: latestNext.lastModified },
        }));
      }

      setDataFolder(folderName);
    } catch (err) {
      console.error(err);
      alert('Error loading CSVs. Ensure NSE option chain format and folder has currentmonth + nextmonth.');
    } finally {
      setLoading(false);
    }
  };

  const strategyCurrent = currentMonthData
    ? generateStockStrategy(currentMonthData, spotPrice, 'Current Month')
    : null;
  const strategyNext = nextMonthData
    ? generateStockStrategy(nextMonthData, spotPrice, 'Next Month')
    : null;

  // Smart money position summary (min OI change 50 for stocks)
  const summaryCurrent = currentMonthData
    ? getSmartMoneyPositionSummary(currentMonthData, 50)
    : { buying: [], selling: [] };
  const summaryNext = nextMonthData
    ? getSmartMoneyPositionSummary(nextMonthData, 50)
    : { buying: [], selling: [] };

  const renderSmartMoneySummary = (summary, expiryLabel) => {
    const hasAny = (summary.buying?.length || 0) + (summary.selling?.length || 0) > 0;
    if (!hasAny) {
      return (
        <p style={styles.summaryMuted}>No significant OI change patterns in this expiry.</p>
      );
    }
    return (
      <>
        <div style={styles.summaryBlock}>
          <h4 style={styles.summarySubTitle}>🟢 Smart money buying / accumulation</h4>
          <p style={styles.summaryHint}>Where they are taking long positions or covering shorts</p>
          <ul style={styles.summaryList}>
            {(summary.buying || []).slice(0, 12).map((item, i) => (
              <li key={i} style={styles.summaryItem}>
                <span style={styles.summaryStrike}>{item.type} {item.strike}</span>
                <span style={styles.summaryOI}>{item.oiChange > 0 ? '+' : ''}{item.oiChange} OI</span>
                <span style={styles.summaryPattern}>{item.pattern.replace('_', ' ')}</span>
                <span style={styles.summaryInterp}>— {item.interpretation}</span>
              </li>
            ))}
          </ul>
        </div>
        <div style={styles.summaryBlock}>
          <h4 style={{ ...styles.summarySubTitle, color: '#b91c1c' }}>🔴 Smart money selling / profit booking</h4>
          <p style={styles.summaryHint}>Where they are writing new or exiting long positions</p>
          <ul style={styles.summaryList}>
            {(summary.selling || []).slice(0, 12).map((item, i) => (
              <li key={i} style={styles.summaryItem}>
                <span style={styles.summaryStrike}>{item.type} {item.strike}</span>
                <span style={styles.summaryOI}>{item.oiChange > 0 ? '+' : ''}{item.oiChange} OI</span>
                <span style={styles.summaryPattern}>{item.pattern.replace('_', ' ')}</span>
                <span style={styles.summaryInterp}>— {item.interpretation}</span>
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  };

  const renderStrategyCard = (strategy, meta, title) => {
    if (!strategy || strategy.error) {
      return (
        <div style={styles.card}>
          <h3 style={styles.cardTitle}>{title}</h3>
          <p style={styles.muted}>No data or invalid chain.</p>
        </div>
      );
    }

    const isCall = strategy.recommendation === 'CALL';
    const entryPremium = isCall ? strategy.entryPremiumCall : strategy.entryPremiumPut;
    const targetSpot = isCall ? strategy.targetSpotUp : strategy.targetSpotDown;
    const targetPremiumHint = isCall ? strategy.targetPremiumCallHint : strategy.targetPremiumPutHint;
    const strike = isCall ? strategy.suggestedStrikeCall : strategy.suggestedStrikePut;

    return (
      <div style={styles.card}>
        <h3 style={styles.cardTitle}>{title}</h3>
        {meta?.name && (
          <p style={styles.fileMeta}>📄 {meta.name}</p>
        )}
        <div style={styles.verdict}>
          <span style={{ ...styles.badge, ...(isCall ? styles.badgeCall : styles.badgePut) }}>
            {strategy.recommendation}
          </span>
          <span style={styles.confidence}>Confidence: {strategy.confidence}</span>
        </div>
        <p style={styles.verdictText}>
          {strategy.recommendation === 'NEUTRAL'
            ? 'Market neutral. Prefer avoiding directional option buying or trade both sides with strict risk.'
            : `Best to buy ${strategy.recommendation} option.`}
        </p>

        {strategy.recommendation !== 'NEUTRAL' && (
          <>
            <div style={styles.table}>
              <div style={styles.row}>
                <span style={styles.label}>Suggested strike</span>
                <span style={styles.value}>{strike}</span>
              </div>
              <div style={styles.row}>
                <span style={styles.label}>Best buying price (premium)</span>
                <span style={styles.value}>₹ {entryPremium ?? '—'}</span>
              </div>
              <div style={styles.row}>
                <span style={styles.label}>Target price (spot)</span>
                <span style={styles.value}>{targetSpot}</span>
              </div>
              <div style={styles.row}>
                <span style={styles.label}>Target premium (approx)</span>
                <span style={styles.value}>₹ {targetPremiumHint}</span>
              </div>
            </div>
            <div style={styles.reasons}>
              <strong>Why:</strong>
              <ul style={styles.reasonList}>
                {strategy.reasons?.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          </>
        )}

        <div style={styles.extra}>
          <span>Max Pain: {strategy.maxPain ?? '—'}</span>
          <span>PCR: {(strategy.pcr ?? 0).toFixed(2)}</span>
        </div>
      </div>
    );
  };

  return (
    <div style={styles.container}>
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <h1 style={styles.mainTitle}>📈 Stock / Index Options Strategy</h1>
          <p style={styles.subtitle}>
            Place CSVs in <strong>data/StockIndex/currentmonth</strong> and <strong>data/StockIndex/nextmonth</strong>
          </p>
        </div>
        <div style={styles.headerRight}>
          <button
            type="button"
            onClick={handleGeneratePdf}
            disabled={generatingPdf}
            style={styles.pdfBtn}
          >
            {generatingPdf ? '⏳ Generating…' : '📄 Generate PDF Report'}
          </button>
          <button type="button" onClick={onBack} style={styles.backBtn}>
            ← Back to Index Dashboard
          </button>
        </div>
      </div>

      <div ref={reportContentRef}>
      {!dataFolder && (
        <div style={styles.uploadSection}>
          <div style={styles.uploadCard}>
            <div style={styles.uploadIcon}>📂</div>
            <h2 style={styles.uploadTitle}>Select StockIndex Folder</h2>
            <p style={styles.uploadText}>
              Choose the <strong>StockIndex</strong> folder containing:
              <br />
              <strong>currentmonth</strong> (or current_month) and <strong>nextmonth</strong> (or next_month)
            </p>
            <label style={styles.uploadLabel}>
              <input
                type="file"
                ref={fileInputRef}
                webkitdirectory=""
                directory=""
                multiple
                onChange={handleFolderSelect}
                style={styles.fileInput}
              />
              <span style={styles.uploadButton}>Select Folder</span>
            </label>
          </div>
        </div>
      )}

      {loading && (
        <div style={styles.loading}>
          <div style={styles.spinner} />
          <p>Loading option chain data...</p>
        </div>
      )}

      {dataFolder && !loading && (
        <>
          <div style={styles.spotSection}>
            <h3 style={styles.sectionTitle}>📍 Spot Price (Stock / Index)</h3>
            <input
              type="number"
              value={spotPrice}
              onChange={(e) => setSpotPrice(Number(e.target.value))}
              style={styles.spotInput}
            />
          </div>

          {/* Smart Money Position Summary – white background */}
          <div style={styles.smartMoneySummaryCard}>
            <h3 style={styles.smartMoneyTitle}>📍 Where is smart money positioning?</h3>
            <p style={styles.smartMoneyIntro}>
              Summary of where institutions are buying options (accumulation / covering) vs selling or profit booking.
            </p>

            <div style={styles.smartMoneyGrid}>
              <div style={styles.smartMoneyColumn}>
                <h4 style={styles.smartMoneyExpiryLabel}>📅 Current Month</h4>
                {renderSmartMoneySummary(summaryCurrent, 'Current Month')}
              </div>
              <div style={styles.smartMoneyColumn}>
                <h4 style={styles.smartMoneyExpiryLabel}>📅 Next Month</h4>
                {renderSmartMoneySummary(summaryNext, 'Next Month')}
              </div>
            </div>
          </div>

          <div style={styles.grid}>
            {renderStrategyCard(
              strategyCurrent,
              fileMetadata.currentMonth,
              '📅 Current Month – Strategy'
            )}
            {renderStrategyCard(
              strategyNext,
              fileMetadata.nextMonth,
              '📅 Next Month – Strategy'
            )}
          </div>

          {/* OI Spark Lines – select strikes, track OI over time, show changes */}
          <div style={styles.oiTrackCard}>
            <h3 style={styles.oiTrackTitle}>📈 OI Spark Lines – Track by Strike</h3>
            <p style={styles.oiTrackHint}>
              Select multiple strikes from the chain. Each time you load a new CSV (re-select folder or refresh), OI is recorded and the chart updates. Different color per strike.
            </p>

            <div style={styles.strikeSelectorWrap}>
              <div style={styles.strikeSelectorHeader}>
                <span style={styles.strikeSelectorLabel}>Strikes from CSV:</span>
                <div style={styles.strikeSelectorActions}>
                  <button type="button" onClick={selectAllStrikes} style={styles.strikeBtnSmall}>Select all</button>
                  <button type="button" onClick={clearStrikes} style={styles.strikeBtnSmall}>Clear</button>
                </div>
              </div>
              <div style={styles.strikeGrid}>
                {allStrikes.map(strike => (
                  <button
                    key={strike}
                    type="button"
                    onClick={() => toggleStrike(strike)}
                    style={{
                      ...styles.strikeChip,
                      ...(selectedStrikes.includes(strike) ? styles.strikeChipSelected : {}),
                    }}
                  >
                    {strike}
                  </button>
                ))}
              </div>
              {selectedStrikes.length > 0 && (
                <p style={styles.strikeSelectedCount}>
                  Selected: {selectedStrikes.join(', ')} ({selectedStrikes.length})
                </p>
              )}
            </div>

            {selectedStrikes.length > 0 && (chartDataCurrent.some(d => selectedStrikes.some(s => d[`s${s}`] != null)) || chartDataNext.some(d => selectedStrikes.some(s => d[`s${s}`] != null))) && (
              <>
                {chartDataCurrent.some(d => selectedStrikes.some(s => d[`s${s}`] != null)) && (
                <div style={styles.sparkChartWrap}>
                  <h4 style={styles.sparkChartTitle}>Current Month – Total OI (Call + Put) over time</h4>
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart data={chartDataCurrent} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                      <XAxis dataKey="label" stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <YAxis stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                      <Tooltip
                        contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                        labelStyle={{ color: '#e2e8f0' }}
                        formatter={(value) => [value != null ? Number(value).toLocaleString() : '—', 'OI']}
                        labelFormatter={(label) => `Time: ${label}`}
                      />
                      <Legend wrapperStyle={{ fontSize: 11 }} />
                      {selectedStrikes.map((s, i) => (
                        <Line
                          key={s}
                          type="monotone"
                          dataKey={`s${s}`}
                          name={`Strike ${s}`}
                          stroke={STRIKE_COLORS[i % STRIKE_COLORS.length]}
                          strokeWidth={2}
                          dot={{ r: 2 }}
                          connectNulls
                        />
                      ))}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
                )}

                {chartDataNext.some(d => selectedStrikes.some(s => d[`s${s}`] != null)) && (
                  <div style={styles.sparkChartWrap}>
                    <h4 style={styles.sparkChartTitle}>Next Month – Total OI (Call + Put) over time</h4>
                    <ResponsiveContainer width="100%" height={220}>
                      <LineChart data={chartDataNext} margin={{ top: 8, right: 16, left: 8, bottom: 8 }}>
                        <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.2)" />
                        <XAxis dataKey="label" stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                        <YAxis stroke="#94a3b8" tick={{ fill: '#94a3b8', fontSize: 10 }} />
                        <Tooltip
                          contentStyle={{ background: '#1e293b', border: '1px solid #334155', borderRadius: 8 }}
                          formatter={(value) => [value != null ? Number(value).toLocaleString() : '—', 'OI']}
                        />
                        <Legend wrapperStyle={{ fontSize: 11 }} />
                        {selectedStrikes.map((s, i) => (
                          <Line
                            key={s}
                            type="monotone"
                            dataKey={`s${s}`}
                            name={`Strike ${s}`}
                            stroke={STRIKE_COLORS[i % STRIKE_COLORS.length]}
                            strokeWidth={2}
                            dot={{ r: 2 }}
                            connectNulls
                          />
                        ))}
                      </LineChart>
                    </ResponsiveContainer>
                  </div>
                )}

                {oiChanges && oiChanges.length > 0 && (
                  <div style={styles.oiChangesWrap}>
                    <h4 style={styles.sparkChartTitle}>Changes in OI (latest vs previous snapshot)</h4>
                    <div style={styles.oiChangesTableWrap}>
                      <table style={styles.oiChangesTable}>
                        <thead>
                          <tr>
                            <th style={styles.oiChangesTh}>Strike</th>
                            <th style={styles.oiChangesTh}>Call OI</th>
                            <th style={styles.oiChangesTh}>Δ Call OI</th>
                            <th style={styles.oiChangesTh}>Put OI</th>
                            <th style={styles.oiChangesTh}>Δ Put OI</th>
                            <th style={styles.oiChangesTh}>Total OI</th>
                            <th style={styles.oiChangesTh}>Δ Total OI</th>
                          </tr>
                        </thead>
                        <tbody>
                          {oiChanges.map((row, i) => (
                            <tr key={row.strike}>
                              <td style={styles.oiChangesTd}>{row.strike}</td>
                              <td style={styles.oiChangesTd}>{row.callOI.toLocaleString()}</td>
                              <td style={{ ...styles.oiChangesTd, color: row.callChg >= 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                                {row.callChg >= 0 ? '+' : ''}{row.callChg.toLocaleString()}
                              </td>
                              <td style={styles.oiChangesTd}>{row.putOI.toLocaleString()}</td>
                              <td style={{ ...styles.oiChangesTd, color: row.putChg >= 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                                {row.putChg >= 0 ? '+' : ''}{row.putChg.toLocaleString()}
                              </td>
                              <td style={styles.oiChangesTd}>{row.totalOI.toLocaleString()}</td>
                              <td style={{ ...styles.oiChangesTd, color: row.totalChg >= 0 ? '#10b981' : '#ef4444', fontWeight: 600 }}>
                                {row.totalChg >= 0 ? '+' : ''}{row.totalChg.toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </>
            )}

            {selectedStrikes.length > 0 && chartDataCurrent.length === 0 && (
              <p style={styles.oiTrackMuted}>Load CSV data and re-select folder to record first OI snapshot.</p>
            )}
          </div>

          {/* Option chain view toggle: same logic as Nifty – OI, Δ OI, Vol, Pattern */}
          <div style={styles.chainToggleSection}>
            <h3 style={styles.sectionTitle}>📋 Option Chain (OI, Change in OI, Vol, Pattern)</h3>
            <div style={styles.toggleRow}>
              <span style={styles.toggleLabel}>View:</span>
              {['complete', 'focused'].map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => setChainView(view)}
                  style={{
                    ...styles.toggleBtn,
                    ...(chainView === view ? styles.toggleBtnActive : {}),
                  }}
                >
                  {view === 'complete' ? 'Complete (all strikes)' : 'Focused (±20 around spot)'}
                </button>
              ))}
            </div>
          </div>

          {/* Current Month – Complete Option Chain */}
          {currentMonthData && currentMonthData.length > 0 && (
            <div style={styles.chainSection}>
              <FocusedStrikesView
                data={
                  chainView === 'complete'
                    ? currentMonthData
                    : filterStrikesAroundSpot(currentMonthData, spotPrice, 20)
                }
                changes={null}
                spotPrice={spotPrice}
                title="📋 Current Month – Option Chain"
                expiry="CURRENT_MONTH"
                tableMaxHeight="70vh"
              />
            </div>
          )}

          {/* Next Month – Complete Option Chain */}
          {nextMonthData && nextMonthData.length > 0 && (
            <div style={styles.chainSection}>
              <FocusedStrikesView
                data={
                  chainView === 'complete'
                    ? nextMonthData
                    : filterStrikesAroundSpot(nextMonthData, spotPrice, 20)
                }
                changes={null}
                spotPrice={spotPrice}
                title="📋 Next Month – Option Chain"
                expiry="NEXT_MONTH"
                tableMaxHeight="70vh"
              />
            </div>
          )}

          <p style={styles.disclaimer}>
            This is for educational use only. Not financial advice. Do your own research and trade at your own risk.
          </p>
        </>
      )}
      </div>

      <div style={styles.footer}>
        <p style={styles.footerText}>Stock Options Strategy | Same logic as Index Dashboard</p>
      </div>
    </div>
  );
};

const styles = {
  container: {
    minHeight: '100vh',
    background: '#0a0e27',
    padding: '20px',
    maxWidth: '1200px',
    margin: '0 auto',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '24px',
    flexWrap: 'wrap',
    gap: '16px',
  },
  headerLeft: {},
  mainTitle: {
    fontSize: '28px',
    fontWeight: '800',
    background: 'linear-gradient(135deg, #60a5fa 0%, #a78bfa 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    margin: 0,
    marginBottom: '8px',
  },
  subtitle: {
    fontSize: '14px',
    color: '#94a3b8',
    margin: 0,
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    flexWrap: 'wrap',
  },
  pdfBtn: {
    padding: '10px 20px',
    background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
    border: 'none',
    borderRadius: '8px',
    color: 'white',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  backBtn: {
    padding: '10px 20px',
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    border: '1px solid rgba(148, 163, 184, 0.3)',
    borderRadius: '8px',
    color: '#e2e8f0',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  uploadSection: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: '50vh',
  },
  uploadCard: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '20px',
    padding: '48px 32px',
    textAlign: 'center',
    border: '2px dashed rgba(148, 163, 184, 0.3)',
    maxWidth: '480px',
  },
  uploadIcon: { fontSize: '56px', marginBottom: '16px' },
  uploadTitle: {
    fontSize: '22px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '12px',
  },
  uploadText: {
    fontSize: '14px',
    color: '#94a3b8',
    marginBottom: '24px',
    lineHeight: 1.6,
  },
  uploadLabel: { display: 'inline-block' },
  fileInput: { display: 'none' },
  uploadButton: {
    display: 'inline-block',
    padding: '12px 28px',
    background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
    borderRadius: '10px',
    color: 'white',
    fontSize: '15px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  loading: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '40vh',
    gap: '16px',
    color: '#94a3b8',
  },
  spinner: {
    width: '48px',
    height: '48px',
    border: '4px solid rgba(148, 163, 184, 0.2)',
    borderTop: '4px solid #60a5fa',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  spotSection: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '12px',
    padding: '16px 20px',
    marginBottom: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
  },
  sectionTitle: {
    fontSize: '16px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '12px',
  },
  spotInput: {
    padding: '10px 16px',
    background: 'rgba(30, 41, 59, 0.5)',
    border: '2px solid rgba(59, 130, 246, 0.3)',
    borderRadius: '8px',
    color: '#f1f5f9',
    fontSize: '18px',
    fontWeight: '600',
    width: '140px',
  },
  chainToggleSection: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '12px',
    padding: '16px 20px',
    marginBottom: '20px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
  },
  toggleRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    flexWrap: 'wrap',
  },
  toggleLabel: {
    fontSize: '14px',
    color: '#94a3b8',
    fontWeight: '600',
  },
  toggleBtn: {
    padding: '8px 16px',
    background: 'rgba(30, 41, 59, 0.8)',
    border: '1px solid rgba(148, 163, 184, 0.2)',
    borderRadius: '8px',
    color: '#cbd5e1',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  toggleBtnActive: {
    background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
    border: 'none',
    color: 'white',
  },
  chainSection: {
    marginBottom: '24px',
  },
  // OI Spark Lines – strike selector and charts
  oiTrackCard: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '16px',
    padding: '24px',
    marginBottom: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
  },
  oiTrackTitle: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#f1f5f9',
    margin: '0 0 8px 0',
  },
  oiTrackHint: {
    fontSize: '13px',
    color: '#94a3b8',
    marginBottom: '16px',
    lineHeight: 1.5,
  },
  strikeSelectorWrap: {
    marginBottom: '20px',
  },
  strikeSelectorHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: '8px',
    marginBottom: '12px',
  },
  strikeSelectorLabel: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#cbd5e1',
  },
  strikeSelectorActions: {
    display: 'flex',
    gap: '8px',
  },
  strikeBtnSmall: {
    padding: '6px 12px',
    background: 'rgba(59, 130, 246, 0.2)',
    border: '1px solid rgba(59, 130, 246, 0.4)',
    borderRadius: '6px',
    color: '#60a5fa',
    fontSize: '12px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  strikeGrid: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    maxHeight: '140px',
    overflowY: 'auto',
    padding: '4px 0',
  },
  strikeChip: {
    padding: '6px 12px',
    background: 'rgba(30, 41, 59, 0.8)',
    border: '1px solid rgba(148, 163, 184, 0.3)',
    borderRadius: '8px',
    color: '#94a3b8',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
  },
  strikeChipSelected: {
    background: 'rgba(59, 130, 246, 0.3)',
    borderColor: '#60a5fa',
    color: '#e2e8f0',
  },
  strikeSelectedCount: {
    fontSize: '12px',
    color: '#64748b',
    marginTop: '8px',
  },
  sparkChartWrap: {
    marginBottom: '20px',
    padding: '12px',
    background: 'rgba(15, 23, 42, 0.5)',
    borderRadius: '12px',
  },
  sparkChartTitle: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#e2e8f0',
    margin: '0 0 12px 0',
  },
  oiChangesWrap: {
    marginTop: '16px',
  },
  oiChangesTableWrap: {
    overflowX: 'auto',
  },
  oiChangesTable: {
    width: '100%',
    borderCollapse: 'collapse',
    fontSize: '12px',
  },
  oiChangesTh: {
    padding: '10px 8px',
    textAlign: 'center',
    color: '#94a3b8',
    fontWeight: '600',
    borderBottom: '1px solid rgba(148, 163, 184, 0.2)',
  },
  oiChangesTd: {
    padding: '8px',
    textAlign: 'center',
    color: '#e2e8f0',
    borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
  },
  oiTrackMuted: {
    fontSize: '13px',
    color: '#64748b',
    fontStyle: 'italic',
    margin: 0,
  },
  // Smart Money Summary – white background
  smartMoneySummaryCard: {
    background: '#ffffff',
    borderRadius: '16px',
    padding: '24px',
    marginBottom: '24px',
    boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
    border: '1px solid #e2e8f0',
  },
  smartMoneyTitle: {
    fontSize: '20px',
    fontWeight: '800',
    color: '#0f172a',
    margin: '0 0 8px 0',
  },
  smartMoneyIntro: {
    fontSize: '14px',
    color: '#475569',
    marginBottom: '20px',
    lineHeight: 1.5,
  },
  smartMoneyGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: '24px',
  },
  smartMoneyColumn: {
    border: '1px solid #e2e8f0',
    borderRadius: '12px',
    padding: '16px',
    background: '#f8fafc',
  },
  smartMoneyExpiryLabel: {
    fontSize: '15px',
    fontWeight: '700',
    color: '#334155',
    margin: '0 0 12px 0',
    paddingBottom: '8px',
    borderBottom: '2px solid #e2e8f0',
  },
  summaryBlock: {
    marginBottom: '20px',
  },
  summarySubTitle: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#047857',
    margin: '0 0 4px 0',
  },
  summaryHint: {
    fontSize: '12px',
    color: '#64748b',
    margin: '0 0 8px 0',
  },
  summaryList: {
    listStyle: 'none',
    padding: 0,
    margin: 0,
  },
  summaryItem: {
    fontSize: '13px',
    color: '#334155',
    padding: '6px 0',
    borderBottom: '1px solid #e2e8f0',
    display: 'flex',
    flexWrap: 'wrap',
    gap: '8px',
    alignItems: 'baseline',
  },
  summaryStrike: {
    fontWeight: '700',
    color: '#0f172a',
    minWidth: '72px',
  },
  summaryOI: {
    fontWeight: '600',
    color: '#059669',
    minWidth: '56px',
  },
  summaryPattern: {
    color: '#6366f1',
    fontWeight: '600',
    fontSize: '12px',
  },
  summaryInterp: {
    color: '#64748b',
    fontSize: '12px',
    flex: '1 1 100%',
    marginTop: '2px',
  },
  summaryMuted: {
    fontSize: '13px',
    color: '#94a3b8',
    margin: 0,
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))',
    gap: '24px',
    marginBottom: '24px',
  },
  card: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
  },
  cardTitle: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '8px',
  },
  fileMeta: {
    fontSize: '12px',
    color: '#64748b',
    marginBottom: '12px',
  },
  verdict: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '12px',
  },
  badge: {
    padding: '6px 14px',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '700',
  },
  badgeCall: {
    background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)',
    color: '#fff',
  },
  badgePut: {
    background: 'linear-gradient(135deg, #dc2626 0%, #ef4444 100%)',
    color: '#fff',
  },
  confidence: {
    fontSize: '13px',
    color: '#94a3b8',
  },
  verdictText: {
    fontSize: '14px',
    color: '#cbd5e1',
    marginBottom: '16px',
    lineHeight: 1.5,
  },
  table: { marginBottom: '16px' },
  row: {
    display: 'flex',
    justifyContent: 'space-between',
    padding: '8px 0',
    borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
    fontSize: '14px',
  },
  label: { color: '#94a3b8' },
  value: { color: '#f1f5f9', fontWeight: '600' },
  reasons: {
    fontSize: '13px',
    color: '#cbd5e1',
    marginBottom: '12px',
  },
  reasonList: {
    margin: '8px 0 0 20px',
    padding: 0,
  },
  extra: {
    display: 'flex',
    gap: '20px',
    fontSize: '12px',
    color: '#64748b',
    marginTop: '12px',
  },
  muted: { color: '#64748b', fontSize: '14px' },
  disclaimer: {
    fontSize: '12px',
    color: '#64748b',
    fontStyle: 'italic',
    marginTop: '24px',
  },
  footer: {
    marginTop: '32px',
    paddingTop: '20px',
    borderTop: '1px solid rgba(148, 163, 184, 0.1)',
    textAlign: 'center',
  },
  footerText: {
    fontSize: '13px',
    color: '#64748b',
  },
};

export default StockStrategyPage;
