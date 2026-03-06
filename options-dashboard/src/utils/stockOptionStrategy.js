/**
 * Stock / Index Options Strategy Engine
 * Same logic as index dashboard but for equity/stock option chains (lot size 1).
 * Produces: CALL vs PUT recommendation, best buying price (premium), target price.
 */

import {
  calculateMaxPainWithLotSize,
  calculatePCR,
  findSupportResistance,
  detectSmartMoney,
  filterStrikesAroundSpot,
  classifyOIBuildUp,
  getTopOIChanges,
} from './optionAnalysis';

const STOCK_LOT_SIZE = 1;

/**
 * Analyze option chain and generate strategy for stock/index options
 * @param {Array} optionChain - Parsed option chain (same NSE CSV format)
 * @param {number} spotPrice - Current spot price of stock/index
 * @param {string} expiryLabel - e.g. "Current Month" or "Next Month"
 * @returns {Object} Strategy with recommendation, entry, target, reasons
 */
export function generateStockStrategy(optionChain, spotPrice, expiryLabel = '') {
  if (!optionChain || optionChain.length === 0 || !spotPrice) {
    return {
      error: 'Invalid or empty option chain or spot price',
      recommendation: 'NEUTRAL',
      direction: 'NEUTRAL',
    };
  }

  const maxPain = calculateMaxPainWithLotSize(optionChain, STOCK_LOT_SIZE);
  const pcr = calculatePCR(optionChain);
  const walls = findSupportResistance(optionChain);
  const smartMoney = detectSmartMoney(optionChain);
  const focused = filterStrikesAroundSpot(optionChain, spotPrice, 8);
  const topChanges = getTopOIChanges(optionChain, 10);

  // --- Direction from PCR ---
  const pcrSignal = pcr?.interpretation?.signal || 'NEUTRAL';
  let direction = pcrSignal; // BULLISH | BEARISH | NEUTRAL

  // --- Max Pain pull: spot above maxPain → tendency to move down; below → up ---
  const maxPainStrike = maxPain?.strike ?? spotPrice;
  const distToMaxPain = ((spotPrice - maxPainStrike) / spotPrice) * 100;
  if (Math.abs(distToMaxPain) > 1.5) {
    if (distToMaxPain > 0 && direction === 'NEUTRAL') direction = 'BEARISH'; // spot above max pain
    if (distToMaxPain < 0 && direction === 'NEUTRAL') direction = 'BULLISH';
  }

  // --- Smart money bias ---
  const callBuildUp = smartMoney.filter(a => a.type === 'CALL' && a.activity === 'BUILD-UP').length;
  const putBuildUp = smartMoney.filter(a => a.type === 'PUT' && a.activity === 'BUILD-UP').length;
  if (callBuildUp > putBuildUp + 2 && direction === 'NEUTRAL') direction = 'BULLISH';
  if (putBuildUp > callBuildUp + 2 && direction === 'NEUTRAL') direction = 'BEARISH';

  // --- Recommendation ---
  let recommendation = 'NEUTRAL';
  if (direction === 'BULLISH') recommendation = 'CALL';
  if (direction === 'BEARISH') recommendation = 'PUT';

  // --- ATM row for entry premium ---
  const atmRow = focused.length > 0
    ? focused.reduce((prev, curr) =>
        Math.abs(curr.strike - spotPrice) < Math.abs(prev.strike - spotPrice) ? curr : prev
      )
    : optionChain[Math.floor(optionChain.length / 2)];

  const strikeCall = atmRow?.strike ?? spotPrice;
  const strikePut = atmRow?.strike ?? spotPrice;
  const entryPremiumCall = atmRow?.call?.ltp ?? atmRow?.call?.ask ?? 0;
  const entryPremiumPut = atmRow?.put?.ltp ?? atmRow?.put?.ask ?? 0;

  // --- Target levels from S/R ---
  const firstResistance = walls.resistance?.[0]?.strike ?? spotPrice * 1.02;
  const firstSupport = walls.support?.[0]?.strike ?? spotPrice * 0.98;
  const targetSpotUp = firstResistance > spotPrice ? firstResistance : Math.round(spotPrice * 1.02);
  const targetSpotDown = firstSupport < spotPrice ? firstSupport : Math.round(spotPrice * 0.98);

  // Target premium as multiple of entry (rough: 50–100% for OTM)
  const targetPremiumCallHint = entryPremiumCall > 0 ? (entryPremiumCall * 1.5).toFixed(2) : '—';
  const targetPremiumPutHint = entryPremiumPut > 0 ? (entryPremiumPut * 1.5).toFixed(2) : '—';

  // --- Reasons ---
  const reasons = [];
  if (pcr?.interpretation?.reason) reasons.push(`PCR: ${pcr.interpretation.reason}`);
  if (maxPain?.strike) {
    reasons.push(`Max Pain: ${maxPain.strike} (${distToMaxPain > 0 ? 'Spot above' : 'Spot below'} → ${distToMaxPain > 0 ? 'bearish pull' : 'bullish pull'})`);
  }
  if (walls.resistance?.length) reasons.push(`Resistance: ${walls.resistance.slice(0, 2).map(w => w.strike).join(', ')}`);
  if (walls.support?.length) reasons.push(`Support: ${walls.support.slice(0, 2).map(w => w.strike).join(', ')}`);
  if (smartMoney.length > 0) reasons.push(`Smart money: ${smartMoney.length} notable moves`);

  // Confidence from consistency of signals
  let confidence = 'MEDIUM';
  if (direction !== 'NEUTRAL' && pcrSignal === direction && Math.abs(distToMaxPain) > 1) confidence = 'HIGH';
  if (direction === 'NEUTRAL') confidence = 'LOW';

  return {
    recommendation,
    direction,
    expiryLabel,
    reasons,
    confidence,
    // Entry
    suggestedStrikeCall: strikeCall,
    suggestedStrikePut: strikePut,
    entryPremiumCall: entryPremiumCall > 0 ? Number(entryPremiumCall.toFixed(2)) : null,
    entryPremiumPut: entryPremiumPut > 0 ? Number(entryPremiumPut.toFixed(2)) : null,
    // Targets
    targetSpotUp,
    targetSpotDown,
    targetPremiumCallHint,
    targetPremiumPutHint,
    // Raw for display
    spotPrice,
    maxPain: maxPain?.strike,
    pcr: pcr?.oiRatio,
    support: walls.support,
    resistance: walls.resistance,
    topOIChanges: topChanges.slice(0, 5),
  };
}

export default generateStockStrategy;
