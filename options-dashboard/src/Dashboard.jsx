import React, { useState, useEffect, useRef, useMemo } from 'react';
import { generateReportPdf } from './utils/generateReportPdf';
import MarketSentimentCard from './components/MarketSentimentCard';
import SmartMoneyDetector from './components/SmartMoneyDetector';
import OIConcentrationChart from './components/OIConcentrationChart';
import StrikeOITracker from './components/StrikeOITracker';
import OptionChainTable from './components/OptionChainTable';
import FocusedStrikesView from './components/FocusedStrikesView';
import MajorOIEvents from './components/MajorOIEvents';
import NiftyOptionSignals from './components/NiftyOptionSignals';
import NiftyOptionSignalsLightTheme from './styles/NiftyOptionSignals-LightTheme';
import { generateNiftyOptionSignal } from './utils/niftyOptionEngine';
import {
  importOptionChainSnapshot,
  getLatestOptionChainSnapshot,
  getSpotSeries,
  fetchOptionChainFromUrl,
  sendSignalEmailAlert,
  logOptionTradeSignal,
  logOptionSignalDecision,
  getAdaptiveSignalProfile,
  getSignalRiskState,
  fetchAndStoreIndiaVix,
  getLatestIndiaVix,
  getExpiryCalendar,
  getExpiryCoverage,
} from './utils/dbApi';
import lightThemeStyles from './styles/lightThemeStyles';
import {
  calculateGammaExposure,
  calculateDealerPositioning,
  detectGammaSqueeze
} from './utils/gammaAnalysis';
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
import { calculateRecentMarketStats } from './utils/regimeLearning';

const API_URLS_STORAGE_KEY = 'options_dashboard_api_urls_v1';
const API_POLL_MIN_STORAGE_KEY = 'options_dashboard_api_poll_min_v1';
const API_AUTO_AFTER_330_STORAGE_KEY = 'options_dashboard_api_auto_after_330_v1';
const NSE_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const REGIME_STATS_CACHE_MS = 15 * 60 * 1000;

const readPersistedApiUrls = () => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return { weekly: '', monthly: '', nextMonth: '' };
    }
    const raw = window.localStorage.getItem(API_URLS_STORAGE_KEY);
    if (!raw) return { weekly: '', monthly: '', nextMonth: '' };
    const parsed = JSON.parse(raw);
    return {
      weekly: String(parsed?.weekly || ''),
      monthly: String(parsed?.monthly || ''),
      nextMonth: String(parsed?.nextMonth || ''),
    };
  } catch (_e) {
    return { weekly: '', monthly: '', nextMonth: '' };
  }
};

const readPersistedPollMin = () => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 3;
    const raw = window.localStorage.getItem(API_POLL_MIN_STORAGE_KEY);
    const n = Number(raw);
    if (!Number.isFinite(n)) return 3;
    return Math.max(1, Math.min(60, Math.round(n)));
  } catch (_e) {
    return 3;
  }
};

const readPersistedAutoAfter330 = () => {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    const raw = window.localStorage.getItem(API_AUTO_AFTER_330_STORAGE_KEY);
    return raw === '1';
  } catch (_e) {
    return false;
  }
};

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
  const nseDate = formatIsoToNseExpiry(isoDate);
  if (!nseDate) return '';
  return `https://www.nseindia.com/api/option-chain-v3?type=Indices&symbol=NIFTY&expiry=${encodeURIComponent(nseDate)}`;
};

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
  const [apiLoading, setApiLoading] = useState(false);
  const [apiUrls, setApiUrls] = useState(() => readPersistedApiUrls());
  const [apiPollIntervalMin, setApiPollIntervalMin] = useState(() => readPersistedPollMin());
  const [allowAutoApiAfter330, setAllowAutoApiAfter330] = useState(() => readPersistedAutoAfter330());
  const [showApiUrlInputs, setShowApiUrlInputs] = useState(false);
  const [nextApiRefreshInSec, setNextApiRefreshInSec] = useState(null);
  const [adaptiveProfile, setAdaptiveProfile] = useState(null);
  const [riskState, setRiskState] = useState(null);
  const [indiaVix, setIndiaVix] = useState(null);
  const [expiryCalendar, setExpiryCalendar] = useState([]);
  const [expiryCoverage, setExpiryCoverage] = useState(null);
  const [dbPreviousClose, setDbPreviousClose] = useState(null);
  const [recentMarketStats, setRecentMarketStats] = useState(null);
  const [useLightSignalTheme, setUseLightSignalTheme] = useState(false);
  const [showHeaderMenu, setShowHeaderMenu] = useState(false);
  const SignalCardComponent = useLightSignalTheme ? NiftyOptionSignalsLightTheme : NiftyOptionSignals;
  const rootContainerStyle = useLightSignalTheme
    ? {
        ...styles.container,
        background: lightThemeStyles?.dashboard?.background || '#f8fafc',
      }
    : styles.container;
  const openLearningAnalytics = () => {
    const target = `${window.location.origin}${window.location.pathname}?view=learning`;
    window.open(target, '_blank', 'noopener,noreferrer');
  };
  const openNwePattern = () => {
    const target = `${window.location.origin}${window.location.pathname}?view=nwe`;
    window.open(target, '_blank', 'noopener,noreferrer');
  };
  const openMarketIntelligence = () => {
    const target = `${window.location.origin}${window.location.pathname}?view=intelligence`;
    window.open(target, '_blank', 'noopener,noreferrer');
  };
  const openAdminApiPanel = () => {
    const target = `${window.location.origin}${window.location.pathname}?view=adminapi`;
    window.open(target, '_blank', 'noopener,noreferrer');
  };
  const openExpiryManager = () => {
    const target = `${window.location.origin}${window.location.pathname}?view=expiry`;
    window.open(target, '_blank', 'noopener,noreferrer');
  };

  // ✅ CHANGE 1: Add refreshStatus for user feedback
  const [refreshStatus, setRefreshStatus] = useState('');
  const [dbSaveStatus, setDbSaveStatus] = useState({
    WEEKLY: null,
    MONTHLY: null,
    NEXT_MONTH: null,
  });

  // ── INTRADAY OI TRACKING ────────────────────────────────
  // dailyBaseline = first CSV loaded today (9:15 AM snapshot)
  // snapshotCount = how many refreshes since first load
  const dailyBaselineWeekly    = useRef(null);
  const dailyBaselineMonthly   = useRef(null);
  const dailyBaselineNextMonth = useRef(null);
  const snapshotCount          = useRef(0);
  const apiUrlsRef             = useRef({ weekly: '', monthly: '', nextMonth: '' });
  const apiLoadingRef          = useRef(false);
  const nextApiPollAtRef       = useRef(null);
  const autoCutoffNoticeShownRef = useRef(false);
  const spotHistoryRef         = useRef([]);
  const apiDayProfileRef       = useRef({
    dayKey: null,
    previousClose: null,
    openSpot: null,
    highSpot: null,
    lowSpot: null,
    lastSpot: null,
    samples: 0,
  });
  const [intradayStats, setIntradayStats] = useState(null);

  useEffect(() => {
    const s = Number(spotPrice);
    if (!Number.isFinite(s) || s <= 0) return;
    const prev = Array.isArray(spotHistoryRef.current) ? spotHistoryRef.current : [];
    if (prev[0] === s) return;
    spotHistoryRef.current = [s, ...prev].slice(0, 40);
  }, [spotPrice]);

  const toIstDateTime = (value) => {
    if (!value) return 'N/A';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'N/A';
    return d.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', hour12: true });
  };
  
  // ── STRIKE OI TRACKER HISTORY ──────────────────────────
  // Store OI history across refreshes for time-series chart
  const [oiHistory, setOIHistory] = useState({
    weekly:    { timestamps: [], strikes: {} },
    monthly:   { timestamps: [], strikes: {} },
    nextMonth: { timestamps: [], strikes: {} },
  });
  const [selectedStrikes, setSelectedStrikes] = useState({
    weekly:    '',
    monthly:   '',
    nextMonth: '',
  });
  const oiHistoryFingerprint = useRef({
    weekly: null,
    monthly: null,
    nextMonth: null,
  });
  const expiryCycleRef = useRef({
    weekly: null,
    monthly: null,
    nextMonth: null,
  });
  // ────────────────────────────────────────────────────────

  const fileInputRef = useRef(null);
  // ✅ CHANGE 2: Add a hidden second input for refresh re-scan
  const refreshInputRef = useRef(null);
  const lastFileTimestamps = useRef({ weekly: 0, monthly: 0, nextMonth: 0 });
  const reportContentRef = useRef(null);
  const lastAlertFingerprintRef = useRef({
    weekly: null,
    monthly: null,
    nextMonth: null,
  });
  const alertMetaRef = useRef({
    weekly: { sentAt: 0, fingerprint: null, priority: 'LOW' },
    monthly: { sentAt: 0, fingerprint: null, priority: 'LOW' },
    nextMonth: { sentAt: 0, fingerprint: null, priority: 'LOW' },
  });
  const decisionFingerprintRef = useRef({
    weekly: null,
    monthly: null,
    nextMonth: null,
  });
  const regimeTransitionRef = useRef({
    lastRegime: null,
    lastSample: 0,
    active: false,
    cooldownLeft: 0,
    from: null,
    to: null,
  });
  const regimeStatsCacheRef = useRef({
    loadedAt: 0,
    stats: null,
  });

  useEffect(() => {
    let mounted = true;
    const loadAdaptiveProfile = async () => {
      try {
        const response = await getAdaptiveSignalProfile(90);
        if (!mounted || !response?.ok) return;
        setAdaptiveProfile(response.profile || null);
      } catch (error) {
        console.error('Adaptive profile fetch failed:', error);
      }
    };

    loadAdaptiveProfile();
    const timer = setInterval(loadAdaptiveProfile, 5 * 60 * 1000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const hydrateRegimeStats = async () => {
      const stats = await loadAdaptiveRegimeStats();
      if (!mounted || !stats) return;
      setRecentMarketStats(stats);
    };

    hydrateRegimeStats();
    const timer = setInterval(hydrateRegimeStats, REGIME_STATS_CACHE_MS);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const hydratePreviousTradingClose = async () => {
      const previousClose = await loadPreviousTradingClose();
      if (!mounted || !Number.isFinite(Number(previousClose)) || Number(previousClose) <= 0) return;
      setDbPreviousClose(Number(previousClose));
      if (!Number.isFinite(Number(apiDayProfileRef.current?.previousClose))) {
        apiDayProfileRef.current = {
          ...apiDayProfileRef.current,
          previousClose: Number(previousClose),
        };
      }
    };

    hydratePreviousTradingClose();
    const timer = setInterval(hydratePreviousTradingClose, 5 * 60 * 1000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    let timer = null;

    const refreshVix = async () => {
      try {
        const fetched = await fetchAndStoreIndiaVix();
        const row = fetched?.row || null;
        if (mounted && row) {
          setIndiaVix(row);
          return;
        }
      } catch (_error) {}

      try {
        const latest = await getLatestIndiaVix();
        if (mounted && latest?.row) {
          setIndiaVix(latest.row);
        }
      } catch (error) {
        console.error('India VIX fetch failed:', error);
      }
    };

    refreshVix();
    timer = setInterval(refreshVix, 3 * 60 * 1000);
    return () => {
      mounted = false;
      if (timer) clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    let mounted = true;
    const loadExpiryState = async () => {
      try {
        const [calendarRes, coverageRes] = await Promise.all([
          getExpiryCalendar(),
          getExpiryCoverage(45),
        ]);
        if (!mounted) return;
        setExpiryCalendar(Array.isArray(calendarRes?.rows) ? calendarRes.rows : []);
        setExpiryCoverage(coverageRes || null);
      } catch (error) {
        console.error('Expiry calendar/coverage fetch failed:', error);
      }
    };
    loadExpiryState();
    const timer = setInterval(loadExpiryState, 5 * 60 * 1000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    if (!Array.isArray(expiryCalendar) || expiryCalendar.length === 0) return;
    const map = { WEEKLY: '', MONTHLY: '', NEXT_MONTH: '' };
    for (const row of expiryCalendar) {
      const slot = String(row?.AutoSlot || '').toUpperCase();
      const date = String(row?.ExpiryDate || '').slice(0, 10);
      if (!date || !map.hasOwnProperty(slot)) continue;
      map[slot] = date;
    }
    if (!map.WEEKLY || !map.MONTHLY || !map.NEXT_MONTH) return;
    const nextUrls = {
      weekly: buildNseOptionChainUrl(map.WEEKLY),
      monthly: buildNseOptionChainUrl(map.MONTHLY),
      nextMonth: buildNseOptionChainUrl(map.NEXT_MONTH),
    };
    const curr = {
      weekly: String(apiUrls.weekly || '').trim(),
      monthly: String(apiUrls.monthly || '').trim(),
      nextMonth: String(apiUrls.nextMonth || '').trim(),
    };
    if (
      nextUrls.weekly &&
      nextUrls.monthly &&
      nextUrls.nextMonth &&
      (curr.weekly !== nextUrls.weekly || curr.monthly !== nextUrls.monthly || curr.nextMonth !== nextUrls.nextMonth)
    ) {
      setApiUrls(nextUrls);
      setRefreshStatus('OK: API URLs auto-updated from active expiry slots');
    }
  }, [expiryCalendar, apiUrls.monthly, apiUrls.nextMonth, apiUrls.weekly]);

  useEffect(() => {
    let mounted = true;
    const loadRiskState = async () => {
      try {
        const response = await getSignalRiskState();
        if (!mounted || !response?.ok) return;
        setRiskState(response);
      } catch (error) {
        console.error('Risk state fetch failed:', error);
      }
    };
    loadRiskState();
    const timer = setInterval(loadRiskState, 60 * 1000);
    return () => {
      mounted = false;
      clearInterval(timer);
    };
  }, []);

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

  const toIsoDate = (value) => {
    if (!value) return null;
    const raw = String(value).trim();

    // Already ISO date.
    const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;

    // Common dd-MMM-yyyy format from NSE payload.
    const ddMon = raw.match(/^(\d{2})-([A-Za-z]{3})-(\d{4})$/);
    if (ddMon) {
      const monthMap = {
        JAN: '01', FEB: '02', MAR: '03', APR: '04', MAY: '05', JUN: '06',
        JUL: '07', AUG: '08', SEP: '09', OCT: '10', NOV: '11', DEC: '12',
      };
      const mm = monthMap[String(ddMon[2]).toUpperCase()];
      if (mm) return `${ddMon[3]}-${mm}-${ddMon[1]}`;
    }

    // dd-mm-yyyy fallback.
    const ddMm = raw.match(/^(\d{2})-(\d{2})-(\d{4})$/);
    if (ddMm) return `${ddMm[3]}-${ddMm[2]}-${ddMm[1]}`;

    // Last fallback: parse and read in UTC to avoid timezone day-shift.
    const parsed = new Date(raw);
    if (Number.isNaN(parsed.getTime())) return null;
    const y = parsed.getUTCFullYear();
    const m = String(parsed.getUTCMonth() + 1).padStart(2, '0');
    const d = String(parsed.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  const getIstDayKeyFromDate = (value) => {
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return null;
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    return year && month && day ? `${year}-${month}-${day}` : null;
  };

  const formatIsoToDdMonYyyy = (isoDate) => {
    if (!isoDate) return null;
    const d = new Date(`${isoDate}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const day = String(d.getDate()).padStart(2, '0');
    return `${day}-${months[d.getMonth()]}-${d.getFullYear()}`;
  };

  const extractExpiryIsoFromApiUrl = (rawUrl) => {
    try {
      const u = new URL(String(rawUrl || '').trim());
      const exp = u.searchParams.get('expiry');
      return toIsoDate(exp);
    } catch (_e) {
      return null;
    }
  };

  const detectPayloadExpiryDate = (payload) => {
    const candidates = [];
    const expiryDates = Array.isArray(payload?.records?.expiryDates) ? payload.records.expiryDates : [];
    expiryDates.forEach((v) => {
      const iso = toIsoDate(v);
      if (iso) candidates.push(iso);
    });
    const rows = payload?.records?.data || payload?.data || payload?.filtered?.data || [];
    rows.forEach((row) => {
      const iso =
        toIsoDate(row?.expiryDate) ||
        toIsoDate(row?.CE?.expiryDate) ||
        toIsoDate(row?.PE?.expiryDate);
      if (iso) candidates.push(iso);
    });
    if (!candidates.length) return null;
    const counts = candidates.reduce((acc, k) => {
      acc[k] = (acc[k] || 0) + 1;
      return acc;
    }, {});
    return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  };

  const getPayloadExpiryDates = (payload) => {
    const set = new Set();
    const expiryDates = Array.isArray(payload?.records?.expiryDates) ? payload.records.expiryDates : [];
    expiryDates.forEach((v) => {
      const iso = toIsoDate(v);
      if (iso) set.add(iso);
    });
    const rows = payload?.records?.data || payload?.data || payload?.filtered?.data || [];
    rows.forEach((row) => {
      const iso =
        toIsoDate(row?.expiryDate) ||
        toIsoDate(row?.CE?.expiryDate) ||
        toIsoDate(row?.PE?.expiryDate);
      if (iso) set.add(iso);
    });
    return Array.from(set).sort();
  };

  const resolveApiBucketExpiryDate = (payload, expiryType) => {
    const expiries = getPayloadExpiryDates(payload);
    if (!expiries.length) return detectPayloadExpiryDate(payload);

    const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const todayIso = toIsoDate(nowIst) || expiries[0];
    const future = expiries.filter((d) => d >= todayIso);
    const active = future.length ? future : expiries;
    const activeMonths = Array.from(new Set(active.map((d) => d.slice(0, 7))));

    if (expiryType === 'WEEKLY') return active[0];
    if (expiryType === 'MONTHLY') {
      const monthKey = activeMonths[0];
      const monthExpiries = active.filter((d) => d.startsWith(monthKey));
      return monthExpiries.length ? monthExpiries[monthExpiries.length - 1] : active[0];
    }
    if (expiryType === 'NEXT_MONTH') {
      const monthKey = activeMonths[Math.min(1, activeMonths.length - 1)];
      const monthExpiries = active.filter((d) => d.startsWith(monthKey));
      if (monthExpiries.length) return monthExpiries[monthExpiries.length - 1];
      return active[Math.min(1, active.length - 1)] || active[0];
    }
    return active[0];
  };

  const resetExpiryBucketState = (bucketKey) => {
    if (bucketKey === 'weekly') {
      setPrevWeeklyData(null);
      dailyBaselineWeekly.current = null;
    } else if (bucketKey === 'monthly') {
      setPrevMonthlyData(null);
      dailyBaselineMonthly.current = null;
    } else if (bucketKey === 'nextMonth') {
      setPrevNextMonthData(null);
      dailyBaselineNextMonth.current = null;
    }
    oiHistoryFingerprint.current[bucketKey] = null;
    setOIHistory((prev) => ({
      ...prev,
      [bucketKey]: { timestamps: [], strikes: {} },
    }));
  };

  const parseNseOptionChainJson = (payload, expiryType = 'WEEKLY', forcedExpiryDate = null) => {
    const rows = payload?.records?.data || payload?.data || payload?.filtered?.data || [];
    const targetExpiryDate = forcedExpiryDate || resolveApiBucketExpiryDate(payload, expiryType);
    const rowMeta = rows.map((row) => {
      const rowExpiry =
        toIsoDate(row?.expiryDate) ||
        toIsoDate(row?.CE?.expiryDate) ||
        toIsoDate(row?.PE?.expiryDate);
      return { row, rowExpiry };
    });
    const rowsWithExpiry = rowMeta.filter((x) => !!x.rowExpiry);
    let filteredRows = rows;
    if (targetExpiryDate && rowsWithExpiry.length > 0) {
      filteredRows = rowMeta
        .filter((x) => x.rowExpiry === targetExpiryDate)
        .map((x) => x.row);
    }
    const normalized = filteredRows
      .map((row) => {
        const ce = row.CE || {};
        const pe = row.PE || {};
        const strike = Number(row.strikePrice || ce.strikePrice || pe.strikePrice || 0);
        if (!strike) return null;
        return {
          strike,
          call: {
            oi: Number(ce.openInterest || 0),
            oiChange: Number(ce.changeinOpenInterest || 0),
            volume: Number(ce.totalTradedVolume || 0),
            iv: Number(ce.impliedVolatility || 0),
            ltp: Number(ce.lastPrice || 0),
            change: Number(ce.change || 0),
            bidQty: Number(ce.buyQuantity1 ?? ce.bidQty ?? 0),
            bid: Number(ce.buyPrice1 ?? ce.bidPrice ?? ce.bidprice ?? 0),
            ask: Number(ce.sellPrice1 ?? ce.askPrice ?? 0),
            askQty: Number(ce.sellQuantity1 ?? ce.askQty ?? 0),
          },
          put: {
            bidQty: Number(pe.buyQuantity1 ?? pe.bidQty ?? 0),
            bid: Number(pe.buyPrice1 ?? pe.bidPrice ?? pe.bidprice ?? 0),
            ask: Number(pe.sellPrice1 ?? pe.askPrice ?? 0),
            askQty: Number(pe.sellQuantity1 ?? pe.askQty ?? 0),
            change: Number(pe.change || 0),
            ltp: Number(pe.lastPrice || 0),
            iv: Number(pe.impliedVolatility || 0),
            volume: Number(pe.totalTradedVolume || 0),
            oiChange: Number(pe.changeinOpenInterest || 0),
            oi: Number(pe.openInterest || 0),
          },
        };
      })
      .filter(Boolean)
      .sort((a, b) => a.strike - b.strike);

    return {
      rows: normalized,
      expiryDate: targetExpiryDate || detectPayloadExpiryDate(payload),
      availableExpiries: getPayloadExpiryDates(payload),
      totalRows: rows.length,
      matchedRows: filteredRows.length,
    };
  };

  const detectDataAnomalies = (currentData, previousData, currentSpot) => {
    if (!Array.isArray(currentData) || currentData.length < 15) {
      return {
        blockTrade: true,
        reasons: ['Option chain rows too few for stable analysis'],
        summary: 'Data quality guard: insufficient rows',
      };
    }
    const spot = Number(currentSpot || 0);
    const nearAtm = Number.isFinite(spot) && spot > 0
      ? currentData.filter((r) => Math.abs(Number(r.strike || 0) - spot) <= 250)
      : currentData.slice(0, 20);
    const quoteIssues = nearAtm.filter((r) => {
      const cb = Number(r.call?.bid || 0);
      const ca = Number(r.call?.ask || 0);
      const pb = Number(r.put?.bid || 0);
      const pa = Number(r.put?.ask || 0);
      return cb <= 0 || ca <= 0 || pb <= 0 || pa <= 0 || ca < cb || pa < pb;
    }).length;
    const quoteIssuePct = (quoteIssues * 100) / Math.max(1, nearAtm.length);

    const sorted = [...currentData].sort((a, b) => Number(a.strike || 0) - Number(b.strike || 0));
    let badGapCount = 0;
    for (let i = 1; i < sorted.length; i += 1) {
      const gap = Number(sorted[i].strike || 0) - Number(sorted[i - 1].strike || 0);
      if (gap <= 0 || gap > 200) badGapCount += 1;
    }
    const badGapPct = (badGapCount * 100) / Math.max(1, sorted.length - 1);

    let shockPct = 0;
    if (Array.isArray(previousData) && previousData.length > 0) {
      const prevMap = new Map(previousData.map((r) => [Number(r.strike), r]));
      let shockCount = 0;
      let seen = 0;
      currentData.forEach((row) => {
        const prev = prevMap.get(Number(row.strike));
        if (!prev) return;
        seen += 1;
        const callBase = Math.max(1, Number(prev.call?.oi || 0));
        const putBase = Math.max(1, Number(prev.put?.oi || 0));
        const callJump = Math.abs((Number(row.call?.oi || 0) - Number(prev.call?.oi || 0)) / callBase);
        const putJump = Math.abs((Number(row.put?.oi || 0) - Number(prev.put?.oi || 0)) / putBase);
        if (callJump > 1.5 || putJump > 1.5) shockCount += 1;
      });
      shockPct = (shockCount * 100) / Math.max(1, seen);
    }

    const reasons = [];
    if (quoteIssuePct > 35) reasons.push(`Bad bid/ask quality near ATM (${quoteIssuePct.toFixed(0)}%)`);
    if (badGapPct > 15) reasons.push(`Abnormal strike ladder gaps (${badGapPct.toFixed(0)}%)`);
    if (shockPct > 30) reasons.push(`Unusual OI shock vs previous snapshot (${shockPct.toFixed(0)}%)`);

    return {
      blockTrade: reasons.length > 0,
      reasons,
      summary: reasons.length ? `Data quality guard triggered: ${reasons.join(' | ')}` : 'Data quality normal',
      quoteIssuePct: Number(quoteIssuePct.toFixed(2)),
      badGapPct: Number(badGapPct.toFixed(2)),
      shockPct: Number(shockPct.toFixed(2)),
      nearAtmCount: nearAtm.length,
      rowCount: currentData.length,
    };
  };

  const clampScore = (value) => Math.max(0, Math.min(100, Number(value) || 0));
  const toNum = (value, fallback = 0) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  };

  const scoreExpiryCandidate = (key, expiryType, dataNode) => {
    const signal = dataNode?.optionSignal;
    const chain = Array.isArray(dataNode?.enrichedChain) ? dataNode.enrichedChain : [];
    if (!signal || !chain.length) return null;

    const nearAtm = chain.filter((r) => Math.abs(toNum(r.strike) - toNum(spotPrice)) <= 250);
    const sample = nearAtm.length ? nearAtm : chain.slice(0, 20);
    const totalVolume = sample.reduce((sum, r) => sum + toNum(r.call?.volume) + toNum(r.put?.volume), 0);

    let liquidityScore = 15;
    if (totalVolume >= 250000) liquidityScore = 100;
    else if (totalVolume >= 120000) liquidityScore = 86;
    else if (totalVolume >= 50000) liquidityScore = 72;
    else if (totalVolume >= 20000) liquidityScore = 56;
    else if (totalVolume >= 8000) liquidityScore = 34;

    const spreads = [];
    sample.forEach((r) => {
      const sides = [r.call, r.put];
      sides.forEach((side) => {
        const bid = toNum(side?.bid);
        const ask = toNum(side?.ask);
        const mid = (bid + ask) / 2;
        if (bid > 0 && ask > 0 && ask >= bid && mid > 0) {
          spreads.push((ask - bid) / mid);
        }
      });
    });
    const spreadCoverage = spreads.length / Math.max(1, sample.length * 2);
    const avgSpreadPct = spreads.length
      ? spreads.reduce((s, v) => s + v, 0) / spreads.length
      : 1;
    let spreadScore = 0;
    if (spreadCoverage >= 0.2) {
      if (avgSpreadPct <= 0.01) spreadScore = 100;
      else if (avgSpreadPct <= 0.02) spreadScore = 86;
      else if (avgSpreadPct <= 0.04) spreadScore = 68;
      else if (avgSpreadPct <= 0.08) spreadScore = 42;
      else spreadScore = 20;
    }

    const gammaProfile = String(dataNode?.gexData?.gammaProfile || 'NEUTRAL').toUpperCase();
    const gammaBase =
      gammaProfile === 'LONG_GAMMA' ? 84 :
      gammaProfile === 'SHORT_GAMMA' ? 34 :
      62;
    const flipLevel = toNum(dataNode?.dealer?.flipLevel, NaN);
    const flipDistance = Number.isFinite(flipLevel) ? Math.abs(flipLevel - toNum(spotPrice)) : null;
    const gammaStabilityScore = clampScore(
      gammaBase +
      (flipDistance == null ? 0 : flipDistance <= 80 ? 10 : flipDistance <= 180 ? 4 : -4)
    );

    const dte = toNum(signal.daysToExpiry, 0);
    const decayRiskScore = clampScore(
      dte <= 0 ? 0 :
      dte === 1 ? 22 :
      dte === 2 ? 38 :
      dte <= 4 ? 58 :
      dte <= 7 ? 78 :
      dte <= 21 ? 90 : 82
    );

    const ivPct = toNum(signal.ivPercentile, 50);
    const vixValue = toNum(signal.indiaVixUsed, toNum(indiaVix?.VixValue ?? indiaVix?.vixValue, 0));
    const vixRegime =
      vixValue <= 0 ? 'UNKNOWN' :
      vixValue < 12 ? 'LOW' :
      vixValue <= 18 ? 'MID' :
      vixValue <= 25 ? 'HIGH' :
      'EXTREME';
    const ivAlignment = clampScore(100 - Math.min(80, Math.abs(ivPct - 45) * 1.6));
    const vixAdjustment =
      vixValue <= 0 ? 0 :
      vixValue < 11 ? -8 :
      vixValue <= 18 ? 6 :
      vixValue <= 24 ? -8 :
      -18;
    const vixAlignmentScore = clampScore(ivAlignment + vixAdjustment);

    const dq = dataNode?.dataQuality || signal?.dataQuality || {};
    const quoteIssuePct = toNum(dq.quoteIssuePct, dq.blockTrade ? 100 : 0);
    const badGapPct = toNum(dq.badGapPct, 0);
    const shockPct = toNum(dq.shockPct, 0);
    const dataQualityScore = clampScore(
      100 -
      quoteIssuePct * 0.85 -
      badGapPct * 0.9 -
      shockPct * 0.7 -
      (dq.blockTrade ? 18 : 0)
    );

    const hardBlockReasons = [];
    const MIN_VALID_SPREADS = 6;
    if (dte < 0) hardBlockReasons.push(`DTE guard (DTE=${dte})`);
    if (dataQualityScore < 45) hardBlockReasons.push(`Data quality too low (${dataQualityScore.toFixed(1)})`);
    if (dq.blockTrade) hardBlockReasons.push(dq.summary || 'Data quality guard');
    if (spreads.length < MIN_VALID_SPREADS) hardBlockReasons.push('Too few valid bid/ask quotes');
    if (avgSpreadPct > 0.12) hardBlockReasons.push(`Spread too wide (${(avgSpreadPct * 100).toFixed(1)}%)`);
    if (liquidityScore < 25) hardBlockReasons.push(`Liquidity too low (${liquidityScore.toFixed(1)})`);
    if (chain.length < 15) hardBlockReasons.push('Option chain rows too few');

    let vixScore = 0;
    if (vixRegime === 'LOW') vixScore = 60;
    if (vixRegime === 'MID') vixScore = 85;
    if (vixRegime === 'HIGH') vixScore = 70;
    if (vixRegime === 'EXTREME') vixScore = 50;

    const isTradeSignal = signal.signal === 'BUY_CE' || signal.signal === 'BUY_PE';
    const baseComposite =
      dataQualityScore * 0.28 +
      liquidityScore * 0.20 +
      spreadScore * 0.20 +
      gammaStabilityScore * 0.14 +
      decayRiskScore * 0.10 +
      vixAlignmentScore * 0.08;
    const confidenceBonus = Math.min(8, Math.max(0, toNum(signal.confidence, 0) / 14));
    const signalBonus = isTradeSignal ? 10 : -8;
    const triggerBonus = signal.triggerMode === 'FLOW_SHOCK_OVERRIDE' ? 4 : signal.triggerMode === 'CONTINUATION' ? 2 : 0;
    let compositeScore = baseComposite + confidenceBonus + signalBonus + triggerBonus;
    compositeScore += vixScore * 0.08;
    const finalScore = clampScore(compositeScore);

    return {
      key,
      type: expiryType,
      expiryType,
      dataNode,
      signal,
      daysToExpiry: dte,
      dataQualityScore: Number(dataQualityScore.toFixed(2)),
      spreadScore: Number(spreadScore.toFixed(2)),
      vixRegime,
      compositeScore: Number(finalScore.toFixed(2)),
      hardBlocked: hardBlockReasons.length > 0,
      hardBlockReasons,
      scores: {
        finalScore: Number(finalScore.toFixed(2)),
        liquidityScore: Number(liquidityScore.toFixed(2)),
        spreadScore: Number(spreadScore.toFixed(2)),
        gammaStabilityScore: Number(gammaStabilityScore.toFixed(2)),
        decayRiskScore: Number(decayRiskScore.toFixed(2)),
        vixAlignmentScore: Number(vixAlignmentScore.toFixed(2)),
        dataQualityScore: Number(dataQualityScore.toFixed(2)),
      },
      metrics: {
        totalVolume: Math.round(totalVolume),
        spreadCoverage: Number((spreadCoverage * 100).toFixed(1)),
        avgSpreadPct: Number((avgSpreadPct * 100).toFixed(2)),
        daysToExpiry: dte,
        ivPercentile: Number(ivPct.toFixed(1)),
        vixValue: Number(vixValue.toFixed(2)),
      },
    };
  };

  const getRegimeTransitionSignal = (dayRegime) => {
    if (!dayRegime?.regime) return null;
    const sample = Number(dayRegime.samples || 0);
    const ref = regimeTransitionRef.current;
    if (sample <= ref.lastSample && ref.lastRegime === dayRegime.regime) {
      return ref.active ? { active: true, from: ref.from, to: ref.to, cooldownLeft: ref.cooldownLeft } : null;
    }

    if (ref.lastRegime && dayRegime.regime !== ref.lastRegime && sample > ref.lastSample) {
      ref.active = true;
      ref.cooldownLeft = 3;
      ref.from = ref.lastRegime;
      ref.to = dayRegime.regime;
    } else if (ref.active && sample > ref.lastSample) {
      ref.cooldownLeft -= 1;
      if (ref.cooldownLeft <= 0) ref.active = false;
    }

    ref.lastRegime = dayRegime.regime;
    ref.lastSample = sample;
    return ref.active ? { active: true, from: ref.from, to: ref.to, cooldownLeft: ref.cooldownLeft } : null;
  };

  const getSignalAlertPriority = (signal) => {
    if (!signal || (signal.signal !== 'BUY_CE' && signal.signal !== 'BUY_PE')) return 'LOW';
    let score = Number(signal.confidence || 0);
    if (signal.strength === 'STRONG_TREND') score += 8;
    else if (signal.strength === 'MODERATE_TREND') score += 3;
    else if (signal.strength === 'WEAK_TREND') score -= 2;
    if (signal.adaptiveBucket === 'BOOST') score += 4;
    if (signal.adaptiveBucket === 'REDUCE') score -= 6;
    if (signal.regimeTransition?.active) score -= 6;
    if (score >= 80) return 'HIGH';
    if (score >= 62) return 'MEDIUM';
    return 'LOW';
  };

  const extractUnderlyingValue = (payload) => {
    const toNum = (v) => {
      if (v == null) return NaN;
      const s = String(v).replace(/,/g, '').trim();
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    };
    const candidates = [
      payload?.records?.underlyingValue,
      payload?.filtered?.underlyingValue,
      payload?.underlyingValue,
      payload?.records?.index?.last,
    ];
    for (const v of candidates) {
      const n = toNum(v);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return null;
  };

  const extractPreviousClose = (payload) => {
    const toNum = (v) => {
      if (v == null) return NaN;
      const s = String(v).replace(/,/g, '').trim();
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    };
    const candidates = [
      payload?.records?.previousClose,
      payload?.records?.prevClose,
      payload?.records?.close,
      payload?.filtered?.previousClose,
      payload?.filtered?.prevClose,
      payload?.previousClose,
      payload?.prevClose,
      payload?.close,
    ];
    for (const v of candidates) {
      const n = toNum(v);
      if (Number.isFinite(n) && n > 0) return n;
    }
    return null;
  };

  const updateApiDayProfile = (spot, previousClose) => {
    const nSpot = Number(spot);
    if (!Number.isFinite(nSpot) || nSpot <= 0) return;

    const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const dayKey = `${nowIst.getFullYear()}-${String(nowIst.getMonth() + 1).padStart(2, '0')}-${String(nowIst.getDate()).padStart(2, '0')}`;
    const profile = apiDayProfileRef.current;

    if (profile.dayKey !== dayKey) {
      apiDayProfileRef.current = {
        dayKey,
        previousClose:
          Number.isFinite(Number(previousClose)) && Number(previousClose) > 0
            ? Number(previousClose)
            : (Number.isFinite(Number(dbPreviousClose)) && Number(dbPreviousClose) > 0 ? Number(dbPreviousClose) : null),
        openSpot: nSpot,
        highSpot: nSpot,
        lowSpot: nSpot,
        lastSpot: nSpot,
        samples: 1,
      };
      return;
    }

    profile.previousClose =
      profile.previousClose ??
      (Number.isFinite(Number(previousClose)) && Number(previousClose) > 0
        ? Number(previousClose)
        : (Number.isFinite(Number(dbPreviousClose)) && Number(dbPreviousClose) > 0 ? Number(dbPreviousClose) : null));
    profile.openSpot = profile.openSpot ?? nSpot;
    profile.highSpot = profile.highSpot == null ? nSpot : Math.max(profile.highSpot, nSpot);
    profile.lowSpot = profile.lowSpot == null ? nSpot : Math.min(profile.lowSpot, nSpot);
    profile.lastSpot = nSpot;
    profile.samples = (profile.samples || 0) + 1;
  };

  const getRecentWindowRanges = (values = [], windowSize = 5, maxWindows = 8) => {
    const arr = Array.isArray(values) ? values.filter((v) => Number.isFinite(Number(v))) : [];
    if (arr.length < windowSize + 1) return [];
    const ordered = arr.slice().reverse();
    const windows = [];
    for (let i = 0; i <= ordered.length - windowSize && windows.length < maxWindows; i += 1) {
      const window = ordered.slice(i, i + windowSize);
      windows.push(Math.max(...window) - Math.min(...window));
    }
    return windows.filter((v) => Number.isFinite(v) && v > 0);
  };

  const getMomentumConsistency = (values = [], steps = 5) => {
    const arr = Array.isArray(values) ? values.filter((v) => Number.isFinite(Number(v))) : [];
    if (arr.length < steps + 1) return { consistent: false, direction: 0 };
    const latest = arr.slice(0, steps + 1);
    const diffs = [];
    for (let i = 0; i < steps; i += 1) {
      diffs.push(Number(latest[i]) - Number(latest[i + 1]));
    }
    const nonZero = diffs.filter((d) => Math.abs(d) > 0.01);
    if (nonZero.length < steps) return { consistent: false, direction: 0 };
    const positive = nonZero.every((d) => d > 0);
    const negative = nonZero.every((d) => d < 0);
    return {
      consistent: positive || negative,
      direction: positive ? 1 : negative ? -1 : 0,
    };
  };

  const getDayRegime = () => {
    const p = apiDayProfileRef.current;
    if (!p || !Number.isFinite(p.openSpot) || !Number.isFinite(p.lastSpot) || !Number.isFinite(p.highSpot) || !Number.isFinite(p.lowSpot)) {
      return null;
    }

    const open = Number(p.openSpot);
    const last = Number(p.lastSpot);
    const high = Number(p.highSpot);
    const low = Number(p.lowSpot);
    const prevClose = Number.isFinite(Number(p.previousClose))
      ? Number(p.previousClose)
      : (Number.isFinite(Number(dbPreviousClose)) ? Number(dbPreviousClose) : null);
    const gapPct = prevClose ? ((open - prevClose) / prevClose) * 100 : null;
    const moveFromOpenPct = ((last - open) / open) * 100;
    const rangePct = ((high - low) / open) * 100;
    const sessionRangePoints = high - low;
    const mid = (high + low) / 2;
    const distanceFromMidPct = Math.abs(last - mid) / open * 100;
    const recentWindowRanges = getRecentWindowRanges(spotHistoryRef.current, 5, 8);
    const avgRecentRangePoints = recentWindowRanges.length
      ? recentWindowRanges.reduce((sum, value) => sum + value, 0) / recentWindowRanges.length
      : null;
    const rangeExpansionRatio = avgRecentRangePoints && avgRecentRangePoints > 0
      ? sessionRangePoints / avgRecentRangePoints
      : null;
    const momentumCheck = getMomentumConsistency(spotHistoryRef.current, 5);
    const avgRange10d = Number(recentMarketStats?.avgRange10d);
    const avgMove10d = Number(recentMarketStats?.avgMove10d);
    const lowMomentumThreshold = Number.isFinite(avgRange10d) && avgRange10d > 0 ? avgRange10d * 0.35 : 0.35;
    const grindTrendThreshold = Number.isFinite(avgRange10d) && avgRange10d > 0 ? avgRange10d * 0.55 : 0.55;
    const trendDayThreshold = Number.isFinite(avgRange10d) && avgRange10d > 0 ? avgRange10d * 0.85 : 0.85;

    const gapPresent = gapPct !== null && Math.abs(gapPct) >= 0.6;
    const compressedRange = rangePct < lowMomentumThreshold;
    const failedFollowThrough = Math.abs(moveFromOpenPct) <= 0.35;
    const meanReverting = distanceFromMidPct <= 0.25;
    const enoughSamples = Number(p.samples || 0) >= 6;
    const grindMovePoints = Math.abs(last - open);
    const grindDirection = moveFromOpenPct > 0 ? 1 : moveFromOpenPct < 0 ? -1 : 0;
    const grindTrend =
      enoughSamples &&
      Math.abs(moveFromOpenPct) > grindTrendThreshold &&
      momentumCheck.consistent &&
      momentumCheck.direction !== 0 &&
      momentumCheck.direction === grindDirection;

    const rangeboundAfterGap = gapPresent && compressedRange && failedFollowThrough && meanReverting && enoughSamples;
    const trendUp = moveFromOpenPct >= trendDayThreshold;
    const trendDown = moveFromOpenPct <= -trendDayThreshold;

    let regime = 'BALANCED';
    let blockOptionBuying = false;
    let reason = '';
    let confidenceMultiplier = 1;
    let maxRiskPercent = 3;
    let regimeThresholdUsed = `low<${lowMomentumThreshold.toFixed(2)} | grind>${grindTrendThreshold.toFixed(2)} | trend>${trendDayThreshold.toFixed(2)}`;
    if (rangeboundAfterGap) {
      regime = 'RANGEBOUND_AFTER_GAP';
      blockOptionBuying = true;
      reason = `Gap ${gapPct.toFixed(2)}% but price stayed range-bound (${rangePct.toFixed(2)}% range) with weak follow-through`;
    } else if (grindTrend) {
      regime = 'GRIND_TREND';
      confidenceMultiplier = 0.85;
      maxRiskPercent = 1.5;
      reason = `Grind trend detected: move ${Math.abs(moveFromOpenPct).toFixed(2)}% from open, avgRange10d ${avgRange10d?.toFixed ? avgRange10d.toFixed(2) : 'N/A'}%, 5-update directional momentum persistent`;
    } else if (trendUp) {
      regime = 'TREND_DAY_UP';
      reason = `Trend-up day: open-to-now +${moveFromOpenPct.toFixed(2)}% vs adaptive threshold ${trendDayThreshold.toFixed(2)}%`;
    } else if (trendDown) {
      regime = 'TREND_DAY_DOWN';
      reason = `Trend-down day: open-to-now ${moveFromOpenPct.toFixed(2)}% vs adaptive threshold ${trendDayThreshold.toFixed(2)}%`;
    } else if (compressedRange && enoughSamples) {
      regime = 'LOW_MOMENTUM_RANGE';
      reason = `Low-momentum range day (${rangePct.toFixed(2)}% range < ${lowMomentumThreshold.toFixed(2)}% adaptive threshold)`;
    } else {
      reason = `Balanced intraday regime (open-to-now ${moveFromOpenPct.toFixed(2)}%, range ${rangePct.toFixed(2)}%, adaptive thresholds ${regimeThresholdUsed})`;
    }

    const description = `Regime: ${regime}. Open ${open.toFixed(1)}, current ${last.toFixed(1)}, high ${high.toFixed(1)}, low ${low.toFixed(1)}${prevClose ? `, prev close ${prevClose.toFixed(1)}, gap ${gapPct.toFixed(2)}%` : ''}.`;
    return {
      regime,
      blockOptionBuying,
      reason,
      description,
      openSpot: open,
      currentSpot: last,
      highSpot: high,
      lowSpot: low,
      previousClose: prevClose,
      gapPct: gapPct == null ? null : Number(gapPct.toFixed(2)),
      moveFromOpenPct: Number(moveFromOpenPct.toFixed(2)),
      rangePct: Number(rangePct.toFixed(2)),
      confidenceMultiplier,
      maxRiskPercent,
      avgRange10d: Number.isFinite(avgRange10d) ? Number(avgRange10d.toFixed(2)) : null,
      avgMove10d: Number.isFinite(avgMove10d) ? Number(avgMove10d.toFixed(2)) : null,
      regimeThresholdUsed,
      rangeExpansionRatio: rangeExpansionRatio == null ? null : Number(rangeExpansionRatio.toFixed(2)),
      samples: Number(p.samples || 0),
    };
  };

  const loadPreviousTradingClose = async () => {
    try {
      const response = await getSpotSeries('WEEKLY', 1, 4000);
      const rows = Array.isArray(response?.rows) ? response.rows : [];
      if (!rows.length) return null;

      const todayKey = getIstDayKeyFromDate(new Date());
      const previousDayRows = rows.filter((row) => {
        const dayKey = getIstDayKeyFromDate(row?.bucketStart);
        return dayKey && todayKey && dayKey < todayKey && Number.isFinite(Number(row?.close));
      });

      if (!previousDayRows.length) return null;

      previousDayRows.sort((a, b) => new Date(a.bucketStart).getTime() - new Date(b.bucketStart).getTime());
      const previousClose = Number(previousDayRows[previousDayRows.length - 1]?.close);
      return Number.isFinite(previousClose) && previousClose > 0 ? previousClose : null;
    } catch (error) {
      console.error('Previous trading close fetch failed:', error);
      return null;
    }
  };

  const loadAdaptiveRegimeStats = async ({ force = false } = {}) => {
    const now = Date.now();
    const cached = regimeStatsCacheRef.current;
    if (!force && cached.loadedAt && now - cached.loadedAt < REGIME_STATS_CACHE_MS && cached.stats) {
      return cached.stats;
    }

    try {
      const response = await getSpotSeries('WEEKLY', 5, 10000);
      const rows = Array.isArray(response?.rows) ? response.rows : [];
      const stats = calculateRecentMarketStats(rows, { excludeCurrentDay: true });
      regimeStatsCacheRef.current = {
        loadedAt: now,
        stats,
      };
      setRecentMarketStats(stats);
      console.log('Adaptive regime thresholds:', stats);
      return stats;
    } catch (error) {
      console.error('Adaptive regime stats fetch failed:', error);
      return cached.stats || null;
    }
  };

  const getIstNow = () => new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));

  const isTuesdayIst = () => getIstNow().getDay() === 2;

  const isLastTuesdayIst = () => {
    const now = getIstNow();
    if (now.getDay() !== 2) return false;
    const nextTuesday = new Date(now);
    nextTuesday.setDate(now.getDate() + 7);
    return nextTuesday.getMonth() !== now.getMonth();
  };

  const isDegradedForExpiryDay = (data, spot) => {
    if (!Array.isArray(data) || data.length < 10) return true;
    const s = Number(spot);
    const near = Number.isFinite(s) && s > 0
      ? data.filter((r) => Math.abs(Number(r.strike || 0) - s) <= 250)
      : data.slice(0, 15);
    if (!near.length) return true;
    let zeroSides = 0;
    let totalSides = 0;
    near.forEach((r) => {
      const cltp = Number(r.call?.ltp || 0);
      const pltp = Number(r.put?.ltp || 0);
      totalSides += 2;
      if (cltp <= 0) zeroSides += 1;
      if (pltp <= 0) zeroSides += 1;
    });
    const zeroPct = (zeroSides * 100) / Math.max(1, totalSides);
    return zeroPct >= 45;
  };

  useEffect(() => {
    apiUrlsRef.current = apiUrls;
  }, [apiUrls]);

  useEffect(() => {
    try {
      localStorage.setItem(API_URLS_STORAGE_KEY, JSON.stringify({
        weekly: String(apiUrls.weekly || '').trim(),
        monthly: String(apiUrls.monthly || '').trim(),
        nextMonth: String(apiUrls.nextMonth || '').trim(),
      }));
    } catch (error) {
      console.error('Failed to persist API URLs:', error);
    }
  }, [apiUrls]);

  useEffect(() => {
    try {
      localStorage.setItem(API_POLL_MIN_STORAGE_KEY, String(apiPollIntervalMin));
    } catch (error) {
      console.error('Failed to persist API polling interval:', error);
    }
  }, [apiPollIntervalMin]);

  useEffect(() => {
    try {
      localStorage.setItem(API_AUTO_AFTER_330_STORAGE_KEY, allowAutoApiAfter330 ? '1' : '0');
    } catch (error) {
      console.error('Failed to persist API 3:30 PM auto setting:', error);
    }
  }, [allowAutoApiAfter330]);

  const hasAllApiUrls = Boolean(
    String(apiUrls.weekly || '').trim() &&
    String(apiUrls.monthly || '').trim() &&
    String(apiUrls.nextMonth || '').trim()
  );
  const apiPollIntervalMs = Math.max(1, Number(apiPollIntervalMin) || 1) * 60 * 1000;
  const formatApiCountdown = (seconds) => {
    if (seconds == null) return '--:--';
    const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
    const ss = String(seconds % 60).padStart(2, '0');
    return `${mm}:${ss}`;
  };

  const isAfterMarketCutoffIst = () => {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const hh = now.getHours();
    const mm = now.getMinutes();
    return hh > 15 || (hh === 15 && mm >= 30);
  };

  const isBeforeMarketOpenIst = () => {
    const now = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
    const hh = now.getHours();
    const mm = now.getMinutes();
    return hh < 9 || (hh === 9 && mm < 17);
  };

  const isAutoApiBlockedNow = () => {
    if (isBeforeMarketOpenIst()) return true;
    if (isAfterMarketCutoffIst() && !allowAutoApiAfter330) return true;
    return false;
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
      setRefreshStatus(`OK: Refreshed at ${time}`);
      setTimeout(() => setRefreshStatus(''), 4000);
    } catch (error) {
      console.error('Refresh error:', error);
      setRefreshStatus('ERROR: Refresh failed: ' + error.message);
    } finally {
      setLoading(false);
    }
  };

    const loadFromApiUrls = async ({ silent = false, isAuto = false } = {}) => {
    const urls = {
      weekly: String(apiUrlsRef.current.weekly || '').trim(),
      monthly: String(apiUrlsRef.current.monthly || '').trim(),
      nextMonth: String(apiUrlsRef.current.nextMonth || '').trim(),
    };
    const hasAny = urls.weekly || urls.monthly || urls.nextMonth;
    if (!hasAny) {
      if (!silent) alert('Please enter at least one API URL');
      return false;
    }
    if (isAuto && isAutoApiBlockedNow()) {
      nextApiPollAtRef.current = null;
      setNextApiRefreshInSec(null);
      if (!autoCutoffNoticeShownRef.current) {
        setRefreshStatus('INFO: Auto API polling paused outside market window (9:15 AM to 3:30 PM IST). Manual load is always available.');
        autoCutoffNoticeShownRef.current = true;
      }
      return false;
    }
    autoCutoffNoticeShownRef.current = false;
    if (apiLoadingRef.current) return false;

    const persistAndReadFromDb = async ({ expiryType, fileName, parsedRows, underlyingValue = null, previousClose = null }) => {
      try {
        const imported = await importOptionChainSnapshot({
          expiryType,
          fileName,
          fileLastModified: new Date().toISOString(),
          sourceFolder: 'API_URL',
          underlyingValue,
          previousClose,
          rows: parsedRows,
        });
        const latest = await getLatestOptionChainSnapshot(expiryType);
        if (latest?.snapshot) {
          setDbSaveStatus((prev) => ({
            ...prev,
            [expiryType]: {
              snapshotId: Number(latest.snapshot.SnapshotId || latest.snapshot.snapshotId || imported?.snapshotId || 0),
              importedAt: latest.snapshot.ImportedAt || latest.snapshot.importedAt || null,
              rowCount: Array.isArray(latest?.rows) ? latest.rows.length : parsedRows.length,
              source: 'API_URL',
            },
          }));
        }
        if (latest?.rows?.length) return latest.rows;
      } catch (dbError) {
        console.error(`DB persistence failed for ${expiryType}:`, dbError);
      }
      return parsedRows;
    };

    apiLoadingRef.current = true;
    setApiLoading(true);
    setLoading(true);
    try {
      let hasNewData = false;
      const now = Date.now();
      const errors = [];
      let apiSpotValue = null;
      let apiPreviousClose = null;

      if (urls.weekly) {
        try {
          const response = await fetchOptionChainFromUrl(urls.weekly);
          const weeklySpot = extractUnderlyingValue(response?.data);
          const weeklyPrevClose = extractPreviousClose(response?.data);
          if (apiSpotValue === null && Number.isFinite(weeklySpot)) apiSpotValue = weeklySpot;
          if (apiPreviousClose === null && Number.isFinite(weeklyPrevClose)) apiPreviousClose = weeklyPrevClose;
          const parsed = parseNseOptionChainJson(
            response?.data,
            'WEEKLY',
            extractExpiryIsoFromApiUrl(urls.weekly)
          );
          if (!parsed.expiryDate || parsed.matchedRows <= 0) {
            errors.push(`Weekly: payload does not contain rows for resolved weekly expiry (${parsed.expiryDate || 'UNKNOWN'})`);
            throw new Error(`No weekly rows after strict expiry filter (${parsed.expiryDate || 'UNKNOWN'})`);
          }
          if (parsed.rows.length > 0) {
            const expiryLabel = formatIsoToDdMonYyyy(parsed.expiryDate) || 'UNKNOWN';
            const weeklyCycleChanged =
              !!expiryCycleRef.current.weekly &&
              !!parsed.expiryDate &&
              expiryCycleRef.current.weekly !== parsed.expiryDate;
            if (weeklyCycleChanged) resetExpiryBucketState('weekly');
            expiryCycleRef.current.weekly = parsed.expiryDate || expiryCycleRef.current.weekly;
            const rowsFromDb = await persistAndReadFromDb({
              expiryType: 'WEEKLY',
              fileName: `WEEKLY_API_${expiryLabel}_${now}.json`,
              underlyingValue: Number.isFinite(weeklySpot) ? weeklySpot : null,
              previousClose: Number.isFinite(weeklyPrevClose) ? weeklyPrevClose : null,
              parsedRows: parsed.rows,
            });
            if (!dailyBaselineWeekly.current) dailyBaselineWeekly.current = rowsFromDb;
            setWeeklyData((current) => {
              setPrevWeeklyData(weeklyCycleChanged ? null : current);
              return rowsFromDb;
            });
            setFileMetadata((prev) => ({
              ...prev,
              weekly: { name: `WEEKLY_API_${expiryLabel}`, lastModified: now },
            }));
            hasNewData = true;
          }
        } catch (error) {
          errors.push(`Weekly: ${error.message}`);
        }
      }

      if (urls.monthly) {
        try {
          const response = await fetchOptionChainFromUrl(urls.monthly);
          const monthlySpot = extractUnderlyingValue(response?.data);
          const monthlyPrevClose = extractPreviousClose(response?.data);
          if (apiSpotValue === null && Number.isFinite(monthlySpot)) apiSpotValue = monthlySpot;
          if (apiPreviousClose === null && Number.isFinite(monthlyPrevClose)) apiPreviousClose = monthlyPrevClose;
          const parsed = parseNseOptionChainJson(
            response?.data,
            'MONTHLY',
            extractExpiryIsoFromApiUrl(urls.monthly)
          );
          if (!parsed.expiryDate || parsed.matchedRows <= 0) {
            errors.push(`Monthly: payload does not contain rows for resolved monthly expiry (${parsed.expiryDate || 'UNKNOWN'})`);
            throw new Error(`No monthly rows after strict expiry filter (${parsed.expiryDate || 'UNKNOWN'})`);
          }
          if (parsed.rows.length > 0) {
            const expiryLabel = formatIsoToDdMonYyyy(parsed.expiryDate) || 'UNKNOWN';
            const monthlyCycleChanged =
              !!expiryCycleRef.current.monthly &&
              !!parsed.expiryDate &&
              expiryCycleRef.current.monthly !== parsed.expiryDate;
            if (monthlyCycleChanged) resetExpiryBucketState('monthly');
            expiryCycleRef.current.monthly = parsed.expiryDate || expiryCycleRef.current.monthly;
            const rowsFromDb = await persistAndReadFromDb({
              expiryType: 'MONTHLY',
              fileName: `MONTHLY_API_${expiryLabel}_${now}.json`,
              underlyingValue: Number.isFinite(monthlySpot) ? monthlySpot : null,
              previousClose: Number.isFinite(monthlyPrevClose) ? monthlyPrevClose : null,
              parsedRows: parsed.rows,
            });
            if (!dailyBaselineMonthly.current) dailyBaselineMonthly.current = rowsFromDb;
            setMonthlyData((current) => {
              setPrevMonthlyData(monthlyCycleChanged ? null : current);
              return rowsFromDb;
            });
            setFileMetadata((prev) => ({
              ...prev,
              monthly: { name: `MONTHLY_API_${expiryLabel}`, lastModified: now },
            }));
            hasNewData = true;
          }
        } catch (error) {
          errors.push(`Monthly: ${error.message}`);
        }
      }

      if (urls.nextMonth) {
        try {
          const response = await fetchOptionChainFromUrl(urls.nextMonth);
          const nextMonthSpot = extractUnderlyingValue(response?.data);
          const nextMonthPrevClose = extractPreviousClose(response?.data);
          if (apiSpotValue === null && Number.isFinite(nextMonthSpot)) apiSpotValue = nextMonthSpot;
          if (apiPreviousClose === null && Number.isFinite(nextMonthPrevClose)) apiPreviousClose = nextMonthPrevClose;
          const parsed = parseNseOptionChainJson(
            response?.data,
            'NEXT_MONTH',
            extractExpiryIsoFromApiUrl(urls.nextMonth)
          );
          if (!parsed.expiryDate || parsed.matchedRows <= 0) {
            errors.push(`Next month: payload does not contain rows for resolved next month expiry (${parsed.expiryDate || 'UNKNOWN'})`);
            throw new Error(`No next month rows after strict expiry filter (${parsed.expiryDate || 'UNKNOWN'})`);
          }
          if (parsed.rows.length > 0) {
            const expiryLabel = formatIsoToDdMonYyyy(parsed.expiryDate) || 'UNKNOWN';
            const nextMonthCycleChanged =
              !!expiryCycleRef.current.nextMonth &&
              !!parsed.expiryDate &&
              expiryCycleRef.current.nextMonth !== parsed.expiryDate;
            if (nextMonthCycleChanged) resetExpiryBucketState('nextMonth');
            expiryCycleRef.current.nextMonth = parsed.expiryDate || expiryCycleRef.current.nextMonth;
            const rowsFromDb = await persistAndReadFromDb({
              expiryType: 'NEXT_MONTH',
              fileName: `NEXT_MONTH_API_${expiryLabel}_${now}.json`,
              underlyingValue: Number.isFinite(nextMonthSpot) ? nextMonthSpot : null,
              previousClose: Number.isFinite(nextMonthPrevClose) ? nextMonthPrevClose : null,
              parsedRows: parsed.rows,
            });
            if (!dailyBaselineNextMonth.current) dailyBaselineNextMonth.current = rowsFromDb;
            setNextMonthData((current) => {
              setPrevNextMonthData(nextMonthCycleChanged ? null : current);
              return rowsFromDb;
            });
            setFileMetadata((prev) => ({
              ...prev,
              nextMonth: { name: `NEXT_MONTH_API_${expiryLabel}`, lastModified: now },
            }));
            hasNewData = true;
          }
        } catch (error) {
          errors.push(`Next month: ${error.message}`);
        }
      }

      if (hasNewData) {
        if (Number.isFinite(apiSpotValue) && apiSpotValue > 0) {
          setSpotPrice(apiSpotValue);
          updateApiDayProfile(apiSpotValue, apiPreviousClose);
        }
        snapshotCount.current += 1;
        setDataFolder('API_URL');
        setLastUpdated(new Date());
        setRefreshStatus(
          errors.length
            ? `WARN: API sync partial at ${new Date().toLocaleTimeString()} | ${errors.slice(0, 2).join(' | ')}`
            : `OK: API data loaded at ${new Date().toLocaleTimeString()}`
        );
      } else if (!silent) {
        setRefreshStatus(`WARN: No valid rows returned from API${errors.length ? ` | ${errors.slice(0, 2).join(' | ')}` : ''}`);
      }

      return hasNewData;
    } catch (error) {
      console.error('API load failed:', error);
      if (!silent) setRefreshStatus(`ERROR: API load failed: ${error.message}`);
      return false;
    } finally {
      apiLoadingRef.current = false;
      setApiLoading(false);
      setLoading(false);
      if (
        apiUrlsRef.current.weekly &&
        apiUrlsRef.current.monthly &&
        apiUrlsRef.current.nextMonth &&
        !isAutoApiBlockedNow()
      ) {
        const nextAt = Date.now() + apiPollIntervalMs;
        nextApiPollAtRef.current = nextAt;
        setNextApiRefreshInSec(Math.ceil(apiPollIntervalMs / 1000));
      } else {
        nextApiPollAtRef.current = null;
        setNextApiRefreshInSec(null);
      }
      if (!silent) setTimeout(() => setRefreshStatus(''), 5000);
    }
  };

  useEffect(() => {
    if (!hasAllApiUrls) return undefined;

    if (isAutoApiBlockedNow()) {
      nextApiPollAtRef.current = null;
      setNextApiRefreshInSec(null);
    } else {
      loadFromApiUrls({ silent: true, isAuto: true });
      nextApiPollAtRef.current = Date.now() + apiPollIntervalMs;
      setNextApiRefreshInSec(Math.ceil(apiPollIntervalMs / 1000));
    }
    const intervalId = setInterval(() => {
      if (isAutoApiBlockedNow()) {
        nextApiPollAtRef.current = null;
        setNextApiRefreshInSec(null);
        return;
      }
      loadFromApiUrls({ silent: true, isAuto: true });
      nextApiPollAtRef.current = Date.now() + apiPollIntervalMs;
      setNextApiRefreshInSec(Math.ceil(apiPollIntervalMs / 1000));
    }, apiPollIntervalMs);

    return () => clearInterval(intervalId);
  }, [hasAllApiUrls, apiPollIntervalMs, allowAutoApiAfter330]);

  useEffect(() => {
    if (!hasAllApiUrls || isAutoApiBlockedNow()) {
      nextApiPollAtRef.current = null;
      setNextApiRefreshInSec(null);
      return undefined;
    }

    const tick = () => {
      if (!nextApiPollAtRef.current) return;
      const seconds = Math.max(
        0,
        Math.ceil((nextApiPollAtRef.current - Date.now()) / 1000)
      );
      setNextApiRefreshInSec(seconds);
    };

    tick();
    const timerId = setInterval(tick, 1000);
    return () => clearInterval(timerId);
  }, [hasAllApiUrls, allowAutoApiAfter330]);

  // ─────────────────────────────────────────────────────────
  // Load latest CSV from each folder (unchanged)
  // ─────────────────────────────────────────────────────────
  const loadLatestFiles = async (weeklyFiles, monthlyFiles, nextMonthFiles) => {
    try {
      const persistAndReadFromDb = async ({ expiryType, file, parsedRows }) => {
        try {
          const imported = await importOptionChainSnapshot({
            expiryType,
            fileName: file.name,
            fileLastModified: new Date(file.lastModified).toISOString(),
            sourceFolder: dataFolder || null,
            rows: parsedRows,
          });
          const latest = await getLatestOptionChainSnapshot(expiryType);
          if (latest?.snapshot) {
            setDbSaveStatus((prev) => ({
              ...prev,
              [expiryType]: {
                snapshotId: Number(latest.snapshot.SnapshotId || latest.snapshot.snapshotId || imported?.snapshotId || 0),
                importedAt: latest.snapshot.ImportedAt || latest.snapshot.importedAt || null,
                rowCount: Array.isArray(latest?.rows) ? latest.rows.length : parsedRows.length,
                source: dataFolder || 'CSV',
              },
            }));
          }
          if (latest?.rows?.length) return latest.rows;
        } catch (dbError) {
          console.error(`DB persistence failed for ${expiryType}:`, dbError);
        }
        return parsedRows;
      };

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
        const weeklyExpiryFromFile = toIsoDate(extractExpiryDateFromFileName(latestWeekly.name));
        const weeklyCycleChanged =
          !!expiryCycleRef.current.weekly &&
          !!weeklyExpiryFromFile &&
          expiryCycleRef.current.weekly !== weeklyExpiryFromFile;
        if (weeklyCycleChanged) resetExpiryBucketState('weekly');
        expiryCycleRef.current.weekly = weeklyExpiryFromFile || expiryCycleRef.current.weekly;
        const rowsFromDb = await persistAndReadFromDb({
          expiryType: 'WEEKLY',
          file: latestWeekly,
          parsedRows: parsed,
        });
        // ── INTRADAY: store baseline on first load, prev on subsequent ──
        if (!dailyBaselineWeekly.current) {
          dailyBaselineWeekly.current = rowsFromDb; // first load = 9:15 AM baseline
        }
        setPrevWeeklyData(weeklyCycleChanged ? null : weeklyData);
        setWeeklyData(rowsFromDb);
        lastFileTimestamps.current.weekly = latestWeekly.lastModified;
        setFileMetadata(prev => ({ ...prev, weekly: { name: latestWeekly.name, lastModified: latestWeekly.lastModified } }));
        hasNewData = true;
        console.log('✅ Weekly loaded:', latestWeekly.name);
      }

      if (latestMonthly && latestMonthly.lastModified > lastFileTimestamps.current.monthly) {
        const parsed = parseOptionChainCSV(await latestMonthly.text());
        const monthlyExpiryFromFile = toIsoDate(extractExpiryDateFromFileName(latestMonthly.name));
        const monthlyCycleChanged =
          !!expiryCycleRef.current.monthly &&
          !!monthlyExpiryFromFile &&
          expiryCycleRef.current.monthly !== monthlyExpiryFromFile;
        if (monthlyCycleChanged) resetExpiryBucketState('monthly');
        expiryCycleRef.current.monthly = monthlyExpiryFromFile || expiryCycleRef.current.monthly;
        const rowsFromDb = await persistAndReadFromDb({
          expiryType: 'MONTHLY',
          file: latestMonthly,
          parsedRows: parsed,
        });
        if (!dailyBaselineMonthly.current) dailyBaselineMonthly.current = rowsFromDb;
        setPrevMonthlyData(monthlyCycleChanged ? null : monthlyData);
        setMonthlyData(rowsFromDb);
        lastFileTimestamps.current.monthly = latestMonthly.lastModified;
        setFileMetadata(prev => ({ ...prev, monthly: { name: latestMonthly.name, lastModified: latestMonthly.lastModified } }));
        hasNewData = true;
        console.log('✅ Monthly loaded:', latestMonthly.name);
      }

      if (latestNextMonth && latestNextMonth.lastModified > lastFileTimestamps.current.nextMonth) {
        const parsed = parseOptionChainCSV(await latestNextMonth.text());
        const nextMonthExpiryFromFile = toIsoDate(extractExpiryDateFromFileName(latestNextMonth.name));
        const nextMonthCycleChanged =
          !!expiryCycleRef.current.nextMonth &&
          !!nextMonthExpiryFromFile &&
          expiryCycleRef.current.nextMonth !== nextMonthExpiryFromFile;
        if (nextMonthCycleChanged) resetExpiryBucketState('nextMonth');
        expiryCycleRef.current.nextMonth = nextMonthExpiryFromFile || expiryCycleRef.current.nextMonth;
        const rowsFromDb = await persistAndReadFromDb({
          expiryType: 'NEXT_MONTH',
          file: latestNextMonth,
          parsedRows: parsed,
        });
        if (!dailyBaselineNextMonth.current) dailyBaselineNextMonth.current = rowsFromDb;
        setPrevNextMonthData(nextMonthCycleChanged ? null : nextMonthData);
        setNextMonthData(rowsFromDb);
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
  const extractExpiryDateFromFileName = (fileName) => {
    if (!fileName) return null;
    const monthMap = {
      Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5,
      Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11,
    };
    const ddMonYyyy = fileName.match(/(\d{2})-([A-Za-z]{3})-(\d{4})/);
    if (ddMonYyyy) {
      const day = parseInt(ddMonYyyy[1], 10);
      const month = monthMap[ddMonYyyy[2]];
      const year = parseInt(ddMonYyyy[3], 10);
      if (month !== undefined) return new Date(year, month, day, 15, 30, 0);
    }
    const iso = fileName.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (iso) {
      const year = parseInt(iso[1], 10);
      const month = parseInt(iso[2], 10) - 1;
      const day = parseInt(iso[3], 10);
      return new Date(year, month, day, 15, 30, 0);
    }
    return null;
  };

  const getDaysToExpiryFromFileName = (fileName) => {
    const expiryDate = extractExpiryDateFromFileName(fileName);
    if (!expiryDate || Number.isNaN(expiryDate.getTime())) return 7;
    const today      = new Date();
    today.setHours(0, 0, 0, 0);

    const diffDays = Math.ceil((expiryDate - today) / (1000 * 60 * 60 * 24));
    console.log(`📅 Expiry from file "${fileName}" → ${diffDays} days remaining`);
    return diffDays > 0 ? diffDays : 0;
  };

  // ─────────────────────────────────────────────────────────
  // Update OI History for Strike Tracker
  // ─────────────────────────────────────────────────────────
  const updateOIHistory = (data, expiryType) => {
    if (!data || data.length === 0) return;

    const timestamp = new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
    //const expiryKey = expiryType.toLowerCase(); // 'weekly', 'monthly', 'nextMonth'
	const expiryKey =
	  expiryType === 'WEEKLY'     ? 'weekly' :
	  expiryType === 'MONTHLY'    ? 'monthly' :
	  expiryType === 'NEXT_MONTH' ? 'nextMonth' :
	  'weekly';

    const firstStrike = data[0]?.strike ?? 0;
    const lastStrike = data[data.length - 1]?.strike ?? 0;
    const fingerprint = `${snapshotCount.current}|${data.length}|${firstStrike}|${lastStrike}`;
    if (oiHistoryFingerprint.current[expiryKey] === fingerprint) return;
    oiHistoryFingerprint.current[expiryKey] = fingerprint;

    setOIHistory(prev => {
      const expiryHistory = { ...prev[expiryKey] };
      
      // Add timestamp
      expiryHistory.timestamps = [...expiryHistory.timestamps, timestamp];

      // Update each strike's OI and IV
      data.forEach(row => {
        const strikeKey = row.strike.toString();
        if (!expiryHistory.strikes[strikeKey]) {
          expiryHistory.strikes[strikeKey] = {
            callOI: [],
            putOI: [],
            callIV: [],
            putIV: [],
          };
        }

        expiryHistory.strikes[strikeKey].callOI.push(row.call.oi);
        expiryHistory.strikes[strikeKey].putOI.push(row.put.oi);
        expiryHistory.strikes[strikeKey].callIV.push(row.call.iv || 0);
        expiryHistory.strikes[strikeKey].putIV.push(row.put.iv || 0);
      });

      return {
        ...prev,
        [expiryKey]: expiryHistory,
      };
    });

    console.log(`📊 OI History updated for ${expiryType} — ${timestamp}`);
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

    const dayRegime = dataFolder === 'API_URL' ? getDayRegime() : null;
    const regimeTransition = dayRegime ? getRegimeTransitionSignal(dayRegime) : null;
    const expiryDateIso = toIsoDate(extractExpiryDateFromFileName(fileName));
    const daysToExpiry = getDaysToExpiryFromFileName(fileName);
    const calendarMatch = (expiryCalendar || []).find(
      (r) => String(r.ExpiryDate || r.expiryDate || '') === String(expiryDateIso || '')
    );
    const isMonthly = calendarMatch
      ? Number(calendarMatch.IsMonthly ?? calendarMatch.isMonthly ?? 0)
      : (expiryType === 'MONTHLY' ? 1 : 0);
    if (!Number.isFinite(daysToExpiry) || daysToExpiry < 0) {
      const dteReason = `Expired/mismatched expiry data for ${expiryType} (DTE=${daysToExpiry})`;
      return {
        maxPain,
        pcr,
        sentiment,
        supportResistance,
        smartMoney,
        oiConcentration,
        topOIChanges,
        focusedStrikes,
        changes,
        majorEvents,
        optionSignal: {
          signal: 'NO_TRADE',
          confidence: 0,
          reason: dteReason,
          suggestion: 'Check API URL mapping and expiry bucket selection',
          daysToExpiry,
          expiryDate: expiryDateIso || null,
          isMonthly,
          flowBias: 'UNKNOWN',
          ivBucket: 'UNKNOWN',
          marketRegime: dayRegime?.regime || 'UNKNOWN',
          structuralBias: 'UNKNOWN',
          institutionalBias: 'UNKNOWN',
          triggerMode: 'DTE_GUARD',
          netFlow: 0,
          dayRegime,
          regimeTransition,
        },
        enrichedChain: withBaseline,
        gexData: { strikes: [], totalCallGamma: 0, totalPutGamma: 0, netGamma: 0, maxGammaStrike: null, gammaProfile: 'NEUTRAL' },
        dealer: { regime: 'NEUTRAL', flipLevel: null, description: dteReason },
        dayRegime,
        regimeTransition,
        dataQuality: null,
        squeeze: { risk: 'LOW', reason: dteReason, direction: null },
      };
    }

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
    const anomaly = detectDataAnomalies(withBaseline, previousData, spotPrice);
const gexData = calculateGammaExposure(
  data,
  spotPrice,
  daysToExpiry,
  65
);

const dealer = calculateDealerPositioning(gexData);
 

 
    const inferredNetFlow = withBaseline.reduce((sum, row) => {
      const callFlow = row.call.oiChange > 0 && row.call.change > 0 ? row.call.oiChange * row.call.ltp * 65 : 0;
      const putFlow = row.put.oiChange > 0 && row.put.change > 0 ? row.put.oiChange * row.put.ltp * 65 : 0;
      return sum + callFlow - putFlow;
    }, 0);

    const optionSignal = anomaly.blockTrade
      ? {
          signal: 'NO_TRADE',
          confidence: 0,
          reason: 'Data quality guard triggered',
          suggestion: anomaly.summary,
          explanations: (anomaly.reasons || []).slice(0, 3),
          netFlow: inferredNetFlow,
          expiryDate: expiryDateIso || null,
          isMonthly,
          daysToExpiry,
          dayRegime,
          regimeTransition,
          dataQuality: anomaly,
        }
      : generateNiftyOptionSignal({
          optionChain:  withBaseline,
          previousData: previousData,
          spotPrice:    spotPrice,
          pcr,
          walls:        supportResistance,
          ivPercentile,
          daysToExpiry,
          capital:      capital,
          riskPercent:  riskPercent,
          snapshotCount: snapshotCount.current,
          dataAgeMinutes: lastUpdated ? (Date.now() - lastUpdated.getTime()) / 60000 : null,
          dayRegime,
          adaptiveProfile,
          riskGuard: riskState,
          regimeTransition,
          indiaVix: Number(indiaVix?.VixValue ?? indiaVix?.vixValue ?? 0) || null,
          expiryDate: expiryDateIso || null,
          isMonthly,
          context: {
            spotHistory: spotHistoryRef.current || [],
            intradayHigh: intradayStats?.highSpot ?? null,
            intradayLow: intradayStats?.lowSpot ?? null,
          },
          expiryCalendar: (expiryCalendar || []).map((r) => ({
            ExpiryDate: String(r.ExpiryDate || r.expiryDate || ''),
            IsMonthly: Number(r.IsMonthly ?? r.isMonthly ?? 0),
          })),
        });

    // ── Update OI history for Strike Tracker chart ──
    updateOIHistory(data, expiryType);
const squeeze = detectGammaSqueeze(
  gexData,
  dealer,
  spotPrice
);
    return { maxPain, pcr, sentiment, supportResistance, smartMoney, oiConcentration,
             topOIChanges, focusedStrikes, changes, majorEvents, optionSignal,
             enrichedChain: withBaseline, gexData,
dealer,
dayRegime,
 regimeTransition,
dataQuality: anomaly,
squeeze, };   // ← for UI display
  };

  // ─────────────────────────────────────────────────────────
  // Analysis useEffect (unchanged)
  // ─────────────────────────────────────────────────────────
  useEffect(() => {
    if (!weeklyData && !monthlyData && !nextMonthData) {
      setAnalysis({ weekly: null, monthly: null, nextMonth: null });
      return;
    }

    const weeklyNeedsFallback = isTuesdayIst() && isDegradedForExpiryDay(weeklyData, spotPrice);
    const monthlyNeedsFallback = isLastTuesdayIst() && isDegradedForExpiryDay(monthlyData, spotPrice);

    const weeklySourceType = weeklyNeedsFallback
      ? (monthlyData ? 'MONTHLY' : nextMonthData ? 'NEXT_MONTH' : 'WEEKLY')
      : 'WEEKLY';
    const monthlySourceType = monthlyNeedsFallback && nextMonthData ? 'NEXT_MONTH' : 'MONTHLY';

    const sourceMap = {
      WEEKLY: {
        data: weeklyData,
        prev: prevWeeklyData,
        baseline: dailyBaselineWeekly.current,
      },
      MONTHLY: {
        data: monthlyData,
        prev: prevMonthlyData,
        baseline: dailyBaselineMonthly.current,
      },
      NEXT_MONTH: {
        data: nextMonthData,
        prev: prevNextMonthData,
        baseline: dailyBaselineNextMonth.current,
      },
    };

    const buildAnalysisWithFallback = (targetType, sourceType) => {
      const src = sourceMap[sourceType];
      if (!src?.data) return null;
      const out = analyzeExpiry(src.data, src.prev, src.baseline, sourceType);
      if (!out) return null;
      if (targetType !== sourceType) {
        const fallbackNote = `Fallback active: ${targetType} chain degraded on expiry day, using ${sourceType} data`;
        return {
          ...out,
          isFallbackView: true,
          fallbackFrom: targetType,
          fallbackTo: sourceType,
          optionSignal: out.optionSignal
            ? {
                ...out.optionSignal,
                message: `${fallbackNote}${out.optionSignal.message ? ` | ${out.optionSignal.message}` : ''}`,
              }
            : out.optionSignal,
        };
      }
      return out;
    };

    setAnalysis({
      weekly: buildAnalysisWithFallback('WEEKLY', weeklySourceType),
      monthly: buildAnalysisWithFallback('MONTHLY', monthlySourceType),
      nextMonth: nextMonthData ? analyzeExpiry(nextMonthData, prevNextMonthData, dailyBaselineNextMonth.current, 'NEXT_MONTH') : null,
    });
  }, [weeklyData, monthlyData, nextMonthData, prevWeeklyData, prevMonthlyData, prevNextMonthData, spotPrice, adaptiveProfile, riskState, expiryCalendar]);

  const expirySelection = useMemo(() => {
    const allCandidates = [
      scoreExpiryCandidate('weekly', 'WEEKLY', analysis.weekly),
      scoreExpiryCandidate('monthly', 'MONTHLY', analysis.monthly),
      scoreExpiryCandidate('nextMonth', 'NEXT_MONTH', analysis.nextMonth),
    ].filter(Boolean);

    if (!allCandidates.length) return { candidates: [], selected: null };

    const weeklyAll = allCandidates.find((c) => c.type === 'WEEKLY');
    const monthlyAll = allCandidates.find((c) => c.type === 'MONTHLY');
    const nextMonthAll = allCandidates.find((c) => c.type === 'NEXT_MONTH');
    let selected = null;
    let weeklyUnsafe = true;
    let selectedReason = 'Monthly chosen for capital stability';

    // Safety rule: Never trade expired
    let candidates = allCandidates.filter((c) => c.daysToExpiry >= 0 && !c.hardBlocked);

    const weekly = candidates.find((c) => c.type === 'WEEKLY');
    const monthly = candidates.find((c) => c.type === 'MONTHLY');
    const nextMonth = candidates.find((c) => c.type === 'NEXT_MONTH');

    // Keep DTE < 0 as only hard block (already handled in scoring/analyze guards)
    candidates = candidates.filter((c) => c.daysToExpiry >= 0 && !c.hardBlocked);

    // MONTHLY default preferred
    if (monthly) {
      selected = monthly;
      selectedReason = 'Monthly chosen for capital stability';
    }

    // WEEKLY only when all strict conditions pass
    if (weekly && monthly) {
      const weeklyStrong =
        weekly.daysToExpiry > 1 &&
        weekly.hardBlocked === false &&
        weekly.dataQualityScore > 70 &&
        weekly.spreadScore > 70 &&
        weekly.vixRegime !== 'EXTREME' &&
        weekly.compositeScore >= monthly.compositeScore + 12 &&
        Number(weekly.scores?.gammaStabilityScore || 0) > 65;

      weeklyUnsafe = !weeklyStrong;
      if (weeklyStrong) {
        selected = weekly;
        selectedReason = 'Weekly chosen due to strong volatility expansion';
      }
    } else if (weekly && !monthly) {
      const weeklyStrong =
        weekly.daysToExpiry > 1 &&
        weekly.hardBlocked === false &&
        weekly.dataQualityScore > 70 &&
        weekly.spreadScore > 70 &&
        weekly.vixRegime !== 'EXTREME' &&
        Number(weekly.scores?.gammaStabilityScore || 0) > 65;
      weeklyUnsafe = !weeklyStrong;
      if (weeklyStrong) {
        selected = weekly;
        selectedReason = 'Weekly chosen due to strong volatility expansion';
      }
    }

    // If monthly hardBlocked -> fallback to best compositeScore
    if (monthlyAll?.hardBlocked) {
      selected = [...candidates].sort((a, b) => b.compositeScore - a.compositeScore)[0] || null;
      if (selected && selected.type === 'WEEKLY') {
        selectedReason = 'Weekly chosen due to strong volatility expansion';
      } else if (selected) {
        selectedReason = 'Monthly chosen for capital stability';
      }
    }

    if (!selected) {
      selected = [...candidates].sort((a, b) => b.compositeScore - a.compositeScore)[0] || null;
      if (selected && selected.type === 'WEEKLY') {
        selectedReason = 'Weekly chosen due to strong volatility expansion';
      } else if (selected) {
        selectedReason = 'Monthly chosen for capital stability';
      }
    }

    return {
      allCandidates,
      candidates,
      selected,
      weekly: weekly || weeklyAll || null,
      monthly: monthly || monthlyAll || null,
      nextMonth: nextMonth || nextMonthAll || null,
      weeklyUnsafe,
      selectedReason,
    };
  }, [analysis, spotPrice, indiaVix]);

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      const selected = expirySelection?.selected;
      const dataAgeMinutes = lastUpdated ? (Date.now() - lastUpdated.getTime()) / 60000 : null;
      const defaultVix = Number(indiaVix?.VixValue ?? indiaVix?.vixValue ?? 0) || null;

      const persistDecision = async ({ key, expiryType, signal, selectedMeta = null }) => {
        const decisionFingerprint = [
          signal?.signal ?? '',
          signal?.strike ?? '',
          signal?.confidence ?? '',
          signal?.reason ?? '',
          signal?.triggerMode ?? '',
          signal?.marketRegime ?? signal?.dayRegime?.regime ?? '',
          selectedMeta?.scores?.finalScore ?? '',
          snapshotCount.current ?? '',
        ].join('|');

        await logOptionSignalDecision({
          expiryType,
          signal: {
            ...(signal || {}),
            expirySelectorScore: selectedMeta?.scores ?? null,
            expirySelectorMetrics: selectedMeta?.metrics ?? null,
            expiryHardBlocked: selectedMeta?.hardBlocked ?? null,
            expiryHardBlockReasons: selectedMeta?.hardBlockReasons ?? null,
            structuralMoveScore: signal?.structuralMoveScore ?? null,
            gammaPressureScore: signal?.gammaPressureScore ?? null,
            nearestGammaWall: signal?.nearestGammaWall ?? null,
            regimeReason: signal?.regimeReason ?? signal?.dayRegime?.reason ?? null,
            avgRange10d: signal?.avgRange10d ?? signal?.dayRegime?.avgRange10d ?? null,
            avgMove10d: signal?.avgMove10d ?? signal?.dayRegime?.avgMove10d ?? null,
            regimeThresholdUsed: signal?.regimeThresholdUsed ?? signal?.dayRegime?.regimeThresholdUsed ?? null,
            expirySelectorCandidates:
              selectedMeta && (selectedMeta.weekly || selectedMeta.monthly || selectedMeta.nextMonth)
                ? {
                    weekly: selectedMeta.weekly || null,
                    monthly: selectedMeta.monthly || null,
                    nextMonth: selectedMeta.nextMonth || null,
                  }
                : null,
          },
          spotPrice,
          snapshotCount: snapshotCount.current,
          dataAgeMinutes,
          source: 'dashboard',
          marketRegime: signal?.marketRegime || signal?.dayRegime?.regime || null,
          flowBias: signal?.flowBias || null,
          ivBucket: signal?.ivBucket || null,
          adaptiveBucket: signal?.adaptiveBucket || null,
          adaptiveMultiplier: signal?.adaptiveMultiplier ?? null,
          indiaVix: signal?.indiaVixUsed ?? defaultVix,
          daysToExpiry: signal?.daysToExpiry ?? null,
          fingerprint: decisionFingerprint,
        });
        if (!cancelled) {
          console.log('🧠 Decision logged at:', new Date().toISOString());
        }
      };

      if (!selected) {
        const weeklyMeta = expirySelection?.weekly
          ? {
              expiryType: expirySelection.weekly.expiryType,
              chainLength: expirySelection.weekly.dataNode?.enrichedChain?.length || 0,
              dataQualityScore: expirySelection.weekly.dataQualityScore,
              spreadCoverage: expirySelection.weekly.metrics?.spreadCoverage,
              avgSpreadPct: expirySelection.weekly.metrics?.avgSpreadPct,
              liquidityScore: expirySelection.weekly.scores?.liquidityScore,
              hardBlocked: expirySelection.weekly.hardBlocked,
              hardBlockReasons: expirySelection.weekly.hardBlockReasons || [],
            }
          : null;
        const monthlyMeta = expirySelection?.monthly
          ? {
              expiryType: expirySelection.monthly.expiryType,
              chainLength: expirySelection.monthly.dataNode?.enrichedChain?.length || 0,
              dataQualityScore: expirySelection.monthly.dataQualityScore,
              spreadCoverage: expirySelection.monthly.metrics?.spreadCoverage,
              avgSpreadPct: expirySelection.monthly.metrics?.avgSpreadPct,
              liquidityScore: expirySelection.monthly.scores?.liquidityScore,
              hardBlocked: expirySelection.monthly.hardBlocked,
              hardBlockReasons: expirySelection.monthly.hardBlockReasons || [],
            }
          : null;
        const nextMeta = expirySelection?.nextMonth
          ? {
              expiryType: expirySelection.nextMonth.expiryType,
              chainLength: expirySelection.nextMonth.dataNode?.enrichedChain?.length || 0,
              dataQualityScore: expirySelection.nextMonth.dataQualityScore,
              spreadCoverage: expirySelection.nextMonth.metrics?.spreadCoverage,
              avgSpreadPct: expirySelection.nextMonth.metrics?.avgSpreadPct,
              liquidityScore: expirySelection.nextMonth.scores?.liquidityScore,
              hardBlocked: expirySelection.nextMonth.hardBlocked,
              hardBlockReasons: expirySelection.nextMonth.hardBlockReasons || [],
            }
          : null;
        const result = {
          signal: 'NO_TRADE',
          confidence: 0,
          reason: 'No expiry candidate survives selection',
          triggerMode: 'SELECTOR_GUARD',
        };
        try {
          await persistDecision({
            key: 'GLOBAL',
            expiryType: 'UNKNOWN',
            signal: result,
            selectedMeta: {
              weekly: weeklyMeta,
              monthly: monthlyMeta,
              nextMonth: nextMeta,
            },
          });
        } catch (error) {
          console.error('Decision log failed for UNKNOWN:', error);
        }
        return;
      }

      const { key, expiryType, dataNode } = selected;
      const signal = dataNode?.optionSignal || {
        signal: 'NO_TRADE',
        confidence: 0,
        reason: dataNode?.isFallbackView ? 'Fallback view active for this expiry' : 'Signal payload missing',
        triggerMode: dataNode?.isFallbackView ? 'FALLBACK_VIEW' : 'MISSING_SIGNAL',
      };

      try {
        await persistDecision({ key, expiryType, signal, selectedMeta: selected });
      } catch (error) {
        console.error(`Decision log failed for ${expiryType}:`, error);
      }

      const isTradeSignal = signal?.signal === 'BUY_CE' || signal?.signal === 'BUY_PE';
      if (!isTradeSignal) {
        lastAlertFingerprintRef.current[key] = null;
        return;
      }

      const fingerprint = [
        signal.signal,
        signal.strike,
        signal.entryPrice,
        signal.stoploss,
        signal.target1,
        signal.target2,
        signal.target3,
      ].join('|');

      if (lastAlertFingerprintRef.current[key] === fingerprint) return;
      lastAlertFingerprintRef.current[key] = fingerprint;

      logOptionTradeSignal({
        expiryType,
        signal: {
          ...signal,
          expirySelectorScore: selected.scores,
        },
        spotPrice,
        snapshotCount: snapshotCount.current,
        dataAgeMinutes,
        source: 'dashboard',
        marketRegime: signal.marketRegime || signal.dayRegime?.regime || null,
        flowBias: signal.flowBias || null,
        ivBucket: signal.ivBucket || null,
        adaptiveBucket: signal.adaptiveBucket || null,
        adaptiveMultiplier: signal.adaptiveMultiplier ?? null,
        indiaVix: signal.indiaVixUsed ?? defaultVix,
      }).catch((error) => {
        console.error(`Signal log failed for ${expiryType}:`, error);
      });

      const priority = getSignalAlertPriority(signal);
      const now = Date.now();
      const prev = alertMetaRef.current[key] || { sentAt: 0, fingerprint: null, priority: 'LOW' };
      const cooldownMs = priority === 'HIGH' ? 2 * 60 * 1000 : priority === 'MEDIUM' ? 8 * 60 * 1000 : 12 * 60 * 1000;
      const withinCooldown = now - Number(prev.sentAt || 0) < cooldownMs;
      const shouldSendEmail = priority !== 'LOW' && (!withinCooldown || (priority === 'HIGH' && prev.fingerprint !== fingerprint));

      if (shouldSendEmail) {
        alertMetaRef.current[key] = { sentAt: now, fingerprint, priority };
        sendSignalEmailAlert({
          signal: { ...signal, alertPriority: priority },
          expiryType,
          spotPrice,
          signalTime: new Date().toISOString(),
        }).catch((error) => {
          console.error(`Email alert failed for ${expiryType}:`, error);
        });
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [expirySelection, spotPrice, lastUpdated, indiaVix]);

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

  const dayRegimeForCard =
    analysis.weekly?.dayRegime ||
    analysis.monthly?.dayRegime ||
    analysis.nextMonth?.dayRegime ||
    null;
  const regimeIsBlocked = !!dayRegimeForCard?.blockOptionBuying;
  const selectedExpiry = expirySelection?.selected || null;
  const selectedSignal = selectedExpiry?.dataNode?.optionSignal || null;
  const noSelectionReasons = (expirySelection?.allCandidates || [])
    .map((c) => {
      const reasons = Array.isArray(c.hardBlockReasons) && c.hardBlockReasons.length
        ? c.hardBlockReasons.slice(0, 2).join('; ')
        : 'No candidate passed selector rules';
      return `${c.type} (DTE=${c.daysToExpiry}): ${reasons}`;
    })
    .join(' | ');
  const signalForTopCard = selectedSignal || {
    signal: 'NO_TRADE',
    confidence: 0,
    reason: noSelectionReasons || 'Signal not available yet. Click Refresh Data or verify feed data.',
    suggestion: 'Check spread/liquidity/data-quality hard blocks for weekly/monthly/next month.',
    explanations: ['No eligible expiry candidate selected by strict selector'],
  };
  const topSignalExpiryDate = signalForTopCard?.expiryDate || null;
  const topSignalDte = Number.isFinite(Number(signalForTopCard?.daysToExpiry)) ? Number(signalForTopCard.daysToExpiry) : null;
  const topSignalType = Number(signalForTopCard?.isMonthly) === 1 ? 'Monthly' : 'Weekly';
  const expiryForTopCard = topSignalExpiryDate
    ? `${topSignalExpiryDate} | DTE ${topSignalDte ?? 'N/A'} | ${topSignalType}`
    : (selectedExpiry?.expiryType || 'UNAVAILABLE');

  // ─────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────
  return (
    <div style={rootContainerStyle}>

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
          <h1 style={styles.mainTitle}>Option Chain Dashboard</h1>
          <p style={styles.subtitle}>
            Last Data Load: {lastUpdated ? lastUpdated.toLocaleString() : 'Not loaded yet'}
          </p>
          {/* ✅ Refresh status message */}
          {refreshStatus && (
            <p style={{
              margin: '4px 0 0', fontSize: '13px', fontWeight: '600',
              color: refreshStatus.startsWith('OK:')
                ? '#10b981'
                : refreshStatus.startsWith('INFO:')
                  ? '#38bdf8'
                  : '#ef4444',
            }}>
              {refreshStatus}
            </p>
          )}
        </div>        <div style={styles.headerRight}>
          <button
            type="button"
            onClick={() => setShowHeaderMenu((v) => !v)}
            style={styles.headerMenuBtn}
          >
            Actions
          </button>
          {showHeaderMenu && (
            <div style={styles.headerMenu}>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  handleGeneratePdf();
                }}
                disabled={generatingPdf}
                style={styles.headerMenuItem}
              >
                {generatingPdf ? 'Generating PDF...' : 'Generate PDF Report'}
              </button>
              {onOpenStockStrategy && (
                <button
                  type="button"
                  onClick={() => {
                    setShowHeaderMenu(false);
                    onOpenStockStrategy();
                  }}
                  style={styles.headerMenuItem}
                >
                  Stock Options Strategy
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  openLearningAnalytics();
                }}
                style={styles.headerMenuItem}
              >
                Learning Analytics
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  openNwePattern();
                }}
                style={styles.headerMenuItem}
              >
                NWE Pattern
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  openMarketIntelligence();
                }}
                style={styles.headerMenuItem}
              >
                Market Intelligence
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  openAdminApiPanel();
                }}
                style={styles.headerMenuItem}
              >
                Admin API Panel
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  setUseLightSignalTheme((v) => !v);
                }}
                style={styles.headerMenuItem}
              >
                {useLightSignalTheme ? 'Use Dark Signal Theme' : 'Use Light Signal Theme'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  openExpiryManager();
                }}
                style={styles.headerMenuItem}
              >
                Expiry Manager
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowHeaderMenu(false);
                  handleRefresh();
                }}
                style={{ ...styles.headerMenuItem, opacity: !dataFolder ? 0.5 : 1 }}
                disabled={!dataFolder}
                title="Add new CSV to folder, then click here to load it"
              >
                Refresh Data
              </button>
            </div>
          )}
        </div>
      </div>

      {expiryCoverage?.status === 'LOW_EXPIRY_COVERAGE' && (
        <div style={styles.coverageWarnBanner}>
          Expiry Coverage Alert: {expiryCoverage.message}
        </div>
      )}

      <div style={styles.infoBanner}>
        <div style={styles.infoSection}>
          <div style={styles.infoTitle}>API Source (Backend Proxy)</div>
          <div style={styles.infoText}>
            Paste NSE API URLs here. Requests are executed via local backend to bypass browser CORS/blocking.
          </div>
          <button
            type="button"
            onClick={() => setShowApiUrlInputs((v) => !v)}
            style={styles.refreshBtn}
          >
            {showApiUrlInputs ? 'Hide API URL Textbox' : 'Show API URL Textbox'}
          </button>
          {showApiUrlInputs && (
            <div style={{ display: 'grid', gap: '8px', marginTop: '10px' }}>
              <input
                type="text"
                value={apiUrls.weekly}
                onChange={(e) => setApiUrls((p) => ({ ...p, weekly: e.target.value }))}
                placeholder="Weekly URL"
                style={{ ...styles.spotInput, width: '100%', fontSize: '13px' }}
              />
              <input
                type="text"
                value={apiUrls.monthly}
                onChange={(e) => setApiUrls((p) => ({ ...p, monthly: e.target.value }))}
                placeholder="Monthly URL"
                style={{ ...styles.spotInput, width: '100%', fontSize: '13px' }}
              />
              <input
                type="text"
                value={apiUrls.nextMonth}
                onChange={(e) => setApiUrls((p) => ({ ...p, nextMonth: e.target.value }))}
                placeholder="Next Month URL"
                style={{ ...styles.spotInput, width: '100%', fontSize: '13px' }}
              />
              <div>
                <button
                  type="button"
                  onClick={loadFromApiUrls}
                  disabled={apiLoading}
                  style={styles.refreshBtn}
                >
                  {apiLoading ? 'Loading API...' : 'Load From API URLs'}
                </button>
                <div style={{ ...styles.infoText, marginTop: '8px' }}>
                  Auto-poll runs every {apiPollIntervalMin} minute(s) when all 3 URLs are provided.
                </div>
                <div style={{ ...styles.infoText, fontWeight: '700' }}>
                  Next auto refresh in: {isAutoApiBlockedNow() ? 'PAUSED (auto window: 9:15 AM to 3:30 PM IST)' : formatApiCountdown(nextApiRefreshInSec)}
                </div>
                <div style={{ marginTop: '8px', display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    onClick={() => setAllowAutoApiAfter330((v) => !v)}
                    style={styles.refreshBtn}
                  >
                    {allowAutoApiAfter330 ? 'Auto After 3:30 PM: ON' : 'Auto After 3:30 PM: OFF'}
                  </button>
                  <span style={{ ...styles.infoText, margin: 0 }}>
                    {allowAutoApiAfter330
                      ? 'Override enabled: auto polling continues after market close.'
                      : 'Default: auto polling stops after 3:30 PM IST; manual load always works.'}
                  </span>
                </div>
              </div>
              <div style={{ marginTop: '8px', display: 'grid', gap: '6px' }}>
                <label style={{ ...styles.infoText, marginBottom: 0 }}>Auto Refresh Interval (minutes)</label>
                <input
                  type="number"
                  min="1"
                  max="60"
                  step="1"
                  value={apiPollIntervalMin}
                  onChange={(e) => {
                    const v = Number(e.target.value);
                    if (!Number.isFinite(v)) return;
                    setApiPollIntervalMin(Math.max(1, Math.min(60, Math.round(v))));
                  }}
                  style={{ ...styles.spotInput, width: '220px', fontSize: '13px' }}
                />
                <div style={{ ...styles.infoText, marginTop: '2px' }}>
                  Saved locally. URLs and interval will stay until you change them.
                </div>
                <div style={{ marginTop: '8px' }}>
                  <button type="button" onClick={openExpiryManager} style={styles.secondaryBtn}>
                    Open Expiry Manager
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={styles.dbSaveCard}>
        <div style={styles.dbSaveTitle}>Last DB Save Status</div>
        <div style={styles.dbSaveGrid}>
          {['WEEKLY', 'MONTHLY', 'NEXT_MONTH'].map((key) => {
            const row = dbSaveStatus[key];
            return (
              <div key={key} style={styles.dbSaveItem}>
                <div style={styles.dbSaveLabel}>{key.replace('_', ' ')}</div>
                <div style={styles.dbSaveText}>Snapshot ID: {row?.snapshotId || 'N/A'}</div>
                <div style={styles.dbSaveText}>Saved At (IST): {toIstDateTime(row?.importedAt)}</div>
                <div style={styles.dbSaveText}>Rows: {row?.rowCount ?? 'N/A'}</div>
                <div style={styles.dbSaveText}>Source: {row?.source || 'N/A'}</div>
              </div>
            );
          })}
        </div>
      </div>

      <div ref={reportContentRef}>
        {/* Info Banner */}
        {dataFolder && (
          <div style={styles.infoBanner}>
            <div style={styles.infoSection}>
              <div style={styles.infoTitle}>How to Load New Data</div>
              <div style={styles.infoText}>
                <strong>Step 1:</strong> Drop your new CSV file into the correct sub-folder on your computer.<br />
                <strong>Step 2:</strong> Click <strong>Refresh Data</strong> then select the same folder so newest file loads automatically.
              </div>
              <ul style={styles.infoList}>
                <li>.../weeklydata/ or weekly_data/</li>
                <li>.../monthlydata/ or monthly_data/</li>
                <li>.../nextmonthdata/ or next_month_data/</li>
              </ul>
              <div style={{ ...styles.infoText, color: '#fbbf24' }}>
                Browser security prevents automatic folder watching. One click on Refresh Data is all you need.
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
                <span>Click Refresh Data after adding new files</span>
              </label>
            </div>
          </div>
        )}

        {/* NIFTY Option Signals */}
        {dataFolder && (
          <>
            <SignalCardComponent
              signal={signalForTopCard}
              spotPrice={spotPrice}
              expiry={expiryForTopCard}
              enrichedChain={selectedExpiry?.dataNode?.enrichedChain}
              snapshotCount={snapshotCount.current}
              dealer={selectedExpiry?.dataNode?.dealer}
              squeeze={selectedExpiry?.dataNode?.squeeze}
            />
            {dayRegimeForCard && (
              <div style={styles.regimeCard}>
                <div style={styles.regimeHeader}>
                  <div style={styles.regimeTitle}>Market Regime</div>
                  <div style={{
                    ...styles.regimeBadge,
                    background: regimeIsBlocked ? 'rgba(239,68,68,0.16)' : 'rgba(16,185,129,0.16)',
                    color: regimeIsBlocked ? '#fca5a5' : '#86efac',
                    borderColor: regimeIsBlocked ? 'rgba(239,68,68,0.45)' : 'rgba(16,185,129,0.45)',
                  }}>
                    {dayRegimeForCard.regime}
                  </div>
                </div>
                <div style={styles.regimeReason}>{dayRegimeForCard.reason}</div>
                <div style={styles.regimeDesc}>{dayRegimeForCard.description}</div>
                <div style={styles.regimeGrid}>
                  <div style={styles.regimeItem}>
                    <span style={styles.regimeLabel}>Gap %</span>
                    <span style={styles.regimeValue}>{dayRegimeForCard.gapPct ?? 'N/A'}</span>
                  </div>
                  <div style={styles.regimeItem}>
                    <span style={styles.regimeLabel}>Open to Now %</span>
                    <span style={styles.regimeValue}>{dayRegimeForCard.moveFromOpenPct ?? 'N/A'}</span>
                  </div>
                  <div style={styles.regimeItem}>
                    <span style={styles.regimeLabel}>Range %</span>
                    <span style={styles.regimeValue}>{dayRegimeForCard.rangePct ?? 'N/A'}</span>
                  </div>
                  <div style={styles.regimeItem}>
                    <span style={styles.regimeLabel}>Samples</span>
                    <span style={styles.regimeValue}>{dayRegimeForCard.samples ?? 0}</span>
                  </div>
                </div>
              </div>
            )}
            {selectedExpiry && (
              <div style={styles.selectorCard}>
                <div style={styles.selectorHeader}>
                  <div style={styles.selectorTitle}>Dynamic Expiry Selector</div>
                  <div style={styles.selectorBadge}>{selectedExpiry.expiryType}</div>
                </div>
                <div style={styles.selectorMeta}>
                  Score: {selectedExpiry.scores.finalScore} | Data Quality: {selectedExpiry.scores.dataQualityScore} |
                  Liquidity: {selectedExpiry.scores.liquidityScore} | Spread: {selectedExpiry.scores.spreadScore}
                </div>
                <div style={styles.selectorMeta}>
                  Gamma Stability: {selectedExpiry.scores.gammaStabilityScore} | Decay Risk: {selectedExpiry.scores.decayRiskScore} |
                  VIX Alignment: {selectedExpiry.scores.vixAlignmentScore} | Avg Spread: {selectedExpiry.metrics.avgSpreadPct}% |
                  Coverage: {selectedExpiry.metrics.spreadCoverage}%
                </div>
                <div style={styles.selectorMeta}>
                  Expiry Date: {selectedExpiry?.dataNode?.optionSignal?.expiryDate || 'N/A'} | Days To Expiry: {selectedExpiry?.dataNode?.optionSignal?.daysToExpiry ?? 'N/A'} | Type: {Number(selectedExpiry?.dataNode?.optionSignal?.isMonthly) === 1 ? 'Monthly' : 'Weekly'}
                </div>
                <div style={styles.selectorMeta}>
                  Selection Reason:
                </div>
                <div style={styles.selectorMeta}>
                  - Weekly risk: {expirySelection?.weeklyUnsafe ? 'High decay risk' : 'OK'}
                </div>
                <div style={styles.selectorMeta}>
                  - Monthly stability: Preferred when weekly risk elevated
                </div>
                <div style={styles.selectorMeta}>
                  - VIX Regime: {selectedExpiry.vixRegime || 'UNKNOWN'}
                </div>
                {expirySelection?.selectedReason && (
                  <div style={styles.selectorMeta}>
                    - Decision: {expirySelection.selectedReason}
                  </div>
                )}
                {selectedExpiry.hardBlocked && (
                  <div style={styles.selectorWarn}>
                    Hard Block: {selectedExpiry.hardBlockReasons.join(' | ')}
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {/* Folder Upload Section */}
        {!dataFolder && (
          <div style={styles.uploadSection}>
            <div style={styles.uploadCard}>
              <div style={styles.uploadIcon}>Folder</div>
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
                After loading, use Refresh Data whenever you add new CSV files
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
              <h3 style={styles.sectionTitle}>Trading Parameters</h3>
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
                  <div style={{fontSize:'11px',color:'#64748b',fontWeight:'700',marginBottom:'4px',textTransform:'uppercase'}}>Your Capital (INR)</div>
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
                    Max Risk: INR {Math.round(capital * riskPercent / 100).toLocaleString()}
                  </div>
                  <div style={{fontSize:'11px',color:'#64748b'}}>
                    Strikes +/-10 around spot
                  </div>
                </div>
                <div style={{display:'flex',flexDirection:'column',gap:'4px',justifyContent:'flex-end',padding:'8px 12px',border:'1px solid rgba(59,130,246,0.25)',borderRadius:'8px',background:'rgba(15,23,42,0.45)'}}>
                  <div style={{fontSize:'11px',color:'#93c5fd',fontWeight:'700',textTransform:'uppercase'}}>India VIX</div>
                  <div style={{fontSize:'18px',fontWeight:'800',color:'#e2e8f0'}}>
                    {Number.isFinite(Number(indiaVix?.VixValue ?? indiaVix?.vixValue))
                      ? Number(indiaVix?.VixValue ?? indiaVix?.vixValue).toFixed(2)
                      : 'N/A'}
                  </div>
                  <div style={{fontSize:'11px',color:'#94a3b8'}}>
                    Regime: {indiaVix?.VixRegime || indiaVix?.vixRegime || 'UNKNOWN'}
                  </div>
                </div>
              </div>
            </div>

            {/* Market Sentiment Cards */}
            <div style={styles.sentimentSection}>
              <h3 style={styles.sectionTitle}>Market Sentiment Analysis</h3>
              <div style={styles.sentimentGrid}>
                {analysis.weekly?.sentiment && fileMetadata.weekly && (
                  <MarketSentimentCard sentiment={analysis.weekly.sentiment}    expiry="Weekly Expiry"     fileName={fileMetadata.weekly.name}    lastModified={fileMetadata.weekly.lastModified} />
                )}
                {analysis.monthly?.sentiment && fileMetadata.monthly && (
                  <MarketSentimentCard sentiment={analysis.monthly.sentiment}   expiry="Monthly Expiry"    fileName={fileMetadata.monthly.name}   lastModified={fileMetadata.monthly.lastModified} />
                )}
                {analysis.nextMonth?.sentiment && fileMetadata.nextMonth && (
                  <MarketSentimentCard sentiment={analysis.nextMonth.sentiment} expiry="Next Month Expiry" fileName={fileMetadata.nextMonth.name} lastModified={fileMetadata.nextMonth.lastModified} />
                )}
              </div>
            </div>

            {/* OI Concentration Chart */}
            {analysis.weekly?.oiConcentration && (
              <>
                <h3 style={styles.sectionTitle}>Open Interest Concentration Chart</h3>
                <OIConcentrationChart data={analysis.weekly.oiConcentration} spotPrice={spotPrice} />
              </>
            )}

            {/* Strike OI Tracker Over Time */}
            {weeklyData && (
              <StrikeOITracker
                oiHistory={oiHistory.weekly}
                availableStrikes={weeklyData.map(r => r.strike)}
                selectedStrike={selectedStrikes.weekly}
                onStrikeChange={(strike) => setSelectedStrikes(prev => ({ ...prev, weekly: strike }))}
                expiry="WEEKLY"
              />
            )}
            {monthlyData && (
              <StrikeOITracker
                oiHistory={oiHistory.monthly}
                availableStrikes={monthlyData.map(r => r.strike)}
                selectedStrike={selectedStrikes.monthly}
                onStrikeChange={(strike) => setSelectedStrikes(prev => ({ ...prev, monthly: strike }))}
                expiry="MONTHLY"
              />
            )}
            {nextMonthData && (
              <StrikeOITracker
                oiHistory={oiHistory.nextMonth}
                availableStrikes={nextMonthData.map(r => r.strike)}
                selectedStrike={selectedStrikes.nextMonth}
                onStrikeChange={(strike) => setSelectedStrikes(prev => ({ ...prev, nextMonth: strike }))}
                expiry="NEXT_MONTH"
              />
            )}

            {/* Focused Strikes Tables */}
            {analysis.weekly?.focusedStrikes && (
              <FocusedStrikesView data={analysis.weekly.focusedStrikes}    changes={analysis.weekly.changes}    spotPrice={spotPrice} title="Weekly Option Chain"     expiry="WEEKLY" />
            )}
            {analysis.monthly?.focusedStrikes && (
              <FocusedStrikesView data={analysis.monthly.focusedStrikes}   changes={analysis.monthly.changes}   spotPrice={spotPrice} title="Monthly Option Chain"    expiry="MONTHLY" />
            )}
            {analysis.nextMonth?.focusedStrikes && (
              <FocusedStrikesView data={analysis.nextMonth.focusedStrikes} changes={analysis.nextMonth.changes} spotPrice={spotPrice} title="Next Month Option Chain" expiry="NEXT_MONTH" />
            )}

            {/* Major OI Events */}
            {analysis.weekly?.majorEvents?.length > 0 && (
              <MajorOIEvents events={analysis.weekly.majorEvents.slice(0,30)}    title="Major OI Events - Weekly Expiry (Huge Moves > 50,000 Contracts)" />
            )}
            {analysis.monthly?.majorEvents?.length > 0 && (
              <MajorOIEvents events={analysis.monthly.majorEvents.slice(0,30)}   title="Major OI Events - Monthly Expiry (Huge Moves > 50,000 Contracts)" />
            )}
            {analysis.nextMonth?.majorEvents?.length > 0 && (
              <MajorOIEvents events={analysis.nextMonth.majorEvents.slice(0,30)} title="Major OI Events - Next Month Expiry (Huge Moves > 50,000 Contracts)" />
            )}
          </>
        )}
      </div>

      {/* Footer */}
      <div style={styles.footer}>
        <p style={styles.footerText}>
          Showing 10 strikes around spot (+/-5 strikes) | Click Refresh Data to load new files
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
  headerRight:    { display: 'flex', alignItems: 'flex-start', justifyContent: 'flex-end', position: 'relative' },
  headerMenuBtn:  { padding: '12px 18px', background: 'linear-gradient(135deg, #334155 0%, #1e293b 100%)', border: '1px solid rgba(148,163,184,0.35)', borderRadius: '10px', color: '#e2e8f0', fontSize: '14px', fontWeight: '700', cursor: 'pointer', minWidth: '110px' },
  headerMenu:     { position: 'absolute', top: '48px', right: 0, width: '260px', background: 'linear-gradient(135deg, #0f172a 0%, #111827 100%)', border: '1px solid rgba(148,163,184,0.25)', borderRadius: '10px', boxShadow: '0 14px 30px rgba(2,6,23,0.55)', padding: '8px', display: 'grid', gap: '6px', zIndex: 50 },
  headerMenuItem: { padding: '10px 12px', textAlign: 'left', background: 'rgba(30,41,59,0.75)', border: '1px solid rgba(148,163,184,0.18)', borderRadius: '8px', color: '#e2e8f0', fontSize: '13px', fontWeight: '600', cursor: 'pointer' },
  pdfBtn:         { padding: '12px 24px', background: 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  stockStrategyBtn: { padding: '12px 24px', background: 'linear-gradient(135deg, #059669 0%, #10b981 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  learningBtn: { padding: '12px 24px', background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  nweBtn: { padding: '12px 24px', background: 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  refreshBtn:     { padding: '12px 24px', background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)', border: 'none', borderRadius: '8px', color: 'white', fontSize: '14px', fontWeight: '600', cursor: 'pointer' },
  secondaryBtn:   { padding: '12px 18px', background: 'linear-gradient(135deg, #334155 0%, #1e293b 100%)', border: '1px solid rgba(148,163,184,0.35)', borderRadius: '8px', color: '#e2e8f0', fontSize: '13px', fontWeight: '700', cursor: 'pointer' },
  deleteBtn:      { padding: '7px 10px', background: 'rgba(239,68,68,0.18)', border: '1px solid rgba(239,68,68,0.45)', borderRadius: '7px', color: '#fecaca', fontSize: '12px', fontWeight: '700', cursor: 'pointer' },
  coverageWarnBanner: { marginBottom: '14px', padding: '10px 12px', borderRadius: '8px', border: '1px solid rgba(239,68,68,0.45)', background: 'rgba(127,29,29,0.35)', color: '#fecaca', fontSize: '13px', fontWeight: '700' },
  infoBanner:     { background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', borderRadius: '12px', padding: '20px', marginBottom: '24px', border: '1px solid rgba(148,163,184,0.1)' },
  dbSaveCard:     { background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)', borderRadius: '12px', padding: '16px', marginBottom: '24px', border: '1px solid rgba(16,185,129,0.25)' },
  dbSaveTitle:    { fontSize: '14px', fontWeight: '800', color: '#34d399', marginBottom: '10px', textTransform: 'uppercase', letterSpacing: '0.3px' },
  dbSaveGrid:     { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' },
  dbSaveItem:     { border: '1px solid rgba(148,163,184,0.2)', borderRadius: '9px', background: 'rgba(15,23,42,0.45)', padding: '10px' },
  dbSaveLabel:    { fontSize: '12px', fontWeight: '800', color: '#93c5fd', marginBottom: '6px' },
  dbSaveText:     { fontSize: '12px', color: '#e2e8f0', marginBottom: '2px' },
  infoSection:    { marginBottom: '16px' },
  infoTitle:      { fontSize: '16px', fontWeight: '700', color: '#10b981', marginBottom: '12px' },
  infoText:       { fontSize: '14px', color: '#cbd5e1', marginBottom: '8px', lineHeight: '1.6' },
  infoList:       { listStyle: 'none', padding: 0, margin: '12px 0', color: '#94a3b8', fontSize: '13px' },
  expiryCard:     { marginTop: '16px', padding: '14px', borderRadius: '10px', border: '1px solid rgba(56,189,248,0.28)', background: 'rgba(2,6,23,0.42)' },
  expiryHeaderRow:{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap' },
  expiryLink:     { color: '#93c5fd', fontSize: '13px', fontWeight: '700', textDecoration: 'none' },
  expiryGrid3:    { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '10px', marginTop: '8px' },
  expiryLabel:    { display: 'block', fontSize: '12px', color: '#93c5fd', fontWeight: '700', marginBottom: '5px' },
  expiryActions:  { marginTop: '10px', display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' },
  expiryCoverageRow: { marginTop: '10px', fontSize: '12px', color: '#cbd5e1' },
  urlPreviewBlock:{ marginTop: '8px', padding: '10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.22)', background: 'rgba(15,23,42,0.55)' },
  urlPreviewLine: { fontSize: '12px', color: '#cbd5e1', marginBottom: '4px', wordBreak: 'break-all' },
  expiryList:     { marginTop: '6px', display: 'grid', gap: '8px' },
  expiryListItem: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', padding: '8px 10px', borderRadius: '8px', border: '1px solid rgba(148,163,184,0.2)', background: 'rgba(15,23,42,0.45)' },
  expiryListText: { fontSize: '12px', color: '#e2e8f0' },
  regimeCard:     { background: 'linear-gradient(135deg, rgba(15,23,42,0.96) 0%, rgba(30,41,59,0.96) 100%)', borderRadius: '12px', padding: '16px', marginBottom: '18px', border: '1px solid rgba(148,163,184,0.2)' },
  regimeHeader:   { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginBottom: '8px' },
  regimeTitle:    { fontSize: '14px', fontWeight: '800', color: '#e2e8f0', textTransform: 'uppercase', letterSpacing: '0.4px' },
  regimeBadge:    { border: '1px solid', borderRadius: '999px', padding: '4px 10px', fontSize: '11px', fontWeight: '800', letterSpacing: '0.3px' },
  regimeReason:   { fontSize: '13px', fontWeight: '700', color: '#f8fafc', marginBottom: '4px' },
  regimeDesc:     { fontSize: '12px', color: '#94a3b8', marginBottom: '10px' },
  regimeGrid:     { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '8px' },
  regimeItem:     { background: 'rgba(15,23,42,0.55)', border: '1px solid rgba(148,163,184,0.16)', borderRadius: '8px', padding: '8px' },
  regimeLabel:    { display: 'block', fontSize: '10px', color: '#94a3b8', fontWeight: '700', textTransform: 'uppercase', marginBottom: '2px' },
  regimeValue:    { display: 'block', fontSize: '13px', color: '#f8fafc', fontWeight: '700' },
  selectorCard:   { background: 'linear-gradient(135deg, rgba(15,23,42,0.96) 0%, rgba(30,41,59,0.96) 100%)', borderRadius: '12px', padding: '14px', marginBottom: '14px', border: '1px solid rgba(56,189,248,0.35)' },
  selectorHeader: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '6px' },
  selectorTitle:  { fontSize: '13px', fontWeight: '800', color: '#e2e8f0', textTransform: 'uppercase', letterSpacing: '0.4px' },
  selectorBadge:  { fontSize: '11px', fontWeight: '800', color: '#93c5fd', background: 'rgba(37,99,235,0.22)', border: '1px solid rgba(96,165,250,0.45)', borderRadius: '999px', padding: '4px 10px' },
  selectorMeta:   { fontSize: '12px', color: '#cbd5e1', marginBottom: '4px', lineHeight: '1.5' },
  selectorWarn:   { marginTop: '6px', fontSize: '12px', color: '#fca5a5', fontWeight: '700' },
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





