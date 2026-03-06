const getIstDayKey = (value) => {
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

const average = (values = []) => {
  const nums = values.map((v) => Number(v)).filter((v) => Number.isFinite(v));
  if (!nums.length) return null;
  return nums.reduce((sum, value) => sum + value, 0) / nums.length;
};

export const calculateRecentMarketStats = (rows = [], options = {}) => {
  const excludeCurrentDay = options.excludeCurrentDay !== false;
  const candles = Array.isArray(rows) ? rows : [];
  const grouped = new Map();

  candles.forEach((row) => {
    const dayKey = getIstDayKey(row?.bucketStart);
    const open = Number(row?.open);
    const high = Number(row?.high);
    const low = Number(row?.low);
    const close = Number(row?.close);
    if (!dayKey) return;
    if (![open, high, low, close].every((v) => Number.isFinite(v) && v > 0)) return;

    if (!grouped.has(dayKey)) {
      grouped.set(dayKey, {
        dayKey,
        bucketStart: row.bucketStart,
        open,
        high,
        low,
        close,
        count: 1,
      });
      return;
    }

    const current = grouped.get(dayKey);
    const currentTs = new Date(row.bucketStart).getTime();
    const existingTs = new Date(current.bucketStart).getTime();
    if (currentTs < existingTs) {
      current.open = open;
      current.bucketStart = row.bucketStart;
    }
    current.high = Math.max(current.high, high);
    current.low = Math.min(current.low, low);
    current.close = close;
    current.count += 1;
  });

  let days = Array.from(grouped.values()).sort((a, b) => String(a.dayKey).localeCompare(String(b.dayKey)));
  if (excludeCurrentDay && days.length > 1) {
    days = days.slice(0, -1);
  }
  days = days.slice(-10);

  const ranges = [];
  const moves = [];
  const intradayVols = [];
  let trendDays = 0;

  days.forEach((day) => {
    const open = Number(day.open);
    const high = Number(day.high);
    const low = Number(day.low);
    const close = Number(day.close);
    if (!Number.isFinite(open) || open <= 0) return;

    const rangePct = ((high - low) / open) * 100;
    const movePct = Math.abs((close - open) / open) * 100;
    const intradayVolatility = movePct > 0 ? rangePct / movePct : rangePct;

    ranges.push(rangePct);
    moves.push(movePct);
    intradayVols.push(intradayVolatility);
    if (movePct >= rangePct * 0.55) trendDays += 1;
  });

  const avgRange10d = average(ranges);
  const avgMove10d = average(moves);
  const avgIntradayVolatility = average(intradayVols);
  const trendFrequency = days.length ? trendDays / days.length : 0;
  const trendStrength10d =
    avgRange10d && avgRange10d > 0
      ? (avgMove10d || 0) / avgRange10d
      : 0;

  return {
    avgRange10d: avgRange10d == null ? null : Number(avgRange10d.toFixed(2)),
    avgMove10d: avgMove10d == null ? null : Number(avgMove10d.toFixed(2)),
    avgIntradayVolatility: avgIntradayVolatility == null ? null : Number(avgIntradayVolatility.toFixed(2)),
    trendFrequency: Number(trendFrequency.toFixed(2)),
    trendStrength10d: Number(trendStrength10d.toFixed(2)),
    sampleDays: days.length,
  };
};

export default {
  calculateRecentMarketStats,
};
