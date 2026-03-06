import React, { useState, useEffect, useRef } from 'react';
import { generateReportPdf } from './utils/generateReportPdf';
import MarketSentimentCard from './components/MarketSentimentCard';
import SmartMoneyDetector from './components/SmartMoneyDetector';
import OIConcentrationChart from './components/OIConcentrationChart';
import OptionChainTable from './components/OptionChainTable';
import FocusedStrikesView from './components/FocusedStrikesView';
import MajorOIEvents from './components/MajorOIEvents';
import NiftyOptionSignals from './components/NiftyOptionSignals';
import { generateNiftyOptionSignal } from './utils/niftyOptionEngine';
import lightThemeStyles from './styles/lightThemeStyles';
import {
  parseOptionChainCSV,
  calculateMaxPain,
  calculatePCR,
  findSupportResistance,
  detectSmartMoney,
  findOIConcentration,
  getTopOIChanges,
  compareWithPrevious,
  filterStrikesAroundSpot,
  classifyMajorOIEvents,
  calculateMarketSentiment,
} from './utils/optionAnalysis';

const Dashboard = ({ onOpenStockStrategy }) => {
  const [weeklyData, setWeeklyData] = useState(null);
  const [monthlyData, setMonthlyData] = useState(null);
  const [nextMonthData, setNextMonthData] = useState(null);
  const [prevWeeklyData, setPrevWeeklyData] = useState(null);
  const [prevMonthlyData, setPrevMonthlyData] = useState(null);
  const [prevNextMonthData, setPrevNextMonthData] = useState(null);
  const [fileMetadata, setFileMetadata] = useState({ weekly: null, monthly: null, nextMonth: null });
  const [spotPrice, setSpotPrice] = useState(25500);
  const [capital, setCapital]       = useState(500000);   // ← user-editable
  const [riskPercent, setRiskPercent] = useState(2);       // ← user-editable
  const [analysis, setAnalysis] = useState({ weekly: null, monthly: null, nextMonth: null });
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [dataFolder, setDataFolder] = useState('');
  const [generatingPdf, setGeneratingPdf] = useState(false);

  // ✅ CHANGE 1: Add refreshStatus for user feedback
  const [refreshStatus, setRefreshStatus] = useState('');

  // ── INTRADAY OI TRACKING ────────────────────────────────
  // dailyBaseline = first CSV loaded today (9:15 AM snapshot)
  // snapshotCount = how many refreshes since first load
  const dailyBaselineWeekly    = useRef(null);
  const dailyBaselineMonthly   = useRef(null);
  const dailyBaselineNextMonth = useRef(null);
  const snapshotCount          = useRef(0);
  const [intradayStats, setIntradayStats] = useState(null);
  // ────────────────────────────────────────────────────────

  const fileInputRef = useRef(null);
  // ✅ CHANGE 2: Add a hidden second input for refresh re-scan
  const refreshInputRef = useRef(null);
  const lastFileTimestamps = useRef({ weekly: 0, monthly: 0, nextMonth: 0 });
  const reportContentRef = useRef(null);

  // ─────────────────────────────────────────────────────────
  // Reusable: split a FileList into 3 categories
  // ─────────────────────────────────────────────────────────
  const splitFiles = (files) => {
    const weekly = [], monthly = [], nextMonth = [];
    for (const f of files) {
      const path = f.webkitRelativePath.toLowerCase();
      if (!path.endsWith('.csv')) continue;
      if      (path.includes('weeklydata')    || path.includes('weekly_data'))     weekly.push(f);
      else if (path.includes('monthlydata')   || path.includes('monthly_data'))    monthly.push(f);
      else if (path.includes('nextmonthdata') || path.includes('next_month_data')) nextMonth.push(f);
    }
    return { weekly, monthly, nextMonth };
  };

  // ─────────────────────────────────────────────────────────
  // Initial folder selection (unchanged behaviour)
  // ─────────────────────────────────────────────────────────
  const handleFolderSelect = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setLoading(true);
    try {
      const folderPath = files[0].webkitRelativePath || files[0].name;
      setDataFolder(folderPath.split('/')[0]);
      const { weekly, monthly, nextMonth } = splitFiles(files);
      await loadLatestFiles(weekly, monthly, nextMonth);
    } catch (error) {
      console.error('Error in handleFolderSelect:', error);
      alert('Error loading folder: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────
  // ✅ CHANGE 3: Refresh button handler
  // Triggers hidden input → user re-selects SAME folder → 
  // timestamps reset so every newest file is treated as new
  // ─────────────────────────────────────────────────────────
  const handleRefresh = () => {
    if (!dataFolder) {
      alert('Please select a data folder first');
      return;
    }
    // Reset timestamps → forces reload of latest files
    lastFileTimestamps.current = { weekly: 0, monthly: 0, nextMonth: 0 };
    // Clear value so onChange fires even if user picks same folder
    refreshInputRef.current.value = '';
    refreshInputRef.current.click();
  };

  // ✅ CHANGE 4: Handler for the hidden refresh input
  const handleRefreshSelect = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;
    setLoading(true);
    setRefreshStatus('');
    try {
      const { weekly, monthly, nextMonth } = splitFiles(files);
      await loadLatestFiles(weekly, monthly, nextMonth);
      const time = new Date().toLocaleTimeString();
      setRefreshStatus(`✅ Refreshed at ${time}`);
      setTimeout(() => setRefreshStatus(''), 4000);
    } catch (error) {
      console.error('Refresh error:', error);
      setRefreshStatus('❌ Refresh failed: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

  // ─────────────────────────────────────────────────────────
  // Load latest CSV from each folder (unchanged)
  // ─────────────────────────────────────────────────────────
  const loadLatestFiles = async (weeklyFiles, monthlyFiles, nextMonthFiles) => {
    try {
      const getLatestFile = (files) => {
        if (files.length === 0) return null;
        return files.sort((a, b) => b.lastModified - a.lastModified)[0];
      };

      const latestWeekly    = getLatestFile(weeklyFiles);
      const latestMonthly   = getLatestFile(monthlyFiles);
      const latestNextMonth = getLatestFile(nextMonthFiles);
      let hasNewData = false;

      if (latestWeekly && latestWeekly.lastModified > lastFileTimestamps.current.weekly) {
        const parsed = parseOptionChainCSV(await latestWeekly.text());
        // ── INTRADAY: store baseline on first load, prev on subsequent ──
        if (!dailyBaselineWeekly.current) {
          dailyBaselineWeekly.current = parsed; // first load = 9:15 AM baseline
        }
        setPrevWeeklyData(weeklyData);
        setWeeklyData(parsed);
        lastFileTimestamps.current.weekly = latestWeekly.lastModified;
        setFileMetadata(prev => ({ ...prev, weekly: { name: latestWeekly.name, lastModified: latestWeekly.lastModified } }));
        hasNewData = true;
        console.log('✅ Weekly loaded:', latestWeekly.name);
      }

      if (latestMonthly && latestMonthly.lastModified > lastFileTimestamps.current.monthly) {
        const parsed = parseOptionChainCSV(await latestMonthly.text());
        if (!dailyBaselineMonthly.current) dailyBaselineMonthly.current = parsed;
        setPrevMonthlyData(monthlyData);
        setMonthlyData(parsed);
        lastFileTimestamps.current.monthly = latestMonthly.lastModified;
        setFileMetadata(prev => ({ ...prev, monthly: { name: latestMonthly.name, lastModified: latestMonthly.lastModified } }));
        hasNewData = true;
        console.log('✅ Monthly loaded:', latestMonthly.name);
      }

      if (latestNextMonth && latestNextMonth.lastModified > lastFileTimestamps.current.nextMonth) {
        const parsed = parseOptionChainCSV(await latestNextMonth.text());
        if (!dailyBaselineNextMonth.current) dailyBaselineNextMonth.current = parsed;
        setPrevNextMonthData(nextMonthData);
        setNextMonthData(parsed);
        lastFileTimestamps.current.nextMonth = latestNextMonth.lastModified;
        setFileMetadata(prev => ({ ...prev, nextMonth: { name: latestNextMonth.name, lastModified: latestNextMonth.lastModified } }));
        hasNewData = true;
        console.log('✅ Next month loaded:', latestNextMonth.name);
      }

      if (hasNewData) {
        snapshotCount.current += 1;
        setLastUpdated(new Date());
        console.log('✅ New data loaded — snapshot #', snapshotCount.current);
      }
    } catch (error) {
      console.error('Error loading files:', error);
      alert('Error loading CSV files. Please check the format.');
    }
  };

  // ─────────────────────────────────────────────────────────
  // Days to expiry from filename
  // Handles: option-chain-ED-NIFTY-24-Feb-2026 (1).csv
  //          NIFTY-24-Feb-2026.csv  (legacy)
  // ─────────────────────────────────────────────────────────
  const getDaysToExpiryFromFileName = (fileName) => {
    if (!fileName) return 7;

    // Match dd-Mon-yyyy anywhere in filename
    const match = fileName.match(/(\d{2}-[A-Za-z]{3}-\d{4})/);
    if (!match) return 7;

    const parts    = match[1].split('-');   // ["24","Feb","2026"]
    const day      = parseInt(parts[0], 10);
    const monthStr = parts[1];
    const year     = parseInt(parts[2], 10);

    const monthMap = {
      Jan:0, Feb:1, Mar:2, Apr:3, May:4, Jun:5,
      Jul:6, Aug:7, Sep:8, Oct:9, Nov:10, Dec:11
    };
    const month = monthMap[monthStr];
    if (month === undefined) return 7;

    const expiryDate = new Date(year, month, day, 15, 30, 0); // 3:30 PM expiry
    const today      = new Date();
    today.setHours(0, 0, 0, 0);

    const diffDays = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
    console.log(`📅 Expiry: "${match[1]}" → ${diffDays} days remaining`);
    return diffDays > 0 ? diffDays : 0;
  };

  // ─────────────────────────────────────────────────────────
  // Analyze single expiry + enrich with intraday OI deltas
  // ─────────────────────────────────────────────────────────
  const analyzeExpiry = (data, previousData, baselineData, expiryType = 'MONTHLY') => {
    const maxPain           = calculateMaxPain(data);
    const pcr               = calculatePCR(data);
    const sentiment         = calculateMarketSentiment(data);
    const supportResistance = findSupportResistance(data);
    const smartMoney        = detectSmartMoney(data, previousData);
    const oiConcentration   = findOIConcentration(data);
    const topOIChanges      = getTopOIChanges(data, 15);
    const focusedStrikes    = filterStrikesAroundSpot(data, spotPrice, 10);
    const changes           = previousData ? compareWithPrevious(data, previousData) : null;
    const majorEvents       = previousData ? classifyMajorOIEvents(data, previousData, 50000) : [];

    // ── INTRADAY: compute real snapshot delta and daily delta ──
    const computeIntradayOI = (current, prev) => {
      if (!current || !prev) return null;
      const prevMap = new Map(prev.map(r => [r.strike, r]));
      return current.map(row => {
        const p = prevMap.get(row.strike);
        return {
          ...row,
          call: {
            ...row.call,
            snapshotOIChange: p ? row.call.oi - p.call.oi : 0,  // last 15-min delta
          },
          put: {
            ...row.put,
            snapshotOIChange: p ? row.put.oi - p.put.oi : 0,    // last 15-min delta
          },
        };
      });
    };

    const computeBaselineOI = (current, baseline) => {
      if (!current || !baseline) return null;
      const baseMap = new Map(baseline.map(r => [r.strike, r]));
      return current.map(row => {
        const b = baseMap.get(row.strike);
        return {
          ...row,
          call: {
            ...row.call,
            baselineOIChange: b ? row.call.oi - b.call.oi : 0,  // since 9:15 AM
          },
          put: {
            ...row.put,
            baselineOIChange: b ? row.put.oi - b.put.oi : 0,    // since 9:15 AM
          },
        };
      });
    };

    // Enrich data with both deltas
    const withSnapshot = computeIntradayOI(data, previousData) || data;
    const withBaseline = computeBaselineOI(withSnapshot, baselineData) || withSnapshot;

    const fileName =
      expiryType === 'WEEKLY'  ? fileMetadata.weekly?.name :
      expiryType === 'MONTHLY' ? fileMetadata.monthly?.name :
                                 fileMetadata.nextMonth?.name;

    const daysToExpiry = getDaysToExpiryFromFileName(fileName);

    // ── DYNAMIC: Calculate real IV percentile from ATM row ──
    const atmRow = data.reduce((best, curr) =>
      Math.abs(curr.strike - spotPrice) < Math.abs(best.strike - spotPrice) ? curr : best
    );
    const atmCallIV    = atmRow?.call?.iv || 14;
    const atmPutIV     = atmRow?.put?.iv  || 14;
    const avgATMIV     = (atmCallIV + atmPutIV) / 2;
    const NIFTY_HIST_IV = 14;
    const ivPercentile = Math.min(100, Math.max(1, Math.round((avgATMIV / NIFTY_HIST_IV) * 50)));

    console.log(`📊 ${expiryType} | DTE: ${daysToExpiry} | ATM IV: ${avgATMIV.toFixed(1)} | IV%ile: ${ivPercentile} | File: ${fileName}`);

    const optionSignal = generateNiftyOptionSignal({
      optionChain:  withBaseline,   // ← enriched data with both deltas
      previousData: previousData,
      spotPrice:    spotPrice,
      pcr,
      walls:        supportResistance,
      ivPercentile,
      daysToExpiry,
      capital:      capital,
      riskPercent:  riskPercent,
      snapshotCount: snapshotCount.current,
    });

    return { maxPain, pcr, sentiment, supportResistance, smartMoney, oiConcentration,
             topOIChanges, focusedStrikes, changes, majorEvents, optionSignal,
             enrichedChain: withBaseline };   // ← for UI display
  };

  // ─────────────────────────────────────────────────────────
  // Analysis useEffect (unchanged)
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!weeklyData && !monthlyData && !nextMonthData) {
      setAnalysis({ weekly: null, monthly: null, nextMonth: null });
      return;
    }
    setAnalysis({
      weekly:    weeklyData    ? analyzeExpiry(weeklyData,    prevWeeklyData,    dailyBaselineWeekly.current,    'WEEKLY')     : null,
      monthly:   monthlyData   ? analyzeExpiry(monthlyData,   prevMonthlyData,   dailyBaselineMonthly.current,   'MONTHLY')    : null,
      nextMonth: nextMonthData ? analyzeExpiry(nextMonthData, prevNextMonthData, dailyBaselineNextMonth.current, 'NEXT_MONTH') : null,
    });
  }, [weeklyData, monthlyData, nextMonthData, prevWeeklyData, prevMonthlyData, prevNextMonthData, spotPrice]);

  // ─────────────────────────────────────────────────────────
  // PDF (unchanged)
  // ─────────────────────────────────────────────────────────
  const handleGeneratePdf = async () => {
    const el = reportContentRef.current;
    if (!el) return;
    setGeneratingPdf(true);
    try {
      await generateReportPdf(el, `index-options-report-${new Date().toISOString().slice(0,10)}.pdf`);
    } catch (err) {
      console.error('PDF generation failed:', err);
      alert('Could not generate PDF. Try again.');
    } finally {
      setGeneratingPdf(false);
    }
  };

  // ─────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────
  return (
    <div style={styles.container}>

      {/* ✅ HIDDEN input — triggered by Refresh button, re-scans folder */}
      <input
        type="file"
        webkitdirectory=""
        directory=""
        multiple
        ref={refreshInputRef}
        onChange={handleRefreshSelect}
        style={{ display: 'none' }}
      />

      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <h1 style={styles.mainTitle}>📊 Option Chain Dashboard</h1>
          <p style={styles.subtitle}>
            ⏱️ Last Data Load: {lastUpdated ? lastUpdated.toLocaleString() : 'Not loaded yet'}
          </p>
          {/* ✅ Refresh status message */}
          {refreshStatus && (
            <p style={{
              margin: '4px 0 0', fontSize: '13px', fontWeight: '600',
              color: refreshStatus.startsWith('✅') ? '#10b981' : '#ef4444',
            }}>
              {refreshStatus}
            </p>
          )}
        </div>
        <div style={styles.headerRight}>
          <button type="button" onClick={handleGeneratePdf} disabled={generatingPdf} style={styles.pdfBtn}>
            {generatingPdf ? '⏳ Generating…' : '📄 Generate PDF Report'}
          </button>
          {onOpenStockStrategy && (
            <button type="button" onClick={onOpenStockStrategy} style={styles.stockStrategyBtn}>
              📈 Stock Options Strategy
            </button>
          )}
          {/* ✅ Refresh button — now works correctly */}
          <button
            onClick={handleRefresh}
            style={{ ...styles.refreshBtn, opacity: !dataFolder ? 0.5 : 1 }}
            disabled={!dataFolder}
            title="Add new CSV to folder, then click here to load it"
          >
            🔄 Refresh Data
          </button>
        </div>
      </div>

      <div ref={reportContentRef}>
        {/* Info Banner */}
        {dataFolder && (
          <div style={styles.infoBanner}>
            <div style={styles.infoSection}>
              <div style={styles.infoTitle}>✅ How to Load New Data</div>
              <div style={styles.infoText}>
                <strong>Step 1:</strong> Drop your new CSV file into the correct sub-folder on your computer.<br />
                <strong>Step 2:</strong> Click <strong>🔄 Refresh Data</strong> → select the same folder → newest file loads automatically.
              </div>
              <ul style={styles.infoList}>
                <li>📁 …/weeklydata/ or weekly_data/</li>
                <li>📁 …/monthlydata/ or monthly_data/</li>
                <li>📁 …/nextmonthdata/ or next_month_data/</li>
              </ul>
              <div style={{ ...styles.infoText, color: '#fbbf24' }}>
                ⚠️ Browser security prevents automatic folder watching — one click on 🔄 Refresh Data is all you need.
              </div>
            </div>
            <div style={styles.toggleSection}>
              <label style={styles.toggleLabel}>
                <input
                  type="checkbox"
                  checked={autoRefresh}
                  onChange={(e) => setAutoRefresh(e.target.checked)}
                  style={styles.checkbox}
                />
                <span>Click 🔄 Refresh Data after adding new files</span>
              </label>
            </div>
          </div>
        )}

        {/* NIFTY Option Signals */}
        {dataFolder && (
          <>
            {analysis.weekly?.optionSignal && (
              <NiftyOptionSignals
                signal={analysis.weekly.optionSignal}
                spotPrice={spotPrice}
                expiry="WEEKLY"
                enrichedChain={analysis.weekly.enrichedChain}
                snapshotCount={snapshotCount.current}
              />
            )}
            {analysis.monthly?.optionSignal && (
              <NiftyOptionSignals
                signal={analysis.monthly.optionSignal}
                spotPrice={spotPrice}
                expiry="MONTHLY"
                enrichedChain={analysis.monthly.enrichedChain}
                snapshotCount={snapshotCount.current}
              />
            )}
            {analysis.nextMonth?.optionSignal && (
              <NiftyOptionSignals
                signal={analysis.nextMonth.optionSignal}
                spotPrice={spotPrice}
                expiry="NEXT_MONTH"
                enrichedChain={analysis.nextMonth.enrichedChain}
                snapshotCount={snapshotCount.current}
              />
            )}
          </>
        )}

        {/* Folder Upload Section */}
        {!dataFolder && (
          <div style={styles.uploadSection}>
            <div style={styles.uploadCard}>
              <div style={styles.uploadIcon}>📂</div>
              <h2 style={styles.uploadTitle}>Select Data Folder</h2>
              <p style={styles.uploadText}>
                Choose the main folder containing: weeklydata, monthlydata, nextmonthdata sub-folders
              </p>
              <label style={styles.uploadLabel}>
                <input
                  type="file"
                  webkitdirectory=""
                  directory=""
                  multiple
                  onChange={handleFolderSelect}
                  ref={fileInputRef}
                  style={styles.fileInput}
                />
                <span style={styles.uploadButton}>Select Folder</span>
              </label>
              <div style={styles.uploadHint}>
                After loading, use 🔄 Refresh Data whenever you add new CSV files
              </div>
            </div>
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div style={styles.loading}>
            <div style={styles.spinner} />
            <p style={styles.loadingText}>Loading option chain data...</p>
          </div>
        )}

        {/* Main Dashboard */}
        {dataFolder && !loading && (
          <>
            {/* Spot Price + Capital + Risk Controls */}
            <div style={styles.spotSection}>
              <h3 style={styles.sectionTitle}>📍 Trading Parameters</h3>
              <div style={styles.spotControl}>
                <div>
                  <div style={{fontSize:'11px',color:'#64748b',fontWeight:'700',marginBottom:'4px',textTransform:'uppercase'}}>Spot Price</div>
                  <input
                    type="number"
                    value={spotPrice}
                    onChange={(e) => setSpotPrice(Number(e.target.value))}
                    style={styles.spotInput}
                  />
                </div>
                <div>
                  <div style={{fontSize:'11px',color:'#64748b',fontWeight:'700',marginBottom:'4px',textTransform:'uppercase'}}>Your Capital (₹)</div>
                  <input
                    type="number"
                    value={capital}
                    onChange={(e) => setCapital(Number(e.target.value))}
                    style={{...styles.spotInput, width:'160px', borderColor:'rgba(251,191,36,0.4)'}}
                    step="100000"
                  />
                </div>
                <div>
                  <div style={{fontSize:'11px',color:'#64748b',fontWeight:'700',marginBottom:'4px',textTransform:'uppercase'}}>Risk Per Trade (%)</div>
                  <input
                    type="number"
                    value={riskPercent}
                    onChange={(e) => setRiskPercent(Number(e.target.value))}
                    style={{...styles.spotInput, width:'100px', borderColor:'rgba(239,68,68,0.4)'}}
                    min="0.5" max="5" step="0.5"
                  />
                </div>
                <div style={{display:'flex',flexDirection:'column',gap:'4px',justifyContent:'flex-end'}}>
                  <div style={{fontSize:'12px',color:'#10b981',fontWeight:'700'}}>
                    Max Risk: ₹{Math.round(capital * riskPercent / 100).toLocaleString()}
                  </div>
                  <div style={{fontSize:'11px',color:'#64748b'}}>
                    Strikes ±10 around spot
                  </div>
                </div>
              </div>
            </div>

            {/* Market Sentiment Cards */}
            <div style={styles.sentimentSection}>
              <h3 style={styles.sectionTitle}>📊 Market Sentiment Analysis</h3>
              <div style={styles.sentimentGrid}>
                {analysis.weekly?.sentiment && fileMetadata.weekly && (
                  <MarketSentimentCard sentiment={analysis.weekly.sentiment}    expiry="📅 Weekly Expiry"     fileName={fileMetadata.weekly.name}    lastModified={fileMetadata.weekly.lastModified} />
                )}
                {analysis.monthly?.sentiment && fileMetadata.monthly && (
                  <MarketSentimentCard sentiment={analysis.monthly.sentiment}   expiry="📅 Monthly Expiry"    fileName={fileMetadata.monthly.name}   lastModified={fileMetadata.monthly.lastModified} />
                )}
                {analysis.nextMonth?.sentiment && fileMetadata.nextMonth && (
                  <MarketSentimentCard sentiment={analysis.nextMonth.sentiment} expiry="📅 Next Month Expiry" fileName={fileMetadata.nextMonth.name} lastModified={fileMetadata.nextMonth.lastModified} />
                )}
              </div>
            </div>

            {/* OI Concentration Chart */}
            {analysis.weekly?.oiConcentration && (
              <>
                <h3 style={styles.sectionTitle}>📈 Open Interest Concentration Chart</h3>
                <OIConcentrationChart data={analysis.weekly.oiConcentration} spotPrice={spotPrice} />
              </>
            )}

            {/* Focused Strikes Tables */}
            {analysis.weekly?.focusedStrikes && (
              <FocusedStrikesView data={analysis.weekly.focusedStrikes}    changes={analysis.weekly.changes}    spotPrice={spotPrice} title="📋 Weekly Option Chain"     expiry="WEEKLY" />
            )}
            {analysis.monthly?.focusedStrikes && (
              <FocusedStrikesView data={analysis.monthly.focusedStrikes}   changes={analysis.monthly.changes}   spotPrice={spotPrice} title="📋 Monthly Option Chain"    expiry="MONTHLY" />
            )}
            {analysis.nextMonth?.focusedStrikes && (
              <FocusedStrikesView data={analysis.nextMonth.focusedStrikes} changes={analysis.nextMonth.changes} spotPrice={spotPrice} title="📋 Next Month Option Chain" expiry="NEXT_MONTH" />
            )}

            {/* Major OI Events */}
            {analysis.weekly?.majorEvents?.length > 0 && (
              <MajorOIEvents events={analysis.weekly.majorEvents.slice(0,30)}    title="🚨 Major OI Events - Weekly Expiry (Huge Moves > 50,000 Contracts)" />
            )}
            {analysis.monthly?.majorEvents?.length > 0 && (
              <MajorOIEvents events={analysis.monthly.majorEvents.slice(0,30)}   title="🚨 Major OI Events - Monthly Expiry (Huge Moves > 50,000 Contracts)" />
            )}
            {analysis.nextMonth?.majorEvents?.length > 0 && (
              <MajorOIEvents events={analysis.nextMonth.majorEvents.slice(0,30)} title="🚨 Major OI Events - Next Month Expiry (Huge Moves > 50,000 Contracts)" />
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div style={styles.footer}>
        <p style={styles.footerText}>
          💡 Showing 10 strikes around spot (±5 strikes) | Click 🔄 Refresh Data to load new files
        </p>
        <p style={styles.footerCopy}>Advanced Options Dashboard v4.0 | Built with React & Recharts</p>
      </div>
    </div>
  );
};

const styles = {
  container:      { minHeight: '100vh', background: '#0a0e27', padding: '20px', maxWidth: '1400px', margin: '0 auto' },
  header:         { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '30px', flexWrap: 'wrap', gap: '20px' },
  headerLeft:     {},
  mainTitle:      { fontSize: '36px', fontWeight: '800', background: 'linear-gradient(135deg, #60a5fa 0%, #a78bfa 100%)', WebkitBackgroundClip: 'text', WebkitTextFillColor: 'transparent', backgroundClip: 'text', margin: 0, marginBottom: '8px' },
  subtitle:       { fontSize: '16px', color: '#94a3b8', margin: 0 },
  headerRight:    { display: 'flex', flexDirection: 'column', gap: '8px', alignItems: 'flex-end' },
  pdfBtn:         { padding: '12px 24px', background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  stockStrategyBtn: { padding: '12px 24px', background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  refreshBtn:     { padding: '12px 24px', background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  infoBanner:     { background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', borderRadius: '12px', padding: '20px', marginBottom: '24px', border: '1px solid rgba(148,163,184,0.1)' },
  infoSection:    { marginBottom: '16px' },
  infoTitle:      { fontSize: '16px', fontWeight: '700', color: '#10b981', marginBottom: '12px' },
  infoText:       { fontSize: '14px', color: '#cbd5e1', marginBottom: '8px', lineHeight: '1.6' },
  infoList:       { listStyle: 'none', padding: 0, margin: '12px 0', color: '#94a3b8', fontSize: '13px' },
  toggleSection:  { paddingTop: '12px', borderTop: '1px solid rgba(148,163,184,0.1)' },
  toggleLabel:    { display: 'flex', alignItems: 'center', gap: '8px', fontSize: '14px', color: '#e2e8f0', fontWeight: '600', cursor: 'pointer' },
  checkbox:       { width: '18px', height: '18px', cursor: 'pointer' },
  spotSection:    { background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', borderRadius: '12px', padding: '20px', marginBottom: '24px', border: '1px solid rgba(148,163,184,0.1)' },
  sectionTitle:   { fontSize: '18px', fontWeight: '700', color: '#f1f5f9', marginBottom: '16px' },
  spotControl:    { display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' },
  spotInput:      { padding: '12px 20px', background: 'rgba(30,41,59,0.5)', border: '2px solid rgba(59,130,246,0.3)', borderRadius: '8px', color: '#f1f5f9', fontSize: '18px', fontWeight: '600', width: '160px' },
  spotInfo:       { fontSize: '14px', color: '#94a3b8' },
  sentimentSection: { marginBottom: '24px' },
  sentimentGrid:  { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '20px' },
  uploadSection:  { display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '60vh' },
  uploadCard:     { background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', borderRadius: '20px', padding: '60px 40px', textAlign: 'center', border: '2px dashed rgba(148,163,184,0.3)', maxWidth: '500px' },
  uploadIcon:     { fontSize: '64px', marginBottom: '20px' },
  uploadTitle:    { fontSize: '24px', fontWeight: '700', color: '#f1f5f9', marginBottom: '12px' },
  uploadText:     { fontSize: '15px', color: '#94a3b8', marginBottom: '30px' },
  uploadLabel:    { display: 'inline-block', marginBottom: '16px' },
  fileInput:      { display: 'none' },
  uploadButton:   { display: 'inline-block', padding: '14px 32px', background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)', borderRadius: '10px', color: 'white', fontSize: '16px', fontWeight: '600', cursor: 'pointer' },
  uploadHint:     { fontSize: '13px', color: '#64748b', fontStyle: 'italic' },
  loading:        { display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '60vh', gap: '20px' },
  spinner:        { width: '50px', height: '50px', border: '4px solid rgba(148,163,184,0.1)', borderTop: '4px solid #60a5fa', borderRadius: '50%', animation: 'spin 1s linear infinite' },
  loadingText:    { fontSize: '16px', color: '#94a3b8' },
  card:           { background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', borderRadius: '16px', padding: '24px', border: '1px solid rgba(148,163,184,0.1)', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.3)', marginBottom: '24px' },
  cardTitle:      { fontSize: '18px', fontWeight: '600', color: '#f1f5f9', marginBottom: '20px' },
  footer:         { marginTop: '40px', padding: '24px', textAlign: 'center', borderTop: '1px solid rgba(148,163,184,0.1)' },
  footerText:     { fontSize: '14px', color: '#60a5fa', marginBottom: '12px' },
  footerCopy:     { fontSize: '13px', color: '#64748b' },
};

const styleSheet = document.styleSheets[0];
styleSheet.insertRule(`@keyframes spin{0%{transform:rotate(0deg)}100%{transform:rotate(360deg)}}`, styleSheet.cssRules.length);

export default Dashboard;
