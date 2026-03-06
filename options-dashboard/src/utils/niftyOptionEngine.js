import { calculateDelta, calculateGamma } from './greeks.js';

/**
 * â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
 * INSTITUTIONAL-GRADE NIFTY OPTION BUYING ENGINE v5.0
 * â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
 */

const NIFTY_LOT_SIZE = 65;
const BASE_CAPITAL = 50000;
const BASE_RISK_PERCENT = 1.5;

const MIN_RISK_REWARD_RATIO = 1.2;
const EV_MIN_RISK_REWARD_RATIO = 1.4;
const EV_MIN_WIN_PROBABILITY = 0.58;
const MAX_SPREAD_PCT = 0.08;
const MAX_DATA_AGE_MINUTES = 8;
const BASE_SIGNAL_SCORE_THRESHOLD = 60;
const MIN_ADAPTIVE_TRADES = 12;
const REGIME_TRANSITION_PENALTY = 5;
const FLOW_SHOCK_MIN_CR = 12;
const FLOW_DOMINANCE_RATIO = 2.5;
const FLOW_OVERRIDE_SCORE_RELAX = 6;
const CONTINUATION_SCORE_RELAX = 8;

const parseRiskRewardRatio = (riskRewardText) => {
  if (!riskRewardText || typeof riskRewardText !== 'string') return 0;
  const parts = riskRewardText.split(':');
  if (parts.length !== 2) return 0;
  const ratio = Number(parts[1]);
  return Number.isFinite(ratio) ? ratio : 0;
};

const getSpreadPct = (side) => {
  if (!side) return Infinity;
  const bid = Number(side.bid || 0);
  const ask = Number(side.ask || 0);
  const ltp = Number(side.ltp || 0);
  if (ask <= 0 || bid <= 0 || ask < bid) return Infinity;
  return (ask - bid) / Math.max(ltp, 1);
};

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

const getEnhancedRegimeMultiplier = ({ regime, gammaBias, indiaVix }) => {
  const r = String(regime || '').toUpperCase();
  let multiplier = 1;
  if (gammaBias === 'SHORT_GAMMA') multiplier *= 1.2;
  if (gammaBias === 'LONG_GAMMA') multiplier *= 0.75;
  const vix = Number(indiaVix);
  if (Number.isFinite(vix) && vix > 22) multiplier *= 0.7;
  if (Number.isFinite(vix) && vix < 14) multiplier *= 1.1;
  if (r === 'LOW_MOMENTUM_RANGE') multiplier *= 0.6;
  return Number(multiplier.toFixed(4));
};

const computeInstitutionalEdgeMetrics = ({
  confidence = 0,
  rr = 0,
  modelProbability = null,
  adaptiveMultiplier = 1,
  regime = 'BALANCED',
}) => {
  const conf = clamp(Number(confidence || 0) / 100, 0, 1);
  const model = Number(modelProbability);
  let win = Number.isFinite(model) ? conf * 0.65 + model * 0.35 : conf;
  const adap = Number(adaptiveMultiplier);
  if (Number.isFinite(adap)) {
    win += (adap - 1) * 0.08;
  }
  const regimeAdj =
    regime === 'TREND_DAY_UP' || regime === 'TREND_DAY_DOWN'
      ? 0.04
      : regime === 'LOW_MOMENTUM_RANGE'
        ? -0.06
        : regime === 'RANGEBOUND_AFTER_GAP'
          ? -0.1
          : 0;
  win = clamp(win + regimeAdj, 0.35, 0.9);
  const loss = 1 - win;
  const rrNum = Math.max(0, Number(rr || 0));
  const expectedValue = rrNum > 0 ? win * rrNum - loss : -1;
  const kellyRaw = rrNum > 0 ? ((win * rrNum) - loss) / rrNum : 0;
  const kellyFraction = clamp(kellyRaw, 0, 0.35);
  return {
    winProbability: Number(win.toFixed(4)),
    lossProbability: Number(loss.toFixed(4)),
    expectedValue: Number(expectedValue.toFixed(4)),
    kellyFraction: Number(kellyFraction.toFixed(4)),
  };
};


export const calculateInstitutionalRiskPercent = ({
  baseRiskPercent = BASE_RISK_PERCENT,
  regimeMultiplier = 1,
  adaptiveMultiplier = 1,
  confidence,
  kellyFraction,
  rollingSharpe = 1,
}) => {
  const confidenceWeight = 0.6 + (Number(confidence || 0) / 100) * 0.6;
  const sharpe = Number(rollingSharpe);
  const sharpeAdjustment =
    sharpe < 0.3 ? 0.5 :
    sharpe < 0.7 ? 0.75 :
    sharpe > 1.5 ? 1.2 :
    1;
  const kellyAdjustment = 0.5 + (Number(kellyFraction || 0) * 1.5);
  let finalRisk =
    Number(baseRiskPercent || BASE_RISK_PERCENT) *
    Number(regimeMultiplier || 1) *
    Number(adaptiveMultiplier || 1) *
    confidenceWeight *
    sharpeAdjustment *
    kellyAdjustment;
  finalRisk = Math.max(0.5, Math.min(3, finalRisk));
  return Number(finalRisk.toFixed(2));
};

export const calculateDeltaExposure = ({
  spot,
  strike,
  daysToExpiry,
  iv,
  lots,
  type,
}) => {
  const S = Number(spot);
  const K = Number(strike);
  const T = Math.max(1 / 365, Number(daysToExpiry || 0) / 365);
  const r = 0.06;
  const sigma = Math.max(0.01, Number(iv || 0) / 100);
  const normalizedType = String(type || '').toLowerCase();
  const deltaType = (normalizedType === 'call' || normalizedType === 'ce') ? 'call' : 'put';
  const delta = calculateDelta(S, K, T, r, sigma, deltaType);
  const notionalExposure = delta * Number(lots || 0) * NIFTY_LOT_SIZE * S;
  return {
    delta: Number(delta.toFixed(4)),
    notionalExposure: Number(notionalExposure.toFixed(2)),
  };
};

export const calculateGammaRiskMultiplier = ({
  spot,
  strike,
  daysToExpiry,
  iv,
}) => {
  const S = Number(spot);
  const K = Number(strike);
  const T = Math.max(1 / 365, Number(daysToExpiry || 0) / 365);
  const r = 0.06;
  const sigma = Math.max(0.01, Number(iv || 0) / 100);
  const gamma = calculateGamma(S, K, T, r, sigma);
  if (gamma > 0.02) return 0.7;
  if (gamma < 0.005) return 1.1;
  return 1;
};

export const calculateSharpe = (returns) => {
  const values = Array.isArray(returns) ? returns.map((v) => Number(v)).filter((v) => Number.isFinite(v)) : [];
  if (values.length < 5) return 0;
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.map((r) => Math.pow(r - mean, 2)).reduce((a, b) => a + b, 0) / values.length;
  const std = Math.sqrt(variance);
  if (std === 0) return 0;
  return Number((mean / std).toFixed(4));
};

export const calculateSharpeTracking = (trades = []) => {
  const rows = Array.isArray(trades) ? trades : [];
  const returns = rows
    .map((t) => Number(t?.pnlPercent ?? t?.returnPct ?? t?.return))
    .filter((v) => Number.isFinite(v));
  const rolling30 = returns.slice(-30);
  const byRegime = {};
  rows.forEach((t) => {
    const regime = String(t?.regime || t?.marketRegime || 'UNKNOWN');
    const r = Number(t?.pnlPercent ?? t?.returnPct ?? t?.return);
    if (!Number.isFinite(r)) return;
    byRegime[regime] = byRegime[regime] || [];
    byRegime[regime].push(r);
  });
  const regimeSharpe = Object.fromEntries(
    Object.entries(byRegime).map(([k, vals]) => [k, calculateSharpe(vals)])
  );
  return {
    overallSharpe: calculateSharpe(returns),
    rolling30Sharpe: calculateSharpe(rolling30),
    regimeSharpe,
  };
};

const toIvBucket = (ivPercentile) => {
  const iv = Number(ivPercentile);
  if (!Number.isFinite(iv)) return 'UNKNOWN';
  if (iv < 35) return 'LOW';
  if (iv > 70) return 'HIGH';
  return 'MID';
};

const getTopReasons = (reasons = [], limit = 3) =>
  reasons
    .map((r) => String(r || '').trim())
    .filter(Boolean)
    .slice(0, limit);

const getAdaptiveBucketDetails = (bucketMap, key) => {
  if (!bucketMap || typeof bucketMap !== 'object') return null;
  const row = bucketMap[key];
  if (!row) return null;
  const totalTrades = Number(row.totalTrades || 0);
  if (totalTrades < MIN_ADAPTIVE_TRADES) return null;
  const m = Number(row.adaptiveMultiplier);
  return {
    key,
    totalTrades,
    multiplier: Number.isFinite(m) ? m : 1,
    tradeBlock: !!row.tradeBlock,
    blockReason: row.blockReason || null,
    winRate: Number(row.winRate || 0),
    expectancy: Number(row.expectancy || 0),
  };
};

const getAdaptiveSettings = (adaptiveProfile, direction, context) => {
  const empty = {
    multiplier: 1,
    threshold: BASE_SIGNAL_SCORE_THRESHOLD,
    bucket: 'NEUTRAL',
    blocked: false,
    reason: null,
  };
  if (!adaptiveProfile || typeof adaptiveProfile !== 'object') return empty;

  const sideProfile = direction === 'BULLISH'
    ? adaptiveProfile.BUY_CE
    : direction === 'BEARISH'
      ? adaptiveProfile.BUY_PE
      : null;
  const allProfile = adaptiveProfile.ALL;
  if (!sideProfile || !allProfile) return empty;

  const baseMultiplier = Number(sideProfile?.overall?.adaptiveMultiplier);
  let blend = Number.isFinite(baseMultiplier) ? baseMultiplier : 1;
  let used = 1;

  const blockers = [];
  const byRegime = getAdaptiveBucketDetails(sideProfile.byRegime, context.marketRegime || 'UNKNOWN');
  if (byRegime != null) {
    blend += byRegime.multiplier;
    used += 1;
    if (byRegime.tradeBlock) blockers.push(`Regime=${byRegime.key}`);
  }
  const byFlow = getAdaptiveBucketDetails(sideProfile.byFlowBias, context.flowBias || 'UNKNOWN');
  if (byFlow != null) {
    blend += byFlow.multiplier;
    used += 1;
    if (byFlow.tradeBlock) blockers.push(`Flow=${byFlow.key}`);
  }
  const byIv = getAdaptiveBucketDetails(sideProfile.byIvBucket, context.ivBucket || 'UNKNOWN');
  if (byIv != null) {
    blend += byIv.multiplier;
    used += 1;
    if (byIv.tradeBlock) blockers.push(`IV=${byIv.key}`);
  }

  const avgMultiplier = clamp(blend / used, 0.82, 1.18);
  let threshold = BASE_SIGNAL_SCORE_THRESHOLD;
  if (avgMultiplier >= 1.05) threshold = 57;
  if (avgMultiplier <= 0.95) threshold = 63;

  const bucket = avgMultiplier >= 1.05 ? 'BOOST' : avgMultiplier <= 0.95 ? 'REDUCE' : 'NEUTRAL';
  const sideBlocked = !!sideProfile?.overall?.tradeBlock;
  if (sideBlocked) blockers.push('Overall');
  const blocked = blockers.length > 0;
  return {
    multiplier: Number(avgMultiplier.toFixed(3)),
    threshold,
    bucket,
    blocked,
    reason: blocked ? `Adaptive guard blocked this setup (${blockers.join(', ')})` : null,
  };
};

const getModelLearningConfig = (adaptiveProfile) => {
  const model = adaptiveProfile?.MODEL;
  if (!model || !model.gatePassed || !model.enabled) return null;
  return model;
};

const modelConfidenceBucket = (score) => {
  const c = Number(score);
  if (!Number.isFinite(c)) return 'UNKNOWN';
  if (c >= 80) return 'HIGH';
  if (c >= 60) return 'MID';
  return 'LOW';
};

const modelPredictProbability = (modelLearning, row) => {
  if (!modelLearning?.model) return 0.5;
  const base = Number(modelLearning.model.baseLogit || 0);
  const featureKeys = ['SignalType', 'MarketRegime', 'FlowBias', 'IVBucket', 'Strength', 'ConfidenceBucket'];
  let logit = base;
  for (const key of featureKeys) {
    const val = String(row?.[key] || 'UNKNOWN');
    const effect = Number(modelLearning.model?.effects?.[key]?.[val]?.effect || 0);
    logit += Number.isFinite(effect) ? effect : 0;
  }
  return 1 / (1 + Math.exp(-logit));
};

const getIstMarketContext = () => {
  const nowIst = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' }));
  const day = nowIst.getDay(); // 0=Sun
  const minutes = nowIst.getHours() * 60 + nowIst.getMinutes();
  const open = 9 * 60 + 15;
  const close = 15 * 60 + 30;
  const avoidStart = 12 * 60;
  const avoidEnd = 13 * 60 + 30;

  if (day === 0 || day === 6) {
    return { allow: false, reason: 'Market closed (weekend)', nowIst: nowIst.toISOString() };
  }
  if (minutes < open || minutes > close) {
    return { allow: false, reason: 'Outside market hours (IST)', nowIst: nowIst.toISOString() };
  }
  if (minutes >= avoidStart && minutes <= avoidEnd) {
    return { allow: false, reason: 'Midday chop window (12:00-13:30 IST)', nowIst: nowIst.toISOString() };
  }
  return { allow: true, reason: null, nowIst: nowIst.toISOString() };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 1ï¸âƒ£ NET PREMIUM FLOW CALCULATOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const calculateNetPremiumFlow = (optionChain) => {
  if (!optionChain || optionChain.length === 0) return 0;
  let bullishMoney = 0;
  let bearishMoney = 0;
  optionChain.forEach(row => {
    if (row.call.oiChange > 0 && row.call.change > 0)
      bullishMoney += row.call.oiChange * row.call.ltp * NIFTY_LOT_SIZE;
    if (row.put.oiChange > 0 && row.put.change > 0)
      bearishMoney += row.put.oiChange * row.put.ltp * NIFTY_LOT_SIZE;
  });
  return bullishMoney - bearishMoney;
};

export const calculateDirectionalPressure = (optionChain) => {
  if (!optionChain || optionChain.length === 0) {
    return { bullishPressure: 0, bearishPressure: 0 };
  }

  let callWriting = 0;
  let putBuying = 0;
  let callBuying = 0;
  let putWriting = 0;

  optionChain.forEach((row) => {
    if (row.call.oiChange > 0 && row.call.change < 0) {
      callWriting += row.call.oiChange * row.call.ltp * NIFTY_LOT_SIZE;
    }
    if (row.put.oiChange > 0 && row.put.change > 0) {
      putBuying += row.put.oiChange * row.put.ltp * NIFTY_LOT_SIZE;
    }
    if (row.call.oiChange > 0 && row.call.change > 0) {
      callBuying += row.call.oiChange * row.call.ltp * NIFTY_LOT_SIZE;
    }
    if (row.put.oiChange > 0 && row.put.change < 0) {
      putWriting += row.put.oiChange * row.put.ltp * NIFTY_LOT_SIZE;
    }
  });

  return {
    bullishPressure: callBuying + putWriting,
    bearishPressure: callWriting + putBuying,
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 2ï¸âƒ£ GAMMA EXPOSURE CALCULATOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const calculateGammaExposure = (optionChain, spotPrice) => {
  if (!optionChain || optionChain.length === 0 || !spotPrice)
    return { callGEX: 0, putGEX: 0, netGEX: 0, bias: 'NEUTRAL' };

  // â”€â”€ DYNAMIC: scale decay by current ATM IV â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  // Low IV (10) â†’ strikes close to ATM matter more â†’ tighter decay (40)
  // High IV (22) â†’ wider strikes are still relevant   â†’ looser decay (88)
  const atmRow    = optionChain.reduce((best, curr) =>
    Math.abs(curr.strike - spotPrice) < Math.abs(best.strike - spotPrice) ? curr : best
  );
  const atmIV      = ((atmRow?.call?.iv || 0) + (atmRow?.put?.iv || 0)) / 2 || 14;
  const decayFactor = Math.max(30, Math.min(120, atmIV * 4)); // IV=14â†’56, IV=20â†’80

  let callGEX = 0, putGEX = 0;
  optionChain.forEach(row => {
    const gammaWeight = 1 / (1 + Math.abs(row.strike - spotPrice) / decayFactor);
    callGEX += row.call.oi * gammaWeight;
    putGEX  += row.put.oi  * gammaWeight;
  });
  const netGEX = putGEX - callGEX;

  // â”€â”€ DYNAMIC: GEX threshold scales with total chain OI â”€â”€â”€
  const totalOI     = optionChain.reduce((s, r) => s + r.call.oi + r.put.oi, 0);
  const gexThreshold = Math.max(50000, totalOI * 0.005); // 0.5% of total chain OI

  return {
    callGEX:      Math.round(callGEX),
    putGEX:       Math.round(putGEX),
    netGEX:       Math.round(netGEX),
    atmIV:        Math.round(atmIV * 10) / 10,
    decayFactor:  Math.round(decayFactor),
    gexThreshold: Math.round(gexThreshold),
    bias: netGEX >  gexThreshold ? 'BULLISH_SUPPORT' :
          netGEX < -gexThreshold ? 'BEARISH_RESISTANCE' : 'NEUTRAL'
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 3ï¸âƒ£ GAMMA SQUEEZE DETECTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const detectGammaSqueeze = (optionChain, spotPrice) => {
  if (!optionChain || optionChain.length === 0 || !spotPrice) return null;

  // â”€â”€ DYNAMIC: threshold = 60% of the highest OI strike â”€â”€â”€
  // Avoids false signals on low-OI days and missed signals on busy days
  const maxCallOI      = Math.max(...optionChain.map(r => r.call.oi));
  const maxPutOI       = Math.max(...optionChain.map(r => r.put.oi));
  const callThreshold  = Math.max(100000, maxCallOI * 0.6);
  const putThreshold   = Math.max(100000, maxPutOI  * 0.6);

  let squeeze = null;
  optionChain
    .filter(row => Math.abs(row.strike - spotPrice) <= 150)
    .forEach(row => {
      const callRatio = row.call.oi > 0 ? row.call.volume / row.call.oi : 0;
      const putRatio  = row.put.oi  > 0 ? row.put.volume  / row.put.oi  : 0;
      if (row.call.oi > callThreshold && callRatio > 0.8 && row.call.change > 3)
        squeeze = { type: 'UPSIDE_GAMMA_SQUEEZE',   strike: row.strike, strength: 'HIGH',
                    message: 'ðŸ”¥ Upside gamma squeeze detected - Explosive upside potential' };
      if (row.put.oi  > putThreshold  && putRatio  > 0.8 && row.put.change  > 3)
        squeeze = { type: 'DOWNSIDE_GAMMA_SQUEEZE', strike: row.strike, strength: 'HIGH',
                    message: 'ðŸ”¥ Downside gamma squeeze detected - Sharp fall potential' };
    });
  return squeeze;
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 4ï¸âƒ£ RANGE TRAP DETECTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const detectRangeTrap = (spotPrice, walls, pcr) => {
  if (!spotPrice || !walls || !pcr) return { trap: false };
  const callWallStrike = walls.resistance?.[0]?.strike || spotPrice + 1000;
  const putWallStrike  = walls.support?.[0]?.strike    || spotPrice - 1000;

  // â”€â”€ DYNAMIC: range width as % of spot, not fixed 300 pts â”€
  // 300 pts at 22000 = 1.36%, at 25500 = 1.17%, at 30000 = 1.0%
  // Use 1.2% consistently regardless of Nifty level
  const rangeWidth   = callWallStrike - putWallStrike;
  const rangePercent = rangeWidth / spotPrice;
  const inRange      = spotPrice > putWallStrike &&
                       spotPrice < callWallStrike &&
                       rangePercent < 0.012;          // 1.2% = sideways

  const neutralPCR = pcr.oiRatio > 0.9 && pcr.oiRatio < 1.1;
  if (inRange && neutralPCR)
    return {
      trap:   true,
      reason: `âš ï¸ Range-bound market (${rangeWidth} pts / ${(rangePercent*100).toFixed(1)}%). Avoid option buying.`,
      range:  `${putWallStrike} - ${callWallStrike}`
    };
  return { trap: false };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 5ï¸âƒ£ VOLATILITY EXPANSION DETECTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const detectVolExpansion = (currentATM, previousATM) => {
  if (!currentATM || !previousATM) return null;
  const ivChange    = currentATM.call.iv  - previousATM.call.iv;
  const priceChange = currentATM.call.ltp - previousATM.call.ltp;
  if (ivChange > 1 && priceChange > 0) return { expansion: true, direction: 'UPSIDE',   ivChange: ivChange.toFixed(2), message: 'ðŸ“ˆ IV expanding with price - Strong upside' };
  if (ivChange > 1 && priceChange < 0) return { expansion: true, direction: 'DOWNSIDE', ivChange: ivChange.toFixed(2), message: 'ðŸ“‰ IV expanding with fall - Strong downside' };
  return { expansion: false };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 6ï¸âƒ£ FLOW ACCELERATION DETECTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const detectFlowAcceleration = (currentData, previousData) => {
  if (!currentData || !previousData || previousData.length === 0)
    return { strongMomentum: false, acceleration: 0 };
  const prevMap = new Map(previousData.map(r => [r.strike, r]));
  let acceleration = 0;
  currentData.forEach(row => {
    const prev = prevMap.get(row.strike);
    if (!prev) return;
    acceleration += Math.abs(row.call.oiChange - prev.call.oiChange)
                  + Math.abs(row.put.oiChange  - prev.put.oiChange);
  });
  return {
    strongMomentum: acceleration > 100000,
    acceleration: Math.round(acceleration),
    message: acceleration > 100000 ? 'âš¡ Strong institutional momentum detected' : 'Normal flow'
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 7ï¸âƒ£ BEST STRIKE SELECTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const selectBestStrike = (optionChain, spotPrice, direction, conviction) => {
  if (!optionChain || optionChain.length === 0 || !spotPrice) return null;
  const sorted   = [...optionChain].sort((a, b) => Math.abs(a.strike - spotPrice) - Math.abs(b.strike - spotPrice));
  const atmIndex = sorted.findIndex(row => Math.abs(row.strike - spotPrice) < 25);
  if (atmIndex === -1) return sorted[0];
  let targetIndex = atmIndex;
  if (conviction === 'STRONG_TREND') {
    if (direction === 'BULLISH') targetIndex = Math.max(0, atmIndex - 1);
    if (direction === 'BEARISH') targetIndex = Math.min(sorted.length - 1, atmIndex + 1);
  }

  const start = Math.max(0, targetIndex - 3);
  const end = Math.min(sorted.length - 1, targetIndex + 3);
  const candidates = sorted.slice(start, end + 1);
  const sideKey = direction === 'BULLISH' ? 'call' : 'put';

  const scored = candidates.map((row) => {
    const side = row?.[sideKey] || {};
    const spreadPct = getSpreadPct(side);
    const depth = Number(side.bidQty || 0) + Number(side.askQty || 0);
    const vol = Number(side.volume || 0);
    const distPenalty = Math.abs(Number(row.strike || 0) - spotPrice) / 25;
    const spreadScore = Number.isFinite(spreadPct) ? Math.max(0, 100 - spreadPct * 1000) : 0;
    const depthScore = Math.min(30, Math.log10(Math.max(depth, 1)) * 10);
    const volScore = Math.min(30, Math.log10(Math.max(vol, 1)) * 10);
    const quality = spreadScore + depthScore + volScore - distPenalty * 4;
    return { row, quality };
  });

  scored.sort((a, b) => b.quality - a.quality);
  return scored[0]?.row || sorted[targetIndex] || sorted[atmIndex];
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 8ï¸âƒ£ STOPLOSS & TARGET CALCULATOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const generateTradeLevels = (entryPrice, isGammaSqueeze = false, atmIV = 14, daysToExpiry = 7, indiaVix = null) => {
  if (!entryPrice || entryPrice <= 0) return null;

  // â”€â”€ DYNAMIC: SL and targets scale with IV and DTE â”€â”€â”€â”€â”€â”€â”€â”€
  // High IV    â†’ option swings more â†’ needs wider SL
  // Near expiry â†’ theta decay fast  â†’ needs tighter SL
  // Low DTE    â†’ less time cushion  â†’ tighter targets too
  const ivFactor  = Math.max(0.8, Math.min(1.8, atmIV / 14));   // IV=14â†’1.0, IV=20â†’1.43, IV=10â†’0.8
  const vix = Number(indiaVix);
  const vixFactor = Number.isFinite(vix) && vix > 0
    ? Math.max(0.8, Math.min(1.4, vix / 15))
    : 1;
  const dteFactor = daysToExpiry >= 7
    ? Math.min(1.3, 1 + (daysToExpiry - 7) / 30)                // more DTE = slightly wider
    : Math.max(0.7, daysToExpiry / 7);                           // near expiry = tighter

  if (isGammaSqueeze) {
    const slPct = Math.round((0.20 * ivFactor * vixFactor) * 100) / 100;
    const t1Pct = Math.round((0.60 * ivFactor * dteFactor * vixFactor) * 100) / 100;
    const t2Pct = Math.round((1.50 * ivFactor * dteFactor * vixFactor) * 100) / 100;
    const t3Pct = Math.round((2.20 * ivFactor * dteFactor * vixFactor) * 100) / 100;
    return {
      stoploss:   Math.round(entryPrice * (1 - slPct)),
      target1:    Math.round(entryPrice * (1 + t1Pct)),
      target2:    Math.round(entryPrice * (1 + t2Pct)),
      target3:    Math.round(entryPrice * (1 + t3Pct)),
      riskReward: `1:${(t1Pct / slPct).toFixed(1)}`,
      type:       'GAMMA_SQUEEZE',
      slPct:      Math.round(slPct * 100),
      ivFactor:   ivFactor.toFixed(2),
      vixFactor:  vixFactor.toFixed(2),
      indiaVix: Number.isFinite(vix) ? Number(vix.toFixed(2)) : null,
    };
  }

  const slPct = Math.round((0.30 * ivFactor * vixFactor) * 100) / 100;
  const t1Pct = Math.round((0.40 * ivFactor * dteFactor * vixFactor) * 100) / 100;
  const t2Pct = Math.round((0.80 * ivFactor * dteFactor * vixFactor) * 100) / 100;
  const t3Pct = Math.round((1.20 * ivFactor * dteFactor * vixFactor) * 100) / 100;
  return {
    stoploss:   Math.round(entryPrice * (1 - slPct)),
    target1:    Math.round(entryPrice * (1 + t1Pct)),
    target2:    Math.round(entryPrice * (1 + t2Pct)),
    target3:    Math.round(entryPrice * (1 + t3Pct)),
    riskReward: `1:${(t1Pct / slPct).toFixed(1)}`,
    type:       'STANDARD',
    slPct:      Math.round(slPct * 100),
    ivFactor:   ivFactor.toFixed(2),
    vixFactor:  vixFactor.toFixed(2),
    indiaVix: Number.isFinite(vix) ? Number(vix.toFixed(2)) : null,
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 9ï¸âƒ£ POSITION SIZING CALCULATOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const calculatePositionSize = ({ capital, riskPercent, entryPrice, stoploss }) => {
  if (!capital || !riskPercent || !entryPrice || !stoploss) return null;
  const riskAmount = capital * (riskPercent / 100);
  const riskPerLot = Math.abs(entryPrice - stoploss) * NIFTY_LOT_SIZE;
  if (riskPerLot <= 0) return null;
  const lots = Math.floor(riskAmount / riskPerLot);
  return {
    lots: lots > 0 ? lots : 1,
    totalRisk: lots * riskPerLot,
    marginRequired: lots * entryPrice * NIFTY_LOT_SIZE * 0.2,
    maxLoss: lots * riskPerLot
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// ðŸ”Ÿ WEEKLY EXPIRY FILTER
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const weeklyExpiryFilter = ({ daysToExpiry, gammaSignal, netFlow, totalChainPremium = 0 }) => {
  if (daysToExpiry === undefined || daysToExpiry === null) return { allow: true };

  // â”€â”€ DYNAMIC: flow threshold = 10% of total chain premium â”€
  // Busy day (high OI Ã— LTP): threshold is higher
  // Quiet day: threshold lower â†’ easier to block bad trades
  const dynamicFlowThreshold = totalChainPremium > 0
    ? totalChainPremium * 0.10          // 10% of total chain premium
    : 500000000;                        // fallback â‚¹50Cr if not provided

  if (daysToExpiry <= 2 && !gammaSignal && Math.abs(netFlow) < dynamicFlowThreshold)
    return {
      allow:  false,
      reason: `âš ï¸ ${daysToExpiry} days to expiry. Theta too high. Need â‚¹${(dynamicFlowThreshold/10000000).toFixed(0)}Cr+ flow or gamma squeeze.`
    };
  return { allow: true };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 1ï¸âƒ£1ï¸âƒ£ EXPIRY SELECTION LOGIC
// ivPercentile is now REAL (calculated from CSV ATM IV)
// Scale: atmIV=14 â†’ percentile=50 | atmIV=7 â†’ percentile=25 | atmIV=21 â†’ percentile=75
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const calculateDaysToExpiry = (expiryDate) => {
  if (!expiryDate) return null;
  const exp = new Date(expiryDate);
  if (Number.isNaN(exp.getTime())) return null;
  const now = new Date();
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const end = Date.UTC(exp.getUTCFullYear(), exp.getUTCMonth(), exp.getUTCDate());
  return Math.max(0, Math.ceil((end - start) / (1000 * 60 * 60 * 24)));
};

export const selectExpiryFromCalendar = (expiries = [], ivPercentile = 50) => {
  const sorted = (Array.isArray(expiries) ? expiries : [])
    .filter((e) => !!e?.ExpiryDate)
    .slice()
    .sort((a, b) => String(a.ExpiryDate).localeCompare(String(b.ExpiryDate)));
  const nearest = sorted[0] || null;
  const second = sorted[1] || null;
  if (!nearest) {
    return {
      expiryDate: null,
      isMonthly: 0,
      daysToExpiry: null,
      reason: 'No expiry calendar available',
    };
  }
  const dteNearest = calculateDaysToExpiry(nearest.ExpiryDate);
  if (dteNearest !== null && dteNearest <= 2 && second) {
    return {
      expiryDate: second.ExpiryDate,
      isMonthly: Number(second.IsMonthly ? 1 : 0),
      daysToExpiry: calculateDaysToExpiry(second.ExpiryDate),
      reason: `Nearest expiry has ${dteNearest} DTE, rollover to next expiry`,
    };
  }
  if (Number(ivPercentile) > 80 && second) {
    return {
      expiryDate: second.ExpiryDate,
      isMonthly: Number(second.IsMonthly ? 1 : 0),
      daysToExpiry: calculateDaysToExpiry(second.ExpiryDate),
      reason: 'High IV percentile, selecting second expiry for stability',
    };
  }
  return {
    expiryDate: nearest.ExpiryDate,
    isMonthly: Number(nearest.IsMonthly ? 1 : 0),
    daysToExpiry: dteNearest,
    reason: 'Nearest expiry selected',
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 1ï¸âƒ£2ï¸âƒ£ INSTITUTIONAL SCORE ENGINE
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const generateInstitutionalScore = ({
  pcr = { oiRatio: 1 },
  smartBias,
  gamma = { netGEX: 0 },
  netFlow = 0,
  volExpansion,
  acceleration,
  direction   // must be 'BULLISH' or 'BEARISH'
}) => {
  let score = 0;
  const factors = [];

  // Guard: direction must be BULLISH or BEARISH
  if (direction !== 'BULLISH' && direction !== 'BEARISH') {
    return { institutionalScore: 0, strength: 'LOW_CONVICTION', factors: [] };
  }

  // 1. PCR (20 pts)
  if      (direction === 'BULLISH' && pcr.oiRatio > 1.2) { score += 20; factors.push('PCR > 1.2 (Bullish)'); }
  else if (direction === 'BEARISH' && pcr.oiRatio < 0.8) { score += 20; factors.push('PCR < 0.8 (Bearish)'); }
  else if (direction === 'BULLISH' && pcr.oiRatio > 1.0) { score += 10; factors.push('PCR > 1.0 (Mild Bullish)'); }
  else if (direction === 'BEARISH' && pcr.oiRatio < 1.0) { score += 10; factors.push('PCR < 1.0 (Mild Bearish)'); }

  // 2. Smart Bias (20 pts)
  if (smartBias === direction) { score += 20; factors.push(`Smart Money ${direction}`); }

  // 3. Gamma (15 pts)
  if      (direction === 'BULLISH' && gamma.netGEX > 0) { score += 15; factors.push('Positive Gamma (Support)'); }
  else if (direction === 'BEARISH' && gamma.netGEX < 0) { score += 15; factors.push('Negative Gamma (Resistance)'); }

  // 4. Net Flow (15 pts)
  if      (direction === 'BULLISH' && netFlow > 0) { score += 15; factors.push('Positive Premium Flow'); }
  else if (direction === 'BEARISH' && netFlow < 0) { score += 15; factors.push('Negative Premium Flow'); }

  // 5. Vol Expansion (15 pts)
  const volDir = direction === 'BULLISH' ? 'UPSIDE' : 'DOWNSIDE';
  if (volExpansion?.expansion && volExpansion.direction === volDir) { score += 15; factors.push('IV Expanding'); }

  // 6. Acceleration (15 pts)
  if (acceleration?.strongMomentum) { score += 15; factors.push('Strong Momentum'); }

  return {
    institutionalScore: score,
    strength: score >= 80 ? 'STRONG_TREND' : score >= 60 ? 'MODERATE_TREND' : score >= 40 ? 'WEAK_TREND' : 'LOW_CONVICTION',
    factors
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// ðŸ” SILENT ACCUMULATION DETECTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const detectSilentAccumulation = (optionChain, previousData, spotPrice) => {
  if (!optionChain || !previousData || previousData.length === 0) return { detected: false };
  const prevMap = new Map(previousData.map(r => [r.strike, r]));

  // â”€â”€ DYNAMIC: threshold = 1% of total put OI in chain â”€â”€â”€â”€
  const totalPutOI   = optionChain.reduce((s, r) => s + r.put.oi, 0);
  const threshold    = Math.max(30000, totalPutOI * 0.01); // 1% of total put OI

  let accumulationScore = 0;
  optionChain.forEach(row => {
    const prev = prevMap.get(row.strike);
    if (!prev) return;
    const oiIncrease  = row.put.oi  - prev.put.oi;
    const priceChange = row.put.ltp - prev.put.ltp;
    const ivChange    = row.put.iv  - prev.put.iv;
    // Classic silent hedge: OI rising, price not rising, IV stable/rising
    if (oiIncrease > 0 && priceChange <= 0 && ivChange >= 0)
      accumulationScore += oiIncrease;
  });

  return {
    detected:          accumulationScore > threshold,
    accumulationScore: Math.round(accumulationScore),
    threshold:         Math.round(threshold),
    type:              'SILENT_PUT_ACCUMULATION',
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// âš ï¸ OVERNIGHT GAP RISK DETECTOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export const detectGapRisk = ({ silentAccumulation, gamma, netFlow, acceleration, gexThreshold = 50000 }) => {
  let riskScore = 0;
  if (silentAccumulation?.detected)              riskScore += 30;
  if (gamma?.netGEX < -gexThreshold)             riskScore += 25;  // dynamic threshold
  if (netFlow < 0)                               riskScore += 20;
  if (acceleration?.strongMomentum)              riskScore += 25;
  return {
    gapRiskScore: riskScore,
    probability:  riskScore >= 70 ? 'HIGH' : riskScore >= 40 ? 'MEDIUM' : 'LOW'
  };
};

// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// 1ï¸âƒ£3ï¸âƒ£ MASTER SIGNAL GENERATOR
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export function calculateStructuralMovePressure({
  spotNow,
  spot1mAgo,
  spot3mAgo,
  spot5mAgo,
  intradayHigh,
  intradayLow,
}) {
  if (!spotNow || !spot1mAgo || !spot3mAgo) {
    return {
      structuralMoveScore: 0,
      acceleration: 0,
      rangeExpansion: 0,
      institutionalPressure: false,
    };
  }

  const velocity1 = spotNow - spot1mAgo;
  const velocity2 = spot1mAgo - spot3mAgo;
  const acceleration = velocity1 - velocity2;
  const accelerationScore = Math.min(40, Math.abs(acceleration) * 1.2);

  let rangeExpansion = 0;
  if (intradayHigh && intradayLow) {
    const range = intradayHigh - intradayLow;
    rangeExpansion = Math.min(30, range * 0.15);
  }

  const momentum = Math.abs(spotNow - spot3mAgo);
  const momentumScore = Math.min(30, momentum * 0.25);

  const structuralMoveScore =
    accelerationScore * 0.45 +
    rangeExpansion * 0.30 +
    momentumScore * 0.25;

  return {
    structuralMoveScore,
    acceleration,
    rangeExpansion,
    institutionalPressure: structuralMoveScore > 55,
  };
}

export function calculateGammaPressure({
  spotPrice,
  optionChain,
}) {
  if (!optionChain || optionChain.length === 0) {
    return {
      gammaPressureScore: 0,
      nearestWallDistance: null,
      oiImbalance: 0,
    };
  }

  let maxCallOI = 0;
  let maxPutOI = 0;
  let callStrike = null;
  let putStrike = null;

  for (const row of optionChain) {
    const callOI = Number(row?.call?.oi || 0);
    const putOI = Number(row?.put?.oi || 0);

    if (callOI > maxCallOI) {
      maxCallOI = callOI;
      callStrike = row.strike;
    }

    if (putOI > maxPutOI) {
      maxPutOI = putOI;
      putStrike = row.strike;
    }
  }

  const callDistance =
    callStrike !== null
      ? Math.abs(spotPrice - callStrike)
      : 9999;

  const putDistance =
    putStrike !== null
      ? Math.abs(spotPrice - putStrike)
      : 9999;

  const nearestWallDistance = Math.min(callDistance, putDistance);
  const oiImbalance =
    (maxCallOI - maxPutOI) /
    Math.max(1, maxCallOI + maxPutOI);

  let gammaPressureScore = 0;
  if (nearestWallDistance < 100) gammaPressureScore += 25;
  if (nearestWallDistance < 50) gammaPressureScore += 20;
  gammaPressureScore += Math.abs(oiImbalance) * 35;
  gammaPressureScore = Math.min(60, gammaPressureScore);

  return {
    gammaPressureScore,
    nearestWallDistance,
    oiImbalance,
  };
}

export const generateNiftyOptionSignal = ({
  optionChain,
  previousData,
  spotPrice,
  pcr,
  walls,
  ivPercentile = 50,
  daysToExpiry = 30,
  expiryDate = null,
  isMonthly = 0,
  expiryCalendar = [],
  capital = 500000,
  riskPercent = 2,
  snapshotCount = 0,
  dataAgeMinutes = null,
  dayRegime = null,
  adaptiveProfile = null,
  riskGuard = null,
  regimeTransition = null,
  indiaVix = null,
  prevIndiaVix = null,
  rollingSharpe = 1,
  performanceStats = null,
  currentOpenPosition = null,
  context = null,
}) => {
  const BASE_CAPITAL = 50000;
  const BASE_RISK_PERCENT = 1.5;
  const defaultStructuralMove = {
    structuralMoveScore: 0,
    acceleration: 0,
    rangeExpansion: 0,
    institutionalPressure: false,
  };
  const defaultGammaPressure = {
    gammaPressureScore: 0,
    nearestWallDistance: null,
    oiImbalance: 0,
  };
  // ---- SAFE RADAR WRAPPER ----
  let expansionRadar = {
    downsideProbability: 0,
    upsideProbability: 0,
    volatilityProbability: 0,
    dominanceRatio: 1,
  };
  let structuralMove = { ...defaultStructuralMove };
  let gammaPressure = { ...defaultGammaPressure };
  let blendedStructuralMoveScore = 0;
  const withRadar = (payload) => ({
    ...payload,
    structuralMoveScore: Number(blendedStructuralMoveScore || 0),
    structuralAcceleration: Number(structuralMove.acceleration || 0),
    rangeExpansion: Number(structuralMove.rangeExpansion || 0),
    gammaPressureScore: Number(gammaPressure.gammaPressureScore || 0),
    nearestGammaWall:
      gammaPressure.nearestWallDistance == null ? null : Number(gammaPressure.nearestWallDistance),
    oiImbalance: Number(gammaPressure.oiImbalance || 0),
    expansionRadar: {
      ...expansionRadar,
      structuralMoveScore: Number(blendedStructuralMoveScore || 0),
      acceleration: Number(structuralMove.acceleration || 0),
      rangeExpansion: Number(structuralMove.rangeExpansion || 0),
      gammaPressure: Number(gammaPressure.gammaPressureScore || 0),
    },
  });
  const refreshExpansionRadar = ({
    gamma,
    netFlow,
    pressureNow,
    acceleration,
    silentAccumulation,
    volExpansion,
  }) => {
    try {
      expansionRadar = calculateMarketExpansionRadar({
        gamma: gamma || {},
        netFlow: netFlow || 0,
        pressureNow: pressureNow || {},
        acceleration: acceleration || {},
        silentAccumulation: silentAccumulation || {},
        volExpansion: volExpansion || {},
        indiaVix: indiaVix || 0,
        prevIndiaVix: prevIndiaVix || 0,
        gexThreshold: gamma?.gexThreshold || 0,
      });
    } catch (err) {
      console.error('Expansion Radar Error:', err);
    }
  };
  if (!optionChain?.length || !spotPrice) {
    return withRadar({ signal: 'NO_TRADE', reason: 'Insufficient data', confidence: 0 });
  }
  if (currentOpenPosition) {
    return withRadar({ signal: 'HOLD_EXISTING_POSITION' });
  }
  const fixedCapital = BASE_CAPITAL;
  const resolvedDaysToExpiry = Number.isFinite(Number(daysToExpiry))
    ? Number(daysToExpiry)
    : (calculateDaysToExpiry(expiryDate) ?? 30);
  const resolvedIsMonthly = Number(isMonthly ? 1 : 0);

  const netFlow = calculateNetPremiumFlow(optionChain);
  const prevNetFlow = previousData?.length ? calculateNetPremiumFlow(previousData) : null;
  const pressureNow = calculateDirectionalPressure(optionChain);
  const pressurePrev = previousData?.length ? calculateDirectionalPressure(previousData) : null;
  const flowShockCr = {
    netDeltaCr: prevNetFlow == null ? 0 : Number(((netFlow - prevNetFlow) / 10000000).toFixed(2)),
    bearishDeltaCr: pressurePrev
      ? Number(((pressureNow.bearishPressure - pressurePrev.bearishPressure) / 10000000).toFixed(2))
      : 0,
    bullishDeltaCr: pressurePrev
      ? Number(((pressureNow.bullishPressure - pressurePrev.bullishPressure) / 10000000).toFixed(2))
      : 0,
    bearishPressureCr: Number((pressureNow.bearishPressure / 10000000).toFixed(2)),
    bullishPressureCr: Number((pressureNow.bullishPressure / 10000000).toFixed(2)),
  };
  const gamma = calculateGammaExposure(optionChain, spotPrice);
  const totalChainPremium = optionChain.reduce(
    (s, r) => s + (r.call.oi * r.call.ltp + r.put.oi * r.put.ltp) * NIFTY_LOT_SIZE,
    0
  );

  const gammaSqueeze = detectGammaSqueeze(optionChain, spotPrice);
  const rangeTrap = detectRangeTrap(spotPrice, walls, pcr);
  const acceleration = previousData ? detectFlowAcceleration(optionChain, previousData) : null;
  const silentAccumulation = detectSilentAccumulation(optionChain, previousData, spotPrice);
  const gapRiskGEXThreshold = gamma.gexThreshold || 50000;
  const gapRisk = detectGapRisk({
    silentAccumulation,
    gamma,
    netFlow,
    acceleration,
    gexThreshold: gapRiskGEXThreshold,
  });
  refreshExpansionRadar({
    gamma,
    netFlow,
    pressureNow,
    acceleration,
    silentAccumulation,
    volExpansion: null,
  });

  const weeklyFilter = weeklyExpiryFilter({
    daysToExpiry: resolvedDaysToExpiry,
    gammaSignal: gammaSqueeze,
    netFlow,
    totalChainPremium,
  });
  const marketContext = getIstMarketContext();
  if (!Array.isArray(context?.spotHistory) || context.spotHistory.length < 6) {
    structuralMove = { ...defaultStructuralMove };
  } else {
    structuralMove = calculateStructuralMovePressure({
      spotNow: Number(spotPrice) || 0,
      spot1mAgo: Number(context?.spotHistory?.[1]) || 0,
      spot3mAgo: Number(context?.spotHistory?.[3]) || 0,
      spot5mAgo: Number(context?.spotHistory?.[5]) || 0,
      intradayHigh: Number(context?.intradayHigh) || 0,
      intradayLow: Number(context?.intradayLow) || 0,
    });
  }
  gammaPressure = calculateGammaPressure({
    spotPrice: Number(spotPrice) || 0,
    optionChain:
      Array.isArray(context?.optionChain) && context.optionChain.length > 0
        ? context.optionChain
        : optionChain,
  });
  blendedStructuralMoveScore = Number(
    (
      Number(structuralMove.structuralMoveScore || 0) * 0.75 +
      Number(gammaPressure.gammaPressureScore || 0) * 0.25
    ).toFixed(2)
  );
  console.log('Structural move pressure:', structuralMove);
  console.log('Gamma pressure:', gammaPressure);

  const atmRow = optionChain.reduce((best, curr) =>
    Math.abs(curr.strike - spotPrice) < Math.abs(best.strike - spotPrice) ? curr : best
  );
  if (!atmRow?.call || !atmRow?.put) {
    return withRadar({ signal: 'NO_TRADE', reason: 'Invalid ATM data', confidence: 0 });
  }

  let volExpansion = null;
  if (previousData?.length) {
    const prevMap = new Map(previousData.map(r => [r.strike, r]));
    volExpansion = detectVolExpansion(atmRow, prevMap.get(atmRow.strike));
  }
  refreshExpansionRadar({
    gamma,
    netFlow,
    pressureNow,
    acceleration,
    silentAccumulation,
    volExpansion,
  });

  const prevAtmMap = previousData?.length ? new Map(previousData.map(r => [r.strike, r])) : null;
  const prevAtmRow = prevAtmMap?.get(atmRow.strike) || null;
  const bullishMomentumConfirmed = prevAtmRow
    ? (atmRow.call.ltp > prevAtmRow.call.ltp &&
       atmRow.call.volume >= prevAtmRow.call.volume &&
       atmRow.call.change > 0)
    : atmRow.call.change > 0;
  const bearishMomentumConfirmed = prevAtmRow
    ? (atmRow.put.ltp > prevAtmRow.put.ltp &&
       atmRow.put.volume >= prevAtmRow.put.volume &&
       atmRow.put.change > 0)
    : atmRow.put.change > 0;

  if (!marketContext.allow) {
    return withRadar({ signal: 'NO_TRADE', reason: marketContext.reason, confidence: 0, explanations: getTopReasons([marketContext.reason]), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
  }
  if (Number(snapshotCount) < 2) {
    return withRadar({ signal: 'NO_TRADE', reason: 'Waiting for confirmation snapshot', confidence: 0, explanations: getTopReasons(['Need at least 2 snapshots for confirmation']), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
  }
  if (
    dataAgeMinutes !== null &&
    dataAgeMinutes !== undefined &&
    Number(dataAgeMinutes) > MAX_DATA_AGE_MINUTES &&
    Number(blendedStructuralMoveScore || 0) < 60
  ) {
    const staleReason = `Data stale (${Number(dataAgeMinutes).toFixed(1)} min old)`;
    return withRadar({ signal: 'NO_TRADE', reason: staleReason, confidence: 0, explanations: getTopReasons([staleReason]), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
  }
  if (dayRegime?.blockOptionBuying) {
    return withRadar({
      signal: 'NO_TRADE',
      reason: dayRegime.reason || 'Intraday regime not favorable for option buying',
      suggestion: dayRegime.description || 'Wait for breakout and follow-through',
      confidence: 0,
      explanations: getTopReasons([dayRegime.reason, dayRegime.description]),
      netFlow,
      gamma,
      gapRisk,
      silentAccumulation,
      marketContext,
      dayRegime,
    });
  }
  if (riskGuard?.blocked) {
    return withRadar({
      signal: 'NO_TRADE',
      reason: 'Daily risk guard active',
      suggestion: (riskGuard.reasons || []).join(' | ') || 'Risk limits reached for today',
      confidence: 0,
      explanations: getTopReasons([...(riskGuard.reasons || []), 'Risk protection mode is active']),
      netFlow,
      gamma,
      gapRisk,
      silentAccumulation,
      marketContext,
      dayRegime,
      riskGuard,
    });
  }
  if (rangeTrap.trap) {
    return withRadar({ signal: 'NO_TRADE', reason: rangeTrap.reason, range: rangeTrap.range, confidence: 0, explanations: getTopReasons([rangeTrap.reason, `Range: ${rangeTrap.range}`]), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
  }
  if (!weeklyFilter.allow) {
    return withRadar({ signal: 'NO_TRADE', reason: weeklyFilter.reason, confidence: 0, explanations: getTopReasons([weeklyFilter.reason]), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
  }

  const gexThreshold = gamma.gexThreshold || 25000;
  const regimeConfidenceMultiplier = Number.isFinite(Number(dayRegime?.confidenceMultiplier))
    ? Number(dayRegime.confidenceMultiplier)
    : 1;
  const regimeMaxRiskPercent = Number.isFinite(Number(dayRegime?.maxRiskPercent))
    ? Number(dayRegime.maxRiskPercent)
    : 3;
  const regimeReason = dayRegime?.reason || null;
  let structuralBias = 'NEUTRAL';
  if (gamma.netGEX > gexThreshold) structuralBias = 'BULLISH';
  else if (gamma.netGEX < -gexThreshold) structuralBias = 'BEARISH';
  const dealerGammaRegime =
    gamma.netGEX < -gexThreshold ? 'SHORT_GAMMA'
      : gamma.netGEX > gexThreshold ? 'LONG_GAMMA'
        : 'NEUTRAL';

  const callStrength = atmRow.call.oi > 0 ? atmRow.call.oiChange / atmRow.call.oi : 0;
  const putStrength = atmRow.put.oi > 0 ? atmRow.put.oiChange / atmRow.put.oi : 0;
  let institutionalBias = 'NEUTRAL';
  if (callStrength > 0.08) institutionalBias = 'BULLISH';
  if (putStrength > 0.08) institutionalBias = 'BEARISH';
  if (silentAccumulation?.detected && callStrength <= 0.08) institutionalBias = 'BEARISH';

  const flowBias = netFlow > 0 ? 'BULLISH' : netFlow < 0 ? 'BEARISH' : 'NEUTRAL';
  const ivBucket = toIvBucket(ivPercentile);
  const marketRegime = dayRegime?.regime || 'UNKNOWN';
  const smartBias = institutionalBias !== 'NEUTRAL' ? institutionalBias : flowBias;
  const sharedScoreArgs = { pcr, smartBias, gamma, netFlow, volExpansion, acceleration };
  const bullishRaw = generateInstitutionalScore({ ...sharedScoreArgs, direction: 'BULLISH' });
  const bearishRaw = generateInstitutionalScore({ ...sharedScoreArgs, direction: 'BEARISH' });
  const bullishAdaptive = getAdaptiveSettings(adaptiveProfile, 'BULLISH', { flowBias, ivBucket, marketRegime });
  const bearishAdaptive = getAdaptiveSettings(adaptiveProfile, 'BEARISH', { flowBias, ivBucket, marketRegime });
  const bullishScore = {
    ...bullishRaw,
    baseInstitutionalScore: bullishRaw.institutionalScore,
    institutionalScore: Math.round(clamp(bullishRaw.institutionalScore * bullishAdaptive.multiplier, 0, 100)),
    adaptive: bullishAdaptive,
  };
  const bearishScore = {
    ...bearishRaw,
    baseInstitutionalScore: bearishRaw.institutionalScore,
    institutionalScore: Math.round(clamp(bearishRaw.institutionalScore * bearishAdaptive.multiplier, 0, 100)),
    adaptive: bearishAdaptive,
  };
  const modelLearning = getModelLearningConfig(adaptiveProfile);
  const bullishModelProb = modelPredictProbability(modelLearning, {
    SignalType: 'BUY_CE',
    MarketRegime: marketRegime,
    FlowBias: flowBias,
    IVBucket: ivBucket,
    Strength: bullishScore.strength,
    ConfidenceBucket: modelConfidenceBucket(bullishScore.institutionalScore),
  });
  const bearishModelProb = modelPredictProbability(modelLearning, {
    SignalType: 'BUY_PE',
    MarketRegime: marketRegime,
    FlowBias: flowBias,
    IVBucket: ivBucket,
    Strength: bearishScore.strength,
    ConfidenceBucket: modelConfidenceBucket(bearishScore.institutionalScore),
  });
  const bullishModelBoost = Math.round((bullishModelProb - 0.5) * 12);
  const bearishModelBoost = Math.round((bearishModelProb - 0.5) * 12);
  bullishScore.modelProb = Number(bullishModelProb.toFixed(3));
  bearishScore.modelProb = Number(bearishModelProb.toFixed(3));
  bullishScore.institutionalScore = Math.round(clamp(bullishScore.institutionalScore + bullishModelBoost, 0, 100));
  bearishScore.institutionalScore = Math.round(clamp(bearishScore.institutionalScore + bearishModelBoost, 0, 100));

  const transitionActive = !!regimeTransition?.active;
  const ceFloor = Number(modelLearning?.optimizedParameters?.BUY_CE?.enabled ? modelLearning.optimizedParameters.BUY_CE.bestFloor : NaN);
  const peFloor = Number(modelLearning?.optimizedParameters?.BUY_PE?.enabled ? modelLearning.optimizedParameters.BUY_PE.bestFloor : NaN);
  const bullishThreshold = Math.max(
    bullishAdaptive.threshold + (transitionActive ? REGIME_TRANSITION_PENALTY : 0),
    Number.isFinite(ceFloor) ? ceFloor : 0
  );
  const bearishThreshold = Math.max(
    bearishAdaptive.threshold + (transitionActive ? REGIME_TRANSITION_PENALTY : 0),
    Number.isFinite(peFloor) ? peFloor : 0
  );
  if (bullishAdaptive.blocked && bearishAdaptive.blocked) {
    return withRadar({
      signal: 'NO_TRADE',
      reason: 'Adaptive guard: both directions underperform historically',
      suggestion: `${bullishAdaptive.reason || ''} ${bearishAdaptive.reason || ''}`.trim(),
      confidence: 0,
      explanations: getTopReasons([
        'Both CE and PE setups are underperforming historically',
        bullishAdaptive.reason,
        bearishAdaptive.reason,
      ]),
      netFlow,
      gamma,
      gapRisk,
      silentAccumulation,
      flowBias,
      ivBucket,
      marketRegime,
      adaptive: {
        bullish: bullishAdaptive,
        bearish: bearishAdaptive,
      },
      modelLearning: modelLearning ? {
        enabled: true,
        threshold: modelLearning.threshold,
        bullishProb: Number(bullishModelProb.toFixed(3)),
        bearishProb: Number(bearishModelProb.toFixed(3)),
      } : { enabled: false },
      regimeTransition,
      marketContext,
      dayRegime,
    });
  }

  const callWallDistance = walls?.resistance?.[0]?.strike ? walls.resistance[0].strike - spotPrice : 1000;
  const putWallDistance = walls?.support?.[0]?.strike ? spotPrice - walls.support[0].strike : 1000;

  const bullishStandardTrigger =
    structuralBias === 'BULLISH' &&
    institutionalBias === 'BULLISH' &&
    !bullishAdaptive.blocked &&
    bullishScore.institutionalScore >= bullishThreshold &&
    bullishScore.institutionalScore > bearishScore.institutionalScore &&
    callWallDistance > 80 &&
    atmRow.call.change > 0 &&
    callStrength > 0.02 &&
    bullishMomentumConfirmed;

  const bullishOverrideTrigger =
    !bullishAdaptive.blocked &&
    bullishScore.institutionalScore >= Math.max(52, bullishThreshold - FLOW_OVERRIDE_SCORE_RELAX) &&
    (structuralBias === 'BULLISH' || flowBias === 'BULLISH') &&
    flowShockCr.bullishDeltaCr >= FLOW_SHOCK_MIN_CR &&
    flowShockCr.bullishPressureCr >= flowShockCr.bearishPressureCr * FLOW_DOMINANCE_RATIO &&
    callWallDistance > 40 &&
    (bullishMomentumConfirmed || atmRow.call.ltp > 0);

  // Slow trend continuation: capture grind-up days even without sharp shock.
  const bullishContinuationTrigger =
    !bullishAdaptive.blocked &&
    bullishScore.institutionalScore >= Math.max(48, bullishThreshold - CONTINUATION_SCORE_RELAX) &&
    (structuralBias === 'BULLISH' || flowBias === 'BULLISH') &&
    callWallDistance > 30 &&
    pressureNow.bullishPressure > pressureNow.bearishPressure * 1.08 &&
    (!pressurePrev || pressureNow.bullishPressure >= pressurePrev.bullishPressure * 1.01) &&
    (bullishMomentumConfirmed || callStrength > 0.01);

  const bullishTrigger = bullishStandardTrigger || bullishOverrideTrigger || bullishContinuationTrigger;
  const bullishTriggerMode = bullishStandardTrigger
    ? 'STANDARD'
    : bullishOverrideTrigger
      ? 'FLOW_SHOCK_OVERRIDE'
      : bullishContinuationTrigger
        ? 'CONTINUATION'
        : null;

  if (bullishTrigger) {
    const selectedStrike = selectBestStrike(optionChain, spotPrice, 'BULLISH', bullishScore.strength);
    const tradeLevels = generateTradeLevels(selectedStrike.call.ltp, !!gammaSqueeze, gamma.atmIV || 14, resolvedDaysToExpiry, indiaVix);
    const rr = parseRiskRewardRatio(tradeLevels?.riskReward);
    const spreadPct = getSpreadPct(selectedStrike.call);
    if (rr < MIN_RISK_REWARD_RATIO) {
      return withRadar({ signal: 'NO_TRADE', reason: `Risk/reward too low (${tradeLevels?.riskReward || 'N/A'})`, confidence: bullishScore.institutionalScore, explanations: getTopReasons(['Reward does not justify risk']), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
    }
    if (spreadPct > MAX_SPREAD_PCT) {
      return withRadar({ signal: 'NO_TRADE', reason: `Spread too wide (${(spreadPct * 100).toFixed(1)}%)`, confidence: bullishScore.institutionalScore, explanations: getTopReasons(['Option liquidity is poor (wide spread)']), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
    }

    const regime = dayRegime?.regime || marketRegime || 'BALANCED';
    const effectiveBullishConfidence = Math.round(
      clamp(bullishScore.institutionalScore * regimeConfidenceMultiplier, 0, 100)
    );
    const edge = computeInstitutionalEdgeMetrics({
      confidence: effectiveBullishConfidence,
      rr,
      modelProbability: bullishModelProb,
      adaptiveMultiplier: bullishAdaptive.multiplier,
      regime,
    });
    if (
      edge.expectedValue <= 0 ||
      edge.winProbability < EV_MIN_WIN_PROBABILITY ||
      rr < EV_MIN_RISK_REWARD_RATIO ||
      edge.kellyFraction < 0.05
    ) {
      return withRadar({
        signal: 'NO_TRADE',
        reason: 'Rejected by Institutional EV Filter',
        confidence: effectiveBullishConfidence,
        riskRewardRatio: Number(rr.toFixed(2)),
        winProbability: edge.winProbability,
        lossProbability: edge.lossProbability,
        expectedValue: edge.expectedValue,
        kellyFraction: edge.kellyFraction,
        explanations: getTopReasons([
          `Win probability ${Math.round(edge.winProbability * 100)}% (min ${Math.round(EV_MIN_WIN_PROBABILITY * 100)}%)`,
          `Risk/Reward ${rr.toFixed(2)} (min ${EV_MIN_RISK_REWARD_RATIO})`,
          `Expected value ${edge.expectedValue.toFixed(2)} must be > 0`,
          `Kelly fraction ${edge.kellyFraction.toFixed(3)} (min 0.05)`,
        ]),
        netFlow,
        gamma,
        gapRisk,
        silentAccumulation,
        marketContext,
        dayRegime,
      });
    }

    const regimeMultiplier = getEnhancedRegimeMultiplier({
      regime,
      gammaBias: structuralBias,
      indiaVix,
    });
    const resolvedRollingSharpe = Number(performanceStats?.rollingSharpe) > 0
      ? Number(performanceStats.rollingSharpe)
      : (Number.isFinite(Number(rollingSharpe)) && Number(rollingSharpe) > 0 ? Number(rollingSharpe) : 1);
    let finalRiskPercent = calculateInstitutionalRiskPercent({
      baseRiskPercent: BASE_RISK_PERCENT,
      regimeMultiplier,
      adaptiveMultiplier: bullishAdaptive.multiplier,
      confidence: effectiveBullishConfidence,
      kellyFraction: edge.kellyFraction,
      rollingSharpe: resolvedRollingSharpe,
    });
    const gammaAdj = calculateGammaRiskMultiplier({
      spot: spotPrice,
      strike: selectedStrike.strike,
      daysToExpiry: resolvedDaysToExpiry,
      iv: selectedStrike.call?.iv || gamma.atmIV || 14,
    });
    finalRiskPercent = Number((finalRiskPercent * gammaAdj).toFixed(4));
    if (resolvedDaysToExpiry <= 2) finalRiskPercent *= 0.6;
    if (resolvedDaysToExpiry <= 1) finalRiskPercent *= 0.5;
    finalRiskPercent = Number(clamp(finalRiskPercent, 0.5, Math.min(3, regimeMaxRiskPercent)).toFixed(2));
    const effectiveRiskMultiplier = Number((finalRiskPercent / BASE_RISK_PERCENT).toFixed(4));
    const allocatedCapital = Number((fixedCapital * (finalRiskPercent / 100)).toFixed(2));

    const positionSize = calculatePositionSize({
      capital: fixedCapital,
      riskPercent: finalRiskPercent,
      entryPrice: selectedStrike.call.ltp,
      stoploss: tradeLevels.stoploss,
    });
    const deltaExposure = calculateDeltaExposure({
      spot: spotPrice,
      strike: selectedStrike.strike,
      daysToExpiry: resolvedDaysToExpiry,
      iv: selectedStrike.call?.iv || gamma.atmIV || 14,
      lots: positionSize?.lots || 1,
      type: 'call',
    });
    if (Math.abs(deltaExposure.notionalExposure) > fixedCapital * 4) {
      return withRadar({ signal: 'NO_TRADE', reason: 'Delta exposure exceeds capital tolerance' });
    }
    const expiryChoice = selectExpiryFromCalendar(expiryCalendar, ivPercentile);

    return withRadar({
      signal: 'BUY_CE',
      strike: selectedStrike.strike,
      entryPrice: selectedStrike.call.ltp,
      confidence: effectiveBullishConfidence,
      strength: bullishScore.strength,
      factors: bullishScore.factors,
      expiry: expiryChoice.expiryDate,
      expiryReason: expiryChoice.reason,
      expiryDate: expiryChoice.expiryDate || expiryDate || null,
      isMonthly: Number(expiryChoice.isMonthly != null ? expiryChoice.isMonthly : resolvedIsMonthly),
      stoploss: tradeLevels.stoploss,
      target1: tradeLevels.target1,
      target2: tradeLevels.target2,
      target3: tradeLevels.target3,
      riskReward: tradeLevels.riskReward,
      riskRewardRatio: Number(rr.toFixed(2)),
      winProbability: edge.winProbability,
      lossProbability: edge.lossProbability,
      expectedValue: edge.expectedValue,
      kellyFraction: edge.kellyFraction,
      probability: edge.winProbability,
      effectiveRiskMultiplier: Number(effectiveRiskMultiplier.toFixed(4)),
      effectiveRiskPercent: finalRiskPercent,
      allocatedCapital,
      allocation: allocatedCapital,
      riskPercent: finalRiskPercent,
      rollingSharpe: Number(resolvedRollingSharpe.toFixed(2)),
      delta: deltaExposure.delta,
      notionalExposure: deltaExposure.notionalExposure,
      gammaAdjusted: gammaAdj,
      slPct: tradeLevels.slPct,
      spreadPct: Number((spreadPct * 100).toFixed(2)),
      lots: positionSize?.lots || 1,
      totalRisk: positionSize?.totalRisk || 0,
      marginRequired: positionSize?.marginRequired || 0,
      gammaSqueeze,
      netFlow,
      gamma,
      silentAccumulation,
      gapRisk,
      structuralBias,
      institutionalBias,
      flowBias,
      ivBucket,
      marketRegime,
      regime: dealerGammaRegime,
      gammaRegime: dealerGammaRegime,
      adaptiveMultiplier: bullishAdaptive.multiplier,
      adaptiveBucket: bullishAdaptive.bucket,
      adaptiveThreshold: bullishThreshold,
      modelProbability: Number(bullishModelProb.toFixed(3)),
      triggerMode: bullishTriggerMode,
      flowShock: flowShockCr,
      regimeTransition,
      regimeReason,
      explanations: getTopReasons([
        `Structural bias is ${structuralBias}`,
        `Institutional bias is ${institutionalBias}`,
        bullishTriggerMode === 'FLOW_SHOCK_OVERRIDE'
          ? `Flow shock override activated (+${flowShockCr.bullishDeltaCr} Cr bullish pressure jump)`
          : null,
        `Score ${bullishScore.institutionalScore} crossed threshold ${bullishThreshold}`,
      ]),
      marketContext,
      dayRegime,
      atmIV: gamma.atmIV || 14,
      daysToExpiry: Number(expiryChoice.daysToExpiry ?? resolvedDaysToExpiry),
      ivPercentile,
      indiaVixUsed: tradeLevels?.indiaVix ?? (Number.isFinite(Number(indiaVix)) ? Number(indiaVix) : null),
      vixFactor: tradeLevels?.vixFactor || '1.00',
      message: `${gammaSqueeze ? gammaSqueeze.message : 'Bullish setup confirmed'}${bullishTriggerMode === 'FLOW_SHOCK_OVERRIDE' ? ' | Flow shock override' : ''}${dayRegime?.description ? ` | ${dayRegime.description}` : ''}`,
    });
  }

  const bearishStandardTrigger =
    structuralBias === 'BEARISH' &&
    institutionalBias === 'BEARISH' &&
    !bearishAdaptive.blocked &&
    bearishScore.institutionalScore >= bearishThreshold &&
    bearishScore.institutionalScore > bullishScore.institutionalScore &&
    putWallDistance > 80 &&
    atmRow.put.change > 0 &&
    putStrength > 0.02 &&
    bearishMomentumConfirmed;

  const bearishOverrideTrigger =
    !bearishAdaptive.blocked &&
    bearishScore.institutionalScore >= Math.max(52, bearishThreshold - FLOW_OVERRIDE_SCORE_RELAX) &&
    (structuralBias === 'BEARISH' || flowBias === 'BEARISH') &&
    flowShockCr.bearishDeltaCr >= FLOW_SHOCK_MIN_CR &&
    flowShockCr.bearishPressureCr >= flowShockCr.bullishPressureCr * FLOW_DOMINANCE_RATIO &&
    putWallDistance > 40 &&
    (bearishMomentumConfirmed || atmRow.put.ltp > 0);

  // Slow trend continuation: capture grind-down days even without sharp shock.
  const bearishContinuationTrigger =
    !bearishAdaptive.blocked &&
    bearishScore.institutionalScore >= Math.max(48, bearishThreshold - CONTINUATION_SCORE_RELAX) &&
    (structuralBias === 'BEARISH' || flowBias === 'BEARISH') &&
    putWallDistance > 30 &&
    pressureNow.bearishPressure > pressureNow.bullishPressure * 1.08 &&
    (!pressurePrev || pressureNow.bearishPressure >= pressurePrev.bearishPressure * 1.01) &&
    (bearishMomentumConfirmed || putStrength > 0.01);

  const bearishTrigger = bearishStandardTrigger || bearishOverrideTrigger || bearishContinuationTrigger;
  const bearishTriggerMode = bearishStandardTrigger
    ? 'STANDARD'
    : bearishOverrideTrigger
      ? 'FLOW_SHOCK_OVERRIDE'
      : bearishContinuationTrigger
        ? 'CONTINUATION'
        : null;

  if (bearishTrigger) {
    const selectedStrike = selectBestStrike(optionChain, spotPrice, 'BEARISH', bearishScore.strength);
    const tradeLevels = generateTradeLevels(selectedStrike.put.ltp, !!gammaSqueeze, gamma.atmIV || 14, resolvedDaysToExpiry, indiaVix);
    const rr = parseRiskRewardRatio(tradeLevels?.riskReward);
    const spreadPct = getSpreadPct(selectedStrike.put);
    if (rr < MIN_RISK_REWARD_RATIO) {
      return withRadar({ signal: 'NO_TRADE', reason: `Risk/reward too low (${tradeLevels?.riskReward || 'N/A'})`, confidence: bearishScore.institutionalScore, explanations: getTopReasons(['Reward does not justify risk']), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
    }
    if (spreadPct > MAX_SPREAD_PCT) {
      return withRadar({ signal: 'NO_TRADE', reason: `Spread too wide (${(spreadPct * 100).toFixed(1)}%)`, confidence: bearishScore.institutionalScore, explanations: getTopReasons(['Option liquidity is poor (wide spread)']), netFlow, gamma, gapRisk, silentAccumulation, marketContext });
    }

    const regime = dayRegime?.regime || marketRegime || 'BALANCED';
    const effectiveBearishConfidence = Math.round(
      clamp(bearishScore.institutionalScore * regimeConfidenceMultiplier, 0, 100)
    );
    const edge = computeInstitutionalEdgeMetrics({
      confidence: effectiveBearishConfidence,
      rr,
      modelProbability: bearishModelProb,
      adaptiveMultiplier: bearishAdaptive.multiplier,
      regime,
    });
    if (
      edge.expectedValue <= 0 ||
      edge.winProbability < EV_MIN_WIN_PROBABILITY ||
      rr < EV_MIN_RISK_REWARD_RATIO ||
      edge.kellyFraction < 0.05
    ) {
      return withRadar({
        signal: 'NO_TRADE',
        reason: 'Rejected by Institutional EV Filter',
        confidence: effectiveBearishConfidence,
        riskRewardRatio: Number(rr.toFixed(2)),
        winProbability: edge.winProbability,
        lossProbability: edge.lossProbability,
        expectedValue: edge.expectedValue,
        kellyFraction: edge.kellyFraction,
        explanations: getTopReasons([
          `Win probability ${Math.round(edge.winProbability * 100)}% (min ${Math.round(EV_MIN_WIN_PROBABILITY * 100)}%)`,
          `Risk/Reward ${rr.toFixed(2)} (min ${EV_MIN_RISK_REWARD_RATIO})`,
          `Expected value ${edge.expectedValue.toFixed(2)} must be > 0`,
          `Kelly fraction ${edge.kellyFraction.toFixed(3)} (min 0.05)`,
        ]),
        netFlow,
        gamma,
        gapRisk,
        silentAccumulation,
        marketContext,
        dayRegime,
      });
    }

    const regimeMultiplier = getEnhancedRegimeMultiplier({
      regime,
      gammaBias: structuralBias,
      indiaVix,
    });
    const resolvedRollingSharpe = Number(performanceStats?.rollingSharpe) > 0
      ? Number(performanceStats.rollingSharpe)
      : (Number.isFinite(Number(rollingSharpe)) && Number(rollingSharpe) > 0 ? Number(rollingSharpe) : 1);
    let finalRiskPercent = calculateInstitutionalRiskPercent({
      baseRiskPercent: BASE_RISK_PERCENT,
      regimeMultiplier,
      adaptiveMultiplier: bearishAdaptive.multiplier,
      confidence: effectiveBearishConfidence,
      kellyFraction: edge.kellyFraction,
      rollingSharpe: resolvedRollingSharpe,
    });
    const gammaAdj = calculateGammaRiskMultiplier({
      spot: spotPrice,
      strike: selectedStrike.strike,
      daysToExpiry: resolvedDaysToExpiry,
      iv: selectedStrike.put?.iv || gamma.atmIV || 14,
    });
    finalRiskPercent = Number((finalRiskPercent * gammaAdj).toFixed(4));
    if (resolvedDaysToExpiry <= 2) finalRiskPercent *= 0.6;
    if (resolvedDaysToExpiry <= 1) finalRiskPercent *= 0.5;
    finalRiskPercent = Number(clamp(finalRiskPercent, 0.5, Math.min(3, regimeMaxRiskPercent)).toFixed(2));
    const effectiveRiskMultiplier = Number((finalRiskPercent / BASE_RISK_PERCENT).toFixed(4));
    const allocatedCapital = Number((fixedCapital * (finalRiskPercent / 100)).toFixed(2));

    const positionSize = calculatePositionSize({
      capital: fixedCapital,
      riskPercent: finalRiskPercent,
      entryPrice: selectedStrike.put.ltp,
      stoploss: tradeLevels.stoploss,
    });
    const deltaExposure = calculateDeltaExposure({
      spot: spotPrice,
      strike: selectedStrike.strike,
      daysToExpiry: resolvedDaysToExpiry,
      iv: selectedStrike.put?.iv || gamma.atmIV || 14,
      lots: positionSize?.lots || 1,
      type: 'put',
    });
    if (Math.abs(deltaExposure.notionalExposure) > fixedCapital * 4) {
      return withRadar({ signal: 'NO_TRADE', reason: 'Delta exposure exceeds capital tolerance' });
    }
    const expiryChoice = selectExpiryFromCalendar(expiryCalendar, ivPercentile);

    return withRadar({
      signal: 'BUY_PE',
      strike: selectedStrike.strike,
      entryPrice: selectedStrike.put.ltp,
      confidence: effectiveBearishConfidence,
      strength: bearishScore.strength,
      factors: bearishScore.factors,
      expiry: expiryChoice.expiryDate,
      expiryReason: expiryChoice.reason,
      expiryDate: expiryChoice.expiryDate || expiryDate || null,
      isMonthly: Number(expiryChoice.isMonthly != null ? expiryChoice.isMonthly : resolvedIsMonthly),
      stoploss: tradeLevels.stoploss,
      target1: tradeLevels.target1,
      target2: tradeLevels.target2,
      target3: tradeLevels.target3,
      riskReward: tradeLevels.riskReward,
      riskRewardRatio: Number(rr.toFixed(2)),
      winProbability: edge.winProbability,
      lossProbability: edge.lossProbability,
      expectedValue: edge.expectedValue,
      kellyFraction: edge.kellyFraction,
      probability: edge.winProbability,
      effectiveRiskMultiplier: Number(effectiveRiskMultiplier.toFixed(4)),
      effectiveRiskPercent: finalRiskPercent,
      allocatedCapital,
      allocation: allocatedCapital,
      riskPercent: finalRiskPercent,
      rollingSharpe: Number(resolvedRollingSharpe.toFixed(2)),
      delta: deltaExposure.delta,
      notionalExposure: deltaExposure.notionalExposure,
      gammaAdjusted: gammaAdj,
      slPct: tradeLevels.slPct,
      spreadPct: Number((spreadPct * 100).toFixed(2)),
      lots: positionSize?.lots || 1,
      totalRisk: positionSize?.totalRisk || 0,
      marginRequired: positionSize?.marginRequired || 0,
      gammaSqueeze,
      netFlow,
      gamma,
      silentAccumulation,
      gapRisk,
      structuralBias,
      institutionalBias,
      flowBias,
      ivBucket,
      marketRegime,
      regime: dealerGammaRegime,
      gammaRegime: dealerGammaRegime,
      adaptiveMultiplier: bearishAdaptive.multiplier,
      adaptiveBucket: bearishAdaptive.bucket,
      adaptiveThreshold: bearishThreshold,
      modelProbability: Number(bearishModelProb.toFixed(3)),
      triggerMode: bearishTriggerMode,
      flowShock: flowShockCr,
      regimeTransition,
      regimeReason,
      explanations: getTopReasons([
        `Structural bias is ${structuralBias}`,
        `Institutional bias is ${institutionalBias}`,
        bearishTriggerMode === 'FLOW_SHOCK_OVERRIDE'
          ? `Flow shock override activated (+${flowShockCr.bearishDeltaCr} Cr bearish pressure jump)`
          : null,
        `Score ${bearishScore.institutionalScore} crossed threshold ${bearishThreshold}`,
      ]),
      marketContext,
      dayRegime,
      atmIV: gamma.atmIV || 14,
      daysToExpiry: Number(expiryChoice.daysToExpiry ?? resolvedDaysToExpiry),
      ivPercentile,
      indiaVixUsed: tradeLevels?.indiaVix ?? (Number.isFinite(Number(indiaVix)) ? Number(indiaVix) : null),
      vixFactor: tradeLevels?.vixFactor || '1.00',
      message: `${gammaSqueeze ? gammaSqueeze.message : 'Bearish setup confirmed'}${bearishTriggerMode === 'FLOW_SHOCK_OVERRIDE' ? ' | Flow shock override' : ''}${dayRegime?.description ? ` | ${dayRegime.description}` : ''}`,
    });
  }

  return withRadar({
    signal: 'NO_TRADE',
    confidence: Math.max(bullishScore.institutionalScore, bearishScore.institutionalScore),
    strength: bullishScore.institutionalScore >= bearishScore.institutionalScore ? bullishScore.strength : bearishScore.strength,
    factors: bullishScore.institutionalScore >= bearishScore.institutionalScore ? bullishScore.factors : bearishScore.factors,
    bullishScore: bullishScore.institutionalScore,
    bearishScore: bearishScore.institutionalScore,
    reason: (bullishAdaptive.blocked || bearishAdaptive.blocked)
      ? 'Adaptive guard blocked low-quality direction'
      : 'Low conviction / Insufficient setup strength',
    suggestion:
      bullishAdaptive.blocked
        ? bullishAdaptive.reason
        : bearishAdaptive.blocked
          ? bearishAdaptive.reason
          : bullishScore.institutionalScore > 40
        ? 'Watch for bullish confirmation'
        : bearishScore.institutionalScore > 40
          ? 'Watch for bearish confirmation'
          : 'Wait for clearer signals',
    netFlow,
    gamma,
    silentAccumulation,
    gapRisk,
    structuralBias,
    institutionalBias,
    flowBias,
    ivBucket,
    marketRegime,
    regimeTransition,
    flowShock: flowShockCr,
    explanations: getTopReasons([
      `Bullish score: ${bullishScore.institutionalScore} (threshold ${bullishThreshold})`,
      `Bearish score: ${bearishScore.institutionalScore} (threshold ${bearishThreshold})`,
      transitionActive ? `Regime transition active (${regimeTransition?.from} -> ${regimeTransition?.to})` : 'No clear directional edge yet',
    ]),
    adaptive: {
      bullish: bullishAdaptive,
      bearish: bearishAdaptive,
    },
    modelLearning: modelLearning ? {
      enabled: true,
      threshold: modelLearning.threshold,
      bullishProb: Number(bullishModelProb.toFixed(3)),
      bearishProb: Number(bearishModelProb.toFixed(3)),
    } : { enabled: false },
    marketContext,
    dayRegime,
    atmIV: gamma.atmIV || 14,
    daysToExpiry: resolvedDaysToExpiry,
    expiryDate: expiryDate || null,
    isMonthly: resolvedIsMonthly,
    ivPercentile,
  });
};

export const calculateMarketExpansionRadar = ({
  gamma,
  netFlow,
  pressureNow,
  acceleration,
  silentAccumulation,
  volExpansion,
  indiaVix,
  prevIndiaVix,
  gexThreshold,
}) => {
  let downsideScore = 0;
  let upsideScore = 0;
  let volatilityScore = 0;

  const dominanceRatio =
    pressureNow?.bearishPressure > 0 && pressureNow?.bullishPressure > 0
      ? pressureNow.bearishPressure / pressureNow.bullishPressure
      : 1;

  if (gamma?.netGEX < -gexThreshold) downsideScore += 20;
  if (silentAccumulation?.detected) downsideScore += 15;
  if (netFlow < 0) downsideScore += 15;
  if (dominanceRatio > 2.5) downsideScore += 15;
  if (acceleration?.strongMomentum) downsideScore += 10;
  if (volExpansion?.expansion && volExpansion.direction === 'DOWNSIDE') downsideScore += 10;

  if (indiaVix && prevIndiaVix && indiaVix > prevIndiaVix * 1.03) volatilityScore += 15;

  const bullishDominance =
    pressureNow?.bullishPressure > 0 && pressureNow?.bearishPressure > 0
      ? pressureNow.bullishPressure / pressureNow.bearishPressure
      : 1;

  if (gamma?.netGEX > gexThreshold) upsideScore += 20;
  if (netFlow > 0) upsideScore += 15;
  if (bullishDominance > 2.5) upsideScore += 15;
  if (acceleration?.strongMomentum) upsideScore += 10;
  if (volExpansion?.expansion && volExpansion.direction === 'UPSIDE') upsideScore += 10;

  if (gamma?.netGEX < -gexThreshold || gamma?.netGEX > gexThreshold) volatilityScore += 15;
  volatilityScore += Math.max(downsideScore, upsideScore) * 0.3;

  return {
    downsideProbability: Math.min(100, Math.round(downsideScore)),
    upsideProbability: Math.min(100, Math.round(upsideScore)),
    volatilityProbability: Math.min(100, Math.round(volatilityScore)),
    dominanceRatio: Number(dominanceRatio.toFixed(2)),
  };
};
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
// EXPORTS
// â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
export default {
  calculateNetPremiumFlow, calculateGammaExposure, detectGammaSqueeze,
  detectRangeTrap, detectVolExpansion, detectFlowAcceleration,
  selectBestStrike, generateTradeLevels, calculatePositionSize,
  weeklyExpiryFilter, calculateDaysToExpiry, selectExpiryFromCalendar, generateInstitutionalScore,
  detectSilentAccumulation, detectGapRisk, calculateMarketExpansionRadar, calculateGammaPressure, generateNiftyOptionSignal,
  calculateInstitutionalRiskPercent, calculateDeltaExposure,
  calculateGammaRiskMultiplier, calculateSharpe, calculateSharpeTracking,
};
