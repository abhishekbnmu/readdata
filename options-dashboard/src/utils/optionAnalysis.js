import Papa from 'papaparse';
import { calculateGamma, calculateDelta } from './greeks';
/**
 * Parse option chain CSV and extract structured data
 */
export const parseOptionChainCSV = (csvText) => {
  const parsed = Papa.parse(csvText, {
    skipEmptyLines: true,
  });

  const rows = parsed.data;
  
  if (!rows || rows.length < 3) {
    throw new Error('Invalid CSV format');
  }

  const optionChain = [];

  // Skip first 2 header rows
  for (let i = 2; i < rows.length; i++) {
    const parts = rows[i];

    if (!parts || parts.length < 22) continue;

    try {
      const strike = parseNumber(parts[11]); // STRIKE column

      if (!strike || strike === 0) continue;

      const row = {
        call: {
          oi: parseNumber(parts[1]),
          oiChange: parseNumber(parts[2]),
          volume: parseNumber(parts[3]),
          iv: parseFloat(parts[4]) || 0,
          ltp: parseNumber(parts[5]),
          change: parseNumber(parts[6]),
          bidQty: parseNumber(parts[7]),
          bid: parseNumber(parts[8]),
          ask: parseNumber(parts[9]),
          askQty: parseNumber(parts[10])
        },
        strike: strike,
        put: {
          bidQty: parseNumber(parts[12]),
          bid: parseNumber(parts[13]),
          ask: parseNumber(parts[14]),
          askQty: parseNumber(parts[15]),
          change: parseNumber(parts[16]),
          ltp: parseNumber(parts[17]),
          iv: parseFloat(parts[18]) || 0,
          volume: parseNumber(parts[19]),
          oiChange: parseNumber(parts[20]),
          oi: parseNumber(parts[21])
        }
      };

      optionChain.push(row);
    } catch (error) {
      console.warn(`Error parsing row ${i}:`, error);
    }
  }
 optionChain.sort((a, b) => a.strike - b.strike);
  return optionChain;
};

/**
 * Parse number from string, handling commas and quotes
 */
const parseNumber = (str) => {
  if (!str || str === '-' || str === '') return 0;
  
  // Remove quotes and commas
  const cleaned = str.toString().replace(/[",]/g, '');
  const num = parseFloat(cleaned);
  
  return isNaN(num) ? 0 : num;
};

/**
 * Calculate Max Pain - strike where option writers lose the least
 * @param {Array} optionChain - Parsed option data
 * @param {number} [lotSize=65] - Lot size (65 for NIFTY, 1 for equity/stock options)
 */
export const calculateMaxPainWithLotSize = (optionChain, lotSize = 65) => {
  if (!optionChain || optionChain.length === 0) return null;

  let minPain = Infinity;
  let maxPainStrike = null;

  optionChain.forEach(candidate => {
    const settlement = candidate.strike;
    let totalPain = 0;

    optionChain.forEach(row => {
      const callPain = Math.max(0, settlement - row.strike) * row.call.oi * lotSize;
      const putPain = Math.max(0, row.strike - settlement) * row.put.oi * lotSize;
      totalPain += callPain + putPain;
    });

    if (totalPain < minPain) {
      minPain = totalPain;
      maxPainStrike = settlement;
    }
  });

  return {
    strike: maxPainStrike,
    pain: minPain
  };
};

/** NIFTY Max Pain (lot size 65) */
export const calculateMaxPain = (optionChain) => calculateMaxPainWithLotSize(optionChain, 65);

/**
 * Calculate Put-Call Ratio
 */
export const calculatePCR = (optionChain) => {
  if (!optionChain || optionChain.length === 0) return null;
const NIFTY_LOT_SIZE = 65;
  let totalPutOI = 0;
  let totalCallOI = 0;
  let totalPutVolume = 0;
  let totalCallVolume = 0;
  let totalPutValue = 0;
  let totalCallValue = 0;

  optionChain.forEach(row => {
    totalPutOI += row.put.oi;
    totalCallOI += row.call.oi;
    totalPutVolume += row.put.volume;
    totalCallVolume += row.call.volume;
   totalPutValue += row.put.oi * NIFTY_LOT_SIZE * row.put.ltp;
    totalCallValue += row.call.oi * NIFTY_LOT_SIZE * row.call.ltp;
  });

  return {
    oiRatio: totalCallOI > 0 ? totalPutOI / totalCallOI : 0,
    volumeRatio: totalCallVolume > 0 ? totalPutVolume / totalCallVolume : 0,
    valueRatio: totalCallValue > 0 ? totalPutValue / totalCallValue : 0,
    interpretation: getPCRInterpretation(totalCallOI > 0 ? totalPutOI / totalCallOI : 0)
  };
};

const getPCRInterpretation = (pcr) => {
  if (pcr > 1.5) return { signal: 'BULLISH', reason: 'Extremely Oversold - Heavy Put Buying' };
  if (pcr > 1.0) return { signal: 'BULLISH', reason: 'More Puts - Protective Buying' };
  if (pcr > 0.7) return { signal: 'NEUTRAL', reason: 'Balanced Market' };
  if (pcr > 0.5) return { signal: 'BEARISH', reason: 'More Calls - Potential Call Writing' };
  return { signal: 'BEARISH', reason: 'Extremely Overbought - Heavy Call Buying' };
};

/**
 * Identify OI build-up patterns
 */
export const classifyOIBuildUp = (row) => {
  if (!row || !row.call || !row.put) {
    return { call: null, put: null };
  }

  const patterns = {
    call: null,
    put: null
  };

  // Call patterns
  if (row.call.oiChange > 0 && row.call.change > 0) {
    patterns.call = { type: 'LONG_BUILDUP', signal: 'BULLISH', strength: 'HIGH' };
  } else if (row.call.oiChange > 0 && row.call.change < 0) {
    patterns.call = { type: 'SHORT_BUILDUP', signal: 'BEARISH', strength: 'HIGH' };
  } else if (row.call.oiChange < 0 && row.call.change > 0) {
    patterns.call = { type: 'SHORT_COVERING', signal: 'BULLISH', strength: 'MEDIUM' };
  } else if (row.call.oiChange < 0 && row.call.change < 0) {
    patterns.call = { type: 'LONG_UNWINDING', signal: 'BEARISH', strength: 'MEDIUM' };
  }

  // Put patterns
  if (row.put.oiChange > 0 && row.put.change > 0) {
    patterns.put = { type: 'LONG_BUILDUP', signal: 'BEARISH', strength: 'HIGH' };
  } else if (row.put.oiChange > 0 && row.put.change < 0) {
    patterns.put = { type: 'SHORT_BUILDUP', signal: 'BULLISH', strength: 'HIGH' };
  } else if (row.put.oiChange < 0 && row.put.change > 0) {
    patterns.put = { type: 'SHORT_COVERING', signal: 'BEARISH', strength: 'MEDIUM' };
  } else if (row.put.oiChange < 0 && row.put.change < 0) {
    patterns.put = { type: 'LONG_UNWINDING', signal: 'BULLISH', strength: 'MEDIUM' };
  }

  return patterns;
};

/**
 * Find support and resistance levels from high OI
 */
export const findSupportResistance = (optionChain) => {
  if (!optionChain || optionChain.length === 0) return { support: [], resistance: [] };

  const avgCallOI = optionChain.reduce((sum, row) => sum + row.call.oi, 0) / optionChain.length;
  const avgPutOI = optionChain.reduce((sum, row) => sum + row.put.oi, 0) / optionChain.length;

  const resistance = optionChain
    .filter(row => row.call.oi > avgCallOI * 2)
    .map(row => ({
      strike: row.strike,
      oi: row.call.oi,
      strength: row.call.oi > avgCallOI * 3 ? 'STRONG' : 'MODERATE'
    }))
    .sort((a, b) => b.oi - a.oi)
    .slice(0, 5);

  const support = optionChain
    .filter(row => row.put.oi > avgPutOI * 2)
    .map(row => ({
      strike: row.strike,
      oi: row.put.oi,
      strength: row.put.oi > avgPutOI * 3 ? 'STRONG' : 'MODERATE'
    }))
    .sort((a, b) => b.oi - a.oi)
    .slice(0, 5);

  return { support, resistance };
};

/**
 * Calculate Volume to OI ratio
 */
export const calculateVolumeOIRatio = (optionChain) => {
  return optionChain.map(row => ({
    strike: row.strike,
    call: {
      ratio: row.call.oi > 0 ? row.call.volume / row.call.oi : 0,
      activity: getActivityLevel(row.call.oi > 0 ? row.call.volume / row.call.oi : 0)
    },
    put: {
      ratio: row.put.oi > 0 ? row.put.volume / row.put.oi : 0,
      activity: getActivityLevel(row.put.oi > 0 ? row.put.volume / row.put.oi : 0)
    }
  }));
};

const getActivityLevel = (ratio) => {
  if (ratio > 0.5) return 'HIGH';
  if (ratio > 0.2) return 'MEDIUM';
  return 'LOW';
};

/**
 * Detect unusual/smart money activity
 */
export const detectSmartMoney = (optionChain, previousData = null) => {
  const alerts = [];

  optionChain.forEach(row => {
    // Large OI changes
    if (Math.abs(row.call.oiChange) > 1000) {
      alerts.push({
        strike: row.strike,
        type: 'CALL',
        activity: row.call.oiChange > 0 ? 'BUILD-UP' : 'UNWINDING',
        magnitude: Math.abs(row.call.oiChange),
        significance: 'HIGH'
      });
    }

    if (Math.abs(row.put.oiChange) > 1000) {
      alerts.push({
        strike: row.strike,
        type: 'PUT',
        activity: row.put.oiChange > 0 ? 'BUILD-UP' : 'UNWINDING',
        magnitude: Math.abs(row.put.oiChange),
        significance: 'HIGH'
      });
    }

    // Volume spikes
    const callVolOIRatio = row.call.oi > 0 ? row.call.volume / row.call.oi : 0;
    const putVolOIRatio = row.put.oi > 0 ? row.put.volume / row.put.oi : 0;

    if (callVolOIRatio > 0.7) {
      alerts.push({
        strike: row.strike,
        type: 'CALL',
        activity: 'VOLUME_SPIKE',
        magnitude: row.call.volume,
        significance: 'MEDIUM'
      });
    }

    if (putVolOIRatio > 0.7) {
      alerts.push({
        strike: row.strike,
        type: 'PUT',
        activity: 'VOLUME_SPIKE',
        magnitude: row.put.volume,
        significance: 'MEDIUM'
      });
    }
  });

  return alerts.sort((a, b) => b.magnitude - a.magnitude).slice(0, 10);
};

/**
 * Calculate expected range based on ATM IV
 */
export const calculateExpectedRange = (optionChain, spotPrice, daysToExpiry) => {
  if (!optionChain || optionChain.length === 0 || !spotPrice) return null;

  // Find ATM strike
  const atmStrike = optionChain.reduce((prev, curr) => 
    Math.abs(curr.strike - spotPrice) < Math.abs(prev.strike - spotPrice) ? curr : prev
  );

  const atmIV = (atmStrike.call.iv + atmStrike.put.iv) / 2;
  
  if (atmIV === 0 || !daysToExpiry) return null;

  // Expected move formula: Spot × IV × √(DTE/365)
  const expectedMove = spotPrice * (atmIV / 100) * Math.sqrt(daysToExpiry / 365);

  return {
    upper: spotPrice + expectedMove,
    lower: spotPrice - expectedMove,
    atmIV: atmIV,
    expectedMove: expectedMove
  };
};

/**
 * Calculate IV percentile (requires historical data)
 */
export const calculateIVPercentile = (currentIV, historicalIVData) => {
  if (!historicalIVData || historicalIVData.length === 0) return null;

  const sortedIVs = [...historicalIVData].sort((a, b) => a - b);
  const position = sortedIVs.findIndex(iv => iv >= currentIV);
  
  if (position === -1) return 100;
  
  return (position / sortedIVs.length) * 100;
};

/**
 * Identify high OI concentration zones
 */
export const findOIConcentration = (optionChain) => {
  if (!optionChain || optionChain.length === 0) return [];

  const totalOI = optionChain.reduce((sum, row) => sum + row.call.oi + row.put.oi, 0);

  return optionChain
    .map(row => ({
      strike: row.strike,
      totalOI: row.call.oi + row.put.oi,
      concentration: ((row.call.oi + row.put.oi) / totalOI) * 100,
      zone: getConcentrationZone(((row.call.oi + row.put.oi) / totalOI) * 100)
    }))
    .filter(item => item.concentration > 2)
    .sort((a, b) => b.concentration - a.concentration);
};

const getConcentrationZone = (percentage) => {
  if (percentage > 5) return 'HEAVY';
  if (percentage > 2) return 'MEDIUM';
  return 'LIGHT';
};

/**
 * Get top OI changes (Smart Money moves)
 */
export const getTopOIChanges = (optionChain, limit = 10) => {
  const changes = [];

  optionChain.forEach(row => {
    if (row.call.oiChange !== 0) {
      changes.push({
        strike: row.strike,
        type: 'CALL',
        change: row.call.oiChange,
        pattern: classifyOIBuildUp(row).call
      });
    }
    if (row.put.oiChange !== 0) {
      changes.push({
        strike: row.strike,
        type: 'PUT',
        change: row.put.oiChange,
        pattern: classifyOIBuildUp(row).put
      });
    }
  });

  return changes
    .sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    .slice(0, limit);
};

/**
 * Build Smart Money position summary: where they are buying vs selling / profit booking
 * Uses OI + price change patterns (no previous data needed)
 * @param {Array} optionChain - Parsed option chain
 * @param {number} minOIChange - Minimum |OI change| to include (default 50 for stocks, 500 for index)
 * @returns {{ buying: Array, selling: Array }}
 */
export const getSmartMoneyPositionSummary = (optionChain, minOIChange = 50) => {
  if (!optionChain || optionChain.length === 0) {
    return { buying: [], selling: [] };
  }

  const buying = [];
  const selling = [];

  const add = (list, strike, type, pattern, oiChange, interpretation) => {
    if (Math.abs(oiChange) < minOIChange) return;
    list.push({
      strike,
      type,
      pattern: pattern?.type || '—',
      oiChange,
      interpretation,
    });
  };

  optionChain.forEach(row => {
    const { call: callPattern, put: putPattern } = classifyOIBuildUp(row);

    // Calls: buying = long buildup (fresh buying) or short covering (shorts buying back)
    if (callPattern?.type === 'LONG_BUILDUP') {
      add(buying, row.strike, 'CALL', callPattern, row.call.oiChange, 'Buyers accumulating calls (bullish)');
    } else if (callPattern?.type === 'SHORT_COVERING') {
      add(buying, row.strike, 'CALL', callPattern, row.call.oiChange, 'Shorts covering – buying back calls (bullish)');
    }
    // Calls: selling = short buildup (writers selling) or long unwinding (profit booking)
    if (callPattern?.type === 'SHORT_BUILDUP') {
      add(selling, row.strike, 'CALL', callPattern, row.call.oiChange, 'Writers selling calls – supply at strike (bearish)');
    } else if (callPattern?.type === 'LONG_UNWINDING') {
      add(selling, row.strike, 'CALL', callPattern, row.call.oiChange, 'Call buyers exiting / profit booking (bearish)');
    }

    // Puts: buying = long buildup (put buying) or short covering (put writers covering)
    if (putPattern?.type === 'LONG_BUILDUP') {
      add(buying, row.strike, 'PUT', putPattern, row.put.oiChange, 'Put buyers accumulating (bearish / hedge)');
    } else if (putPattern?.type === 'SHORT_COVERING') {
      add(buying, row.strike, 'PUT', putPattern, row.put.oiChange, 'Put writers covering – buying back (bullish)');
    }
    if (putPattern?.type === 'SHORT_BUILDUP') {
      add(selling, row.strike, 'PUT', putPattern, row.put.oiChange, 'Put writers selling – support building (bullish)');
    } else if (putPattern?.type === 'LONG_UNWINDING') {
      add(selling, row.strike, 'PUT', putPattern, row.put.oiChange, 'Put buyers exiting / profit booking (bullish)');
    }
  });

  buying.sort((a, b) => Math.abs(b.oiChange) - Math.abs(a.oiChange));
  selling.sort((a, b) => Math.abs(b.oiChange) - Math.abs(a.oiChange));

  return { buying, selling };
};

/**
 * Classify major OI events as ACCUMULATOR (buying) or WRITER (selling/creating)
 * Based on OI change and price change patterns
 */
export const classifyMajorOIEvents = (optionChain, previousData, threshold = 50000) => {
  if (!previousData || previousData.length === 0) return [];

  const events = [];

  // 🔥 Create lookup map ONCE
  const prevMap = new Map(
    previousData.map(r => [r.strike, r])
  );

  optionChain.forEach(currentRow => {
    const prevRow = prevMap.get(currentRow.strike);

    if (!prevRow) return;

    // Call events
    const callOIChange = currentRow.call.oi - prevRow.call.oi;
    const callPriceChange = currentRow.call.ltp - prevRow.call.ltp;

    if (Math.abs(callOIChange) > threshold) {
      let activity, signal, description;

      if (callOIChange > 0 && callPriceChange > 0) {
        activity = 'ACCUMULATOR BUYING';
        signal = 'BULLISH';
        description = 'Buyers accumulating → Support from buying';
      } else if (callOIChange > 0 && callPriceChange < 0) {
        activity = 'WRITER CREATING';
        signal = 'BEARISH';
        description = 'Sellers creating new short positions → Supply at this level';
      } else if (callOIChange < 0 && callPriceChange > 0) {
        activity = 'ACCUMULATOR EXITING';
        signal = 'BEARISH';
        description = 'Buyers closing positions → Profit booking';
      } else if (callOIChange < 0 && callPriceChange < 0) {
        activity = 'WRITER COVERING';
        signal = 'BULLISH';
        description = 'Sellers closing short positions → Covering';
      }

      events.push({
        strike: currentRow.strike,
        type: 'CALL',
        oi: currentRow.call.oi,
        oiChange: callOIChange,
        activity,
        signal,
        description,
        magnitude: Math.abs(callOIChange),
      });
    }

    // Put events
    const putOIChange = currentRow.put.oi - prevRow.put.oi;
    const putPriceChange = currentRow.put.ltp - prevRow.put.ltp;

    if (Math.abs(putOIChange) > threshold) {
      let activity, signal, description;

      if (putOIChange > 0 && putPriceChange > 0) {
        activity = 'ACCUMULATOR BUYING';
        signal = 'BEARISH';
        description = 'Buyers buying protective puts → downside hedge';
      } else if (putOIChange > 0 && putPriceChange < 0) {
        activity = 'WRITER CREATING';
        signal = 'BULLISH';
        description = 'Sellers creating new short puts → floor building';
      } else if (putOIChange < 0 && putPriceChange > 0) {
        activity = 'ACCUMULATOR EXITING';
        signal = 'BULLISH';
        description = 'Buyers closing put protection → Risk-off';
      } else if (putOIChange < 0 && putPriceChange < 0) {
        activity = 'WRITER COVERING';
        signal = 'BEARISH';
        description = 'Sellers covering short puts → Floor breaking';
      }

      events.push({
        strike: currentRow.strike,
        type: 'PUT',
        oi: currentRow.put.oi,
        oiChange: putOIChange,
        activity,
        signal,
        description,
        magnitude: Math.abs(putOIChange),
      });
    }
  });

  return events.sort((a, b) => b.magnitude - a.magnitude);
};

/**
 * Calculate market sentiment based on Call/Put OI ratio
 */
export const calculateMarketSentiment = (optionChain) => {
  if (!optionChain || optionChain.length === 0) return null;

  let callOI = 0;
  let putOI = 0;

  let callBuying = 0;
  let putBuying = 0;

  optionChain.forEach(row => {
    callOI += row.call.oi;
    putOI += row.put.oi;

    // Real call buying (OI ↑ + price ↑)
    if (row.call.oiChange > 0 && row.call.change > 0) {
      callBuying += row.call.oiChange;
    }

    // Real put buying (OI ↑ + price ↑)
    if (row.put.oiChange > 0 && row.put.change > 0) {
      putBuying += row.put.oiChange;
    }
  });

  const pcr = callOI > 0 ? putOI / callOI : 0;

  let sentiment = 'NEUTRAL';
  let description = 'Balanced structure';

  if (callBuying > putBuying * 1.2) {
    sentiment = 'BULLISH';
    description = 'Aggressive Call Buying Detected';
  }
  else if (putBuying > callBuying * 1.2) {
    sentiment = 'BEARISH';
    description = 'Aggressive Put Buying Detected';
  }
  else if (pcr > 1.2) {
    sentiment = 'BULLISH';
    description = 'Strong Put Support (PCR > 1.2)';
  }
  else if (pcr < 0.8) {
    sentiment = 'BEARISH';
    description = 'Strong Call Resistance (PCR < 0.8)';
  }

  return {
    sentiment,
    description,
    callOI,
    putOI,
    ratio: pcr.toFixed(2),
    callBuying,
    putBuying
  };
};

/**
 * Filter strikes around spot price (±10 strikes = 20 total)
 */
export const filterStrikesAroundSpot = (optionChain, spotPrice, range = 10) => {
  if (!optionChain || optionChain.length === 0 || !spotPrice) return [];

  // Find ATM strike
  const atmStrike = optionChain.reduce((prev, curr) => 
    Math.abs(curr.strike - spotPrice) < Math.abs(prev.strike - spotPrice) ? curr : prev
  );

  const atmIndex = optionChain.findIndex(row => row.strike === atmStrike.strike);
  
  // Get ±5 strikes (10 total)
  const startIndex = Math.max(0, atmIndex - range);
  const endIndex = Math.min(optionChain.length - 1, atmIndex + range);
  
  return optionChain.slice(startIndex, endIndex + 1);
};

/**
 * Compare current data with previous data to detect changes
 */
export const compareWithPrevious = (currentData, previousData) => {
  if (!previousData || previousData.length === 0) return null;

  const changes = [];
  
  const prevMap = new Map(
    previousData.map(r => [r.strike, r])
  );

  currentData.forEach(currentRow => {
    const prevRow = prevMap.get(currentRow.strike);
    
    if (!prevRow) return;

    // Call changes
    const callOIDiff = currentRow.call.oi - prevRow.call.oi;
    const callVolDiff = currentRow.call.volume - prevRow.call.volume;
    const callPriceDiff = currentRow.call.ltp - prevRow.call.ltp;
    const callIVDiff = currentRow.call.iv - prevRow.call.iv;

    // Put changes
    const putOIDiff = currentRow.put.oi - prevRow.put.oi;
    const putVolDiff = currentRow.put.volume - prevRow.put.volume;
    const putPriceDiff = currentRow.put.ltp - prevRow.put.ltp;
    const putIVDiff = currentRow.put.iv - prevRow.put.iv;

    // Only track significant changes
    if (
      Math.abs(callOIDiff) > 100 ||
      Math.abs(putOIDiff) > 100 ||
      Math.abs(callVolDiff) > 50 ||
      Math.abs(putVolDiff) > 50
    ) {
      changes.push({
        strike: currentRow.strike,
        call: {
          oiDiff: callOIDiff,
          volDiff: callVolDiff,
          priceDiff: callPriceDiff,
          ivDiff: callIVDiff,
        },
        put: {
          oiDiff: putOIDiff,
          volDiff: putVolDiff,
          priceDiff: putPriceDiff,
          ivDiff: putIVDiff,
        },
        significance: getChangeSignificance(
          callOIDiff,
          putOIDiff,
          callVolDiff,
          putVolDiff
        ),
      });
    }
  });

  return changes.sort((a, b) => b.significance - a.significance);
};

const getChangeSignificance = (callOI, putOI, callVol, putVol) => {
  return Math.abs(callOI) * 2 + Math.abs(putOI) * 2 + Math.abs(callVol) + Math.abs(putVol);
};

// ===== Gamma Exposure Map =====
export const calculateGammaExposure = (
  optionChain,
  spotPrice,
  daysToExpiry,
  lotSize = 65
) => {
  if (!optionChain || !spotPrice || !daysToExpiry) return [];

  const T = daysToExpiry / 365;
  const r = 0.06; // 6% risk-free approx

  return optionChain.map(row => {
    const callIV = (row.call.iv || 0) / 100;
    const putIV = (row.put.iv || 0) / 100;

    const callGamma = calculateGamma(spotPrice, row.strike, T, r, callIV);
    const putGamma = calculateGamma(spotPrice, row.strike, T, r, putIV);

    const callGEX =
      callGamma * row.call.oi * lotSize * spotPrice * spotPrice;

    const putGEX =
      putGamma * row.put.oi * lotSize * spotPrice * spotPrice;

    return {
      strike: row.strike,
      callGEX,
      putGEX,
      netGEX: callGEX - putGEX,
    };
  });
};
// ===== Dealer Positioning + Gamma Flip =====
export const calculateDealerPositioning = (gexData) => {
  if (!gexData || gexData.length === 0)
    return { regime: "NEUTRAL", totalGEX: 0, flipLevel: null };

  const total = gexData.reduce((sum, r) => sum + r.netGEX, 0);

  let regime = "NEUTRAL";
  if (total > 0) regime = "LONG_GAMMA";
  if (total < 0) regime = "SHORT_GAMMA";

  // Gamma Flip Level detection
  let flipLevel = null;
  for (let i = 1; i < gexData.length; i++) {
    if (
      gexData[i - 1].netGEX < 0 &&
      gexData[i].netGEX > 0
    ) {
      flipLevel = gexData[i].strike;
      break;
    }
  }

  return { regime, totalGEX: total, flipLevel };
};

// ===== Gamma Squeeze Detection =====
export const detectGammaSqueeze = (
  gexData,
  dealer,
  spotPrice
) => {
  if (!gexData || !dealer)
    return { risk: "LOW", reason: "Insufficient data" };

  const nearStrikes = gexData.filter(
    row => Math.abs(row.strike - spotPrice) <= 200
  );

  const localNet = nearStrikes.reduce(
    (sum, row) => sum + row.netGEX,
    0
  );

  if (dealer.regime === "SHORT_GAMMA" && localNet < 0) {
    return {
      risk: "HIGH",
      direction: "VOLATILE",
      reason: "Dealers short gamma near spot — squeeze risk"
    };
  }

  if (dealer.regime === "SHORT_GAMMA") {
    return {
      risk: "MEDIUM",
      direction: "UNSTABLE",
      reason: "Short gamma but not clustered"
    };
  }

  if (dealer.regime === "LONG_GAMMA") {
    return {
      risk: "LOW",
      direction: "STABLE",
      reason: "Dealers long gamma — market stabilizing"
    };
  }

  return {
    risk: "LOW",
    direction: "NEUTRAL",
    reason: "Neutral positioning"
  };
};
export default {
  parseOptionChainCSV,
  calculateMaxPain,
  calculateMaxPainWithLotSize,
  calculatePCR,
  classifyOIBuildUp,
  findSupportResistance,
  calculateVolumeOIRatio,
  detectSmartMoney,
  calculateExpectedRange,
  calculateIVPercentile,
  findOIConcentration,
  getTopOIChanges,
  getSmartMoneyPositionSummary,
  filterStrikesAroundSpot,
  compareWithPrevious,
  classifyMajorOIEvents,
  calculateMarketSentiment,
};
