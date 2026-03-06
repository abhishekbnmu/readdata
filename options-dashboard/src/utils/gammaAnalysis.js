/**
 * ═══════════════════════════════════════════════════════════
 * ADVANCED GAMMA EXPOSURE & DEALER POSITIONING
 * ═══════════════════════════════════════════════════════════
 * Professional market maker / dealer positioning analysis
 * using Black-Scholes Greeks calculations
 */

import { calculateGamma, calculateDelta } from './greeks';

/**
 * Calculate Gamma Exposure (GEX) with proper Black-Scholes Greeks
 * 
 * @param {Array} optionChain - Full option chain data
 * @param {number} spotPrice - Current underlying price
 * @param {number} daysToExpiry - Days until expiration
 * @param {number} lotSize - Contract size (e.g., 65 for NIFTY)
 * @param {number} riskFreeRate - Risk-free rate (default 0.05 = 5%)
 * @returns {Object} GEX data with strike-level gamma exposure
 */
export const calculateGammaExposure = (
  optionChain,
  spotPrice,
  daysToExpiry,
  lotSize = 65,
  riskFreeRate = 0.05
) => {
  const safeDte = Math.max(1, Number(daysToExpiry) || 1);
  if (!optionChain || optionChain.length === 0 || !spotPrice) {
    return {
      strikes: [],
      totalCallGamma: 0,
      totalPutGamma: 0,
      netGamma: 0,
      maxGammaStrike: null,
      gammaProfile: 'NEUTRAL'
    };
  }

  const T = safeDte / 365; // Time to expiry in years
  const strikeGammas = [];

  optionChain.forEach(row => {
    const K = row.strike;
    const callIV = (row.call.iv || 14) / 100; // IV in decimal
    const putIV = (row.put.iv || 14) / 100;

    // Calculate theoretical gamma using Black-Scholes
    const callGamma = calculateGamma(spotPrice, K, T, riskFreeRate, callIV);
    const putGamma = calculateGamma(spotPrice, K, T, riskFreeRate, putIV);

    // Gamma Exposure = Gamma × OI × Contract Size × Spot²
    // This represents the hedging flow dealers need to do
    const callGEX = callGamma * row.call.oi * lotSize * spotPrice * spotPrice * 0.01; // scale down
    const putGEX = putGamma * row.put.oi * lotSize * spotPrice * spotPrice * 0.01;

    // Net GEX: Call GEX is negative for dealers (they're short), Put GEX is positive
    const netGEX = putGEX - callGEX;

    strikeGammas.push({
      strike: K,
      callGamma,
      putGamma,
      callGEX,
      putGEX,
      netGEX,
      callOI: row.call.oi,
      putOI: row.put.oi,
    });
  });

  // Aggregate totals
  const totalCallGamma = strikeGammas.reduce((sum, s) => sum + s.callGEX, 0);
  const totalPutGamma = strikeGammas.reduce((sum, s) => sum + s.putGEX, 0);
  const netGamma = totalPutGamma - totalCallGamma;

  // Find strike with maximum gamma exposure
  const maxGammaStrike = strikeGammas.reduce((max, s) =>
    Math.abs(s.netGEX) > Math.abs(max.netGEX) ? s : max
  );

  // Determine gamma profile
  let gammaProfile = 'NEUTRAL';
  if (netGamma > totalPutGamma * 0.2) gammaProfile = 'POSITIVE'; // Put heavy
  if (netGamma < -totalCallGamma * 0.2) gammaProfile = 'NEGATIVE'; // Call heavy

  return {
    strikes: strikeGammas,
    totalCallGamma,
    totalPutGamma,
    netGamma,
    maxGammaStrike: maxGammaStrike.strike,
    gammaProfile,
    spotPrice,
    daysToExpiry,
    safeDaysToExpiry: safeDte,
  };
};

/**
 * Calculate Dealer Positioning based on Gamma Exposure
 * 
 * Dealers (market makers) are typically:
 * - SHORT options → LONG gamma when spot is near strikes
 * - LONG gamma → they buy when market falls, sell when market rises (stabilizing)
 * - SHORT gamma → they sell when market falls, buy when market rises (amplifying)
 * 
 * @param {Object} gexData - Output from calculateGammaExposure
 * @returns {Object} Dealer positioning analysis
 */
export const calculateDealerPositioning = (gexData) => {
  if (!gexData || !gexData.strikes || gexData.strikes.length === 0) {
    return {
      regime: 'NEUTRAL',
      flipLevel: null,
      description: 'Insufficient gamma data; using neutral fallback.',
    };
  }

  const { netGamma, spotPrice, maxGammaStrike } = gexData;

  // Find zero-gamma point (gamma flip level)
  // This is where dealer gamma changes from long to short
  const sortedStrikes = [...gexData.strikes].sort((a, b) => a.strike - b.strike);
  let flipLevel = null;

  for (let i = 0; i < sortedStrikes.length - 1; i++) {
    const curr = sortedStrikes[i];
    const next = sortedStrikes[i + 1];

    // Zero crossing: gamma changes sign
    if ((curr.netGEX > 0 && next.netGEX < 0) || (curr.netGEX < 0 && next.netGEX > 0)) {
      // Interpolate to find exact flip level
      flipLevel = Math.round(
        curr.strike +
          ((0 - curr.netGEX) / (next.netGEX - curr.netGEX)) * (next.strike - curr.strike)
      );
      break;
    }
  }

  // Determine dealer regime based on spot vs gamma concentration
  let regime = 'NEUTRAL';
  let description = '';

  if (Math.abs(netGamma) < Math.abs(gexData.totalPutGamma) * 0.1) {
    regime = 'NEUTRAL';
    description = 'Balanced gamma exposure. Market likely range-bound.';
  } else if (spotPrice < maxGammaStrike) {
    // Spot below max gamma strike
    if (netGamma > 0) {
      regime = 'LONG_GAMMA';
      description = 'Dealers LONG gamma. They will BUY dips, SELL rallies (stabilizing force).';
    } else {
      regime = 'SHORT_GAMMA';
      description = 'Dealers SHORT gamma. They will SELL dips, BUY rallies (amplifying moves).';
    }
  } else {
    // Spot above max gamma strike
    if (netGamma > 0) {
      regime = 'LONG_GAMMA';
      description = 'Dealers LONG gamma. Resistance to large moves in either direction.';
    } else {
      regime = 'SHORT_GAMMA';
      description = 'Dealers SHORT gamma. Potential for explosive moves if spot accelerates.';
    }
  }

  return {
    regime,
    flipLevel,
    maxGammaStrike,
    netGamma: Math.round(netGamma),
    description,
  };
};

/**
 * Detect Gamma Squeeze Risk
 * 
 * A gamma squeeze occurs when dealers are short gamma and spot approaches
 * strikes with heavy OI, forcing them to chase the market and amplify moves.
 * 
 * @param {Object} gexData - Output from calculateGammaExposure
 * @param {Object} dealer - Output from calculateDealerPositioning
 * @param {number} spotPrice - Current price
 * @returns {Object} Squeeze risk assessment
 */
export const detectGammaSqueeze = (gexData, dealer, spotPrice) => {
  if (!gexData || !dealer || !spotPrice) {
    return {
      risk: 'LOW',
      reason: 'Insufficient data for squeeze analysis',
      direction: null,
    };
  }

  const { strikes, maxGammaStrike } = gexData;
  const distanceToMaxGamma = Math.abs(spotPrice - maxGammaStrike);
  const distancePercent = (distanceToMaxGamma / spotPrice) * 100;

  // Find heavy OI strikes near spot
  const nearStrikes = strikes.filter(
    s => Math.abs(s.strike - spotPrice) <= spotPrice * 0.02 // within 2%
  );

  const heavyCallOI = nearStrikes.some(s => s.callOI > 50000);
  const heavyPutOI = nearStrikes.some(s => s.putOI > 50000);

  let risk = 'LOW';
  let reason = 'No immediate squeeze risk detected.';
  let direction = null;

  // HIGH RISK: Short gamma + spot approaching heavy OI
  if (dealer.regime === 'SHORT_GAMMA') {
    if (distancePercent < 1 && (heavyCallOI || heavyPutOI)) {
      risk = 'HIGH';
      direction = heavyCallOI ? 'UPSIDE' : 'DOWNSIDE';
      reason = `Dealers SHORT gamma with ${spotPrice} approaching heavy ${
        heavyCallOI ? 'call' : 'put'
      } OI at ${maxGammaStrike}. Explosive ${direction.toLowerCase()} potential.`;
    } else if (distancePercent < 2) {
      risk = 'MEDIUM';
      reason = `Dealers SHORT gamma. Watch for acceleration near ${maxGammaStrike}.`;
    }
  }

  // MEDIUM RISK: Long gamma but very close to flip level
  if (dealer.regime === 'LONG_GAMMA' && dealer.flipLevel) {
    const distanceToFlip = Math.abs(spotPrice - dealer.flipLevel);
    if (distanceToFlip < spotPrice * 0.005) {
      // within 0.5%
      risk = 'MEDIUM';
      reason = `Approaching gamma flip level at ${dealer.flipLevel}. Regime change imminent.`;
    }
  }

  return {
    risk,
    reason,
    direction,
    maxGammaStrike,
    distancePercent: distancePercent.toFixed(2),
  };
};
