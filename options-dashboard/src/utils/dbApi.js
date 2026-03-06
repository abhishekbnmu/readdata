const API_BASE = import.meta.env.VITE_API_BASE_URL || 'http://localhost:4000/api';

async function apiRequest(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(text || `API request failed: ${response.status}`);
  }

  return response.json();
}

export async function importOptionChainSnapshot({
  expiryType,
  fileName,
  fileLastModified,
  sourceFolder,
  underlyingValue = null,
  previousClose = null,
  rows,
}) {
  return apiRequest('/snapshots/import', {
    method: 'POST',
    body: JSON.stringify({
      expiryType,
      fileName,
      fileLastModified,
      sourceFolder,
      underlyingValue,
      previousClose,
      rows,
    }),
  });
}

export async function getLatestOptionChainSnapshot(expiryType) {
  return apiRequest(`/snapshots/latest/${encodeURIComponent(expiryType)}`);
}

export async function getSnapshotHistory(expiryType, limit = 200) {
  return apiRequest(
    `/snapshots/history/${encodeURIComponent(expiryType)}?limit=${Number(limit) || 200}`
  );
}

export async function getOIStrikeHistory(expiryType, strike, limit = 500) {
  const q = new URLSearchParams({
    strike: String(strike),
    limit: String(Number(limit) || 500),
  });
  return apiRequest(
    `/snapshots/oi-history/${encodeURIComponent(expiryType)}?${q.toString()}`
  );
}

export async function getStrikePriceSeries(expiryType, strike, side = 'CE', limit = 800) {
  const q = new URLSearchParams({
    strike: String(strike),
    side: String(side || 'CE').toUpperCase(),
    limit: String(Number(limit) || 800),
  });
  return apiRequest(
    `/snapshots/strike-series/${encodeURIComponent(expiryType)}?${q.toString()}`
  );
}

export async function getSpotSeries(expiryType, tf = 3, limit = 2000) {
  const q = new URLSearchParams({
    tf: String(Number(tf) || 3),
    limit: String(Number(limit) || 2000),
  });
  return apiRequest(
    `/snapshots/spot-series/${encodeURIComponent(expiryType)}?${q.toString()}`
  );
}

export async function fetchOptionChainFromUrl(url) {
  return apiRequest('/external/fetch-option-chain', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export async function sendSignalEmailAlert({
  signal,
  expiryType,
  spotPrice,
  signalTime,
  toEmails,
}) {
  return apiRequest('/alerts/send-signal-email', {
    method: 'POST',
    body: JSON.stringify({
      signal,
      expiryType,
      spotPrice,
      signalTime,
      toEmails,
    }),
  });
}

export async function logOptionTradeSignal({
  expiryType,
  expiryDate = null,
  isMonthly = null,
  signal,
  spotPrice,
  snapshotCount,
  dataAgeMinutes,
  source = 'dashboard',
  marketRegime = null,
  flowBias = null,
  ivBucket = null,
  adaptiveBucket = null,
  adaptiveMultiplier = null,
  indiaVix = null,
  expectedValue = null,
  winProbability = null,
  rr = null,
  kellyFraction = null,
  regime = null,
  probability = null,
  effectiveRiskPercent = null,
  allocatedCapital = null,
  rollingSharpe = null,
  delta = null,
  notionalExposure = null,
  gammaAdjusted = null,
}) {
  return apiRequest('/signals/log', {
    method: 'POST',
    body: JSON.stringify({
      expiryType,
      expiryDate: signal?.expiryDate ?? expiryDate,
      isMonthly: signal?.isMonthly ?? isMonthly,
      signal: {
        ...(signal || {}),
        expectedValue: signal?.expectedValue ?? expectedValue,
        winProbability: signal?.winProbability ?? winProbability,
        riskRewardRatio: signal?.riskRewardRatio ?? rr,
        kellyFraction: signal?.kellyFraction ?? kellyFraction,
        regime: signal?.regime ?? regime,
        probability: signal?.probability ?? probability,
        effectiveRiskPercent: signal?.effectiveRiskPercent ?? effectiveRiskPercent,
        allocatedCapital: signal?.allocatedCapital ?? allocatedCapital,
        rollingSharpe: signal?.rollingSharpe ?? rollingSharpe,
        delta: signal?.delta ?? delta,
        notionalExposure: signal?.notionalExposure ?? notionalExposure,
        gammaAdjusted: signal?.gammaAdjusted ?? gammaAdjusted,
      },
      spotPrice,
      snapshotCount,
      dataAgeMinutes,
      source,
      marketRegime,
      flowBias,
      ivBucket,
      adaptiveBucket,
      adaptiveMultiplier,
      indiaVix,
    }),
  });
}

export async function logOptionSignalDecision({
  expiryType,
  expiryDate = null,
  isMonthly = null,
  signal,
  spotPrice,
  snapshotCount,
  dataAgeMinutes,
  source = 'dashboard',
  marketRegime = null,
  flowBias = null,
  ivBucket = null,
  adaptiveBucket = null,
  adaptiveMultiplier = null,
  indiaVix = null,
  daysToExpiry = null,
  fingerprint = null,
}) {
  return apiRequest('/signals/decision-log', {
    method: 'POST',
    body: JSON.stringify({
      expiryType,
      expiryDate: signal?.expiryDate ?? expiryDate,
      isMonthly: signal?.isMonthly ?? isMonthly,
      signal,
      spotPrice,
      snapshotCount,
      dataAgeMinutes,
      source,
      marketRegime,
      flowBias,
      ivBucket,
      adaptiveBucket,
      adaptiveMultiplier,
      indiaVix,
      daysToExpiry,
      fingerprint,
    }),
  });
}

export async function getOptionSignalStats(days = 30) {
  return apiRequest(`/signals/stats?days=${Number(days) || 30}`);
}

export async function getAdaptiveSignalProfile(days = 90) {
  return apiRequest(`/signals/adaptive-profile?days=${Number(days) || 90}`);
}

export async function getSignalRiskState() {
  return apiRequest('/signals/risk-state');
}

export async function fetchAndStoreIndiaVix() {
  return apiRequest('/market/vix/fetch', {
    method: 'POST',
  });
}

export async function getLatestIndiaVix() {
  return apiRequest('/market/vix/latest');
}

export async function getIndiaVixHistory(limit = 200) {
  return apiRequest(`/market/vix/history?limit=${Number(limit) || 200}`);
}

export async function getExpiryCalendar() {
  return apiRequest('/expiry');
}

export async function createOrUpdateExpiryDate({ expiryDate, isMonthly = 0, autoSlot = null, notes = null }) {
  return apiRequest('/expiry', {
    method: 'POST',
    body: JSON.stringify({ expiryDate, isMonthly, autoSlot, notes }),
  });
}

export async function bulkGenerateExpiries({ startDate, monthsForward = 2 }) {
  return apiRequest('/expiry/bulk', {
    method: 'POST',
    body: JSON.stringify({ startDate, monthsForward }),
  });
}

export async function deleteExpiryDate(expiryDate) {
  return apiRequest(`/expiry/${encodeURIComponent(expiryDate)}`, {
    method: 'DELETE',
  });
}

export async function getExpiryCoverage(minForwardDays = 45) {
  return apiRequest(`/expiry/coverage?minForwardDays=${Number(minForwardDays) || 45}`);
}

export function getSignalExportCsvUrl({ days = 30, expiryType = '', status = '' } = {}) {
  const q = new URLSearchParams();
  q.set('days', String(Number(days) || 30));
  if (expiryType) q.set('expiryType', String(expiryType));
  if (status) q.set('status', String(status));
  return `${API_BASE}/signals/export-csv?${q.toString()}`;
}
