import React from 'react';

/**
 * 
 * NIFTY OPTION SIGNAL DASHBOARD
 * 
 * Displays institutional-grade trading signals with:
 * - Silent Accumulation Detection
 * - Gap Risk Analysis
 * - Premium Flow Metrics
 * - Gamma Exposure
 */

const NiftyOptionSignals = ({ signal, spotPrice, expiry, enrichedChain, snapshotCount }) => {
  if (!signal) {
    return (
      <div style={styles.card}>
        <h3 style={styles.title}> NIFTY Option Buying Engine</h3>
        <p style={styles.noData}>No data available. Upload CSV files to generate signals.</p>
      </div>
    );
  }

  const getSignalColor = (signalType) => {
    if (signalType === 'BUY_CE') return '#10b981';
    if (signalType === 'BUY_PE') return '#ef4444';
    return '#64748b';
  };

  const getStrengthColor = (strength) => {
    if (strength === 'STRONG_TREND') return '#10b981';
    if (strength === 'MODERATE_TREND') return '#f59e0b';
    if (strength === 'WEAK_TREND') return '#f97316';
    return '#64748b';
  };

  const getConfidenceLevel = (score) => {
    if (score >= 80) return { level: 'VERY HIGH', color: '#10b981' };
    if (score >= 70) return { level: 'HIGH', color: '#22c55e' };
    if (score >= 60) return { level: 'GOOD', color: '#84cc16' };
    if (score >= 50) return { level: 'MODERATE', color: '#f59e0b' };
    if (score >= 40) return { level: 'LOW', color: '#f97316' };
    return { level: 'VERY LOW', color: '#ef4444' };
  };

  const getGapRiskColor = (probability) => {
    if (probability === 'HIGH') return '#ef4444';
    if (probability === 'MEDIUM') return '#f59e0b';
    return '#10b981';
  };

  const getMetricColor = (value, good, warn) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return '#94a3b8';
    if (n >= good) return '#10b981';
    if (n >= warn) return '#f59e0b';
    return '#ef4444';
  };

  const isTradeSignal = signal.signal === 'BUY_CE' || signal.signal === 'BUY_PE';
  const confidenceInfo = getConfidenceLevel(signal.confidence);

  return (
    <div style={styles.container}>
      
      {/* MAIN SIGNAL CARD */}
      <div style={{
        ...styles.card,
        ...styles.mainSignalCard,
        borderColor: getSignalColor(signal.signal),
      }}>
        <div style={styles.signalHeader}>
          <div style={styles.signalBadge}>
            <span style={{
              ...styles.signalIcon,
              color: getSignalColor(signal.signal)
            }}>
              {signal.signal === 'BUY_CE' && ''}
              {signal.signal === 'BUY_PE' && ''}
              {signal.signal === 'WAIT' && ''}
            </span>
            <span style={{
              ...styles.signalText,
              color: getSignalColor(signal.signal)
            }}>
              {signal.signal === 'BUY_CE' && 'BUY CALL'}
              {signal.signal === 'BUY_PE' && 'BUY PUT'}
              {signal.signal === 'WAIT' && 'WAITING FOR TRIGGER'}
            </span>
          </div>

          <div style={styles.confidenceBadge}>
            <div style={styles.confidenceLabel}>Confidence</div>
            <div style={{
              ...styles.confidenceScore,
              color: confidenceInfo.color
            }}>
              {signal.confidence}/100
            </div>
            <div style={{
              ...styles.confidenceLevel,
              background: `${confidenceInfo.color}20`,
              color: confidenceInfo.color
            }}>
              {confidenceInfo.level}
            </div>
          </div>
        </div>

        {isTradeSignal && (
          <>
            {/* STRIKE & ENTRY */}
            <div style={styles.tradeDetails}>
              <div style={styles.detailRow}>
                <div style={styles.detailItem}>
                  <div style={styles.detailLabel}>Strike Price</div>
                  <div style={styles.detailValue}>{signal.strike?.toLocaleString()}</div>
                </div>
                <div style={styles.detailItem}>
                  <div style={styles.detailLabel}>Entry Price</div>
                  <div style={styles.detailValue}>{signal.entryPrice?.toFixed(2)}</div>
                </div>
                <div style={styles.detailItem}>
                  <div style={styles.detailLabel}>Spot Price</div>
                  <div style={styles.detailValue}>{spotPrice?.toLocaleString()}</div>
                </div>
              </div>

              {/* SL & TARGETS */}
              <div style={styles.levelsContainer}>
                <div style={{...styles.levelBox, ...styles.slBox}}>
                  <div style={styles.levelLabel}> Stoploss</div>
                  <div style={styles.levelValue}>{signal.stoploss}</div>
                  <div style={styles.levelPercent}>-{((1 - signal.stoploss/signal.entryPrice) * 100).toFixed(0)}%</div>
                </div>
                <div style={{...styles.levelBox, ...styles.t1Box}}>
                  <div style={styles.levelLabel}> Target 1</div>
                  <div style={styles.levelValue}>{signal.target1}</div>
                  <div style={styles.levelPercent}>+{((signal.target1/signal.entryPrice - 1) * 100).toFixed(0)}%</div>
                </div>
                <div style={{...styles.levelBox, ...styles.t2Box}}>
                  <div style={styles.levelLabel}> Target 2</div>
                  <div style={styles.levelValue}>{signal.target2}</div>
                  <div style={styles.levelPercent}>+{((signal.target2/signal.entryPrice - 1) * 100).toFixed(0)}%</div>
                </div>
              </div>

              {/* POSITION SIZING */}
              <div style={styles.positionBox}>
                <div style={styles.positionTitle}> Position Sizing</div>
                <div style={styles.positionGrid}>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Lots:</span>
                    <span style={styles.positionValue}>{signal.lots} lot{signal.lots > 1 ? 's' : ''}</span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Risk/Reward:</span>
                    <span style={styles.positionValue}>{signal.riskReward}</span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Max Risk:</span>
                    <span style={styles.positionValue}>{signal.totalRisk?.toLocaleString()}</span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Margin Req:</span>
                    <span style={styles.positionValue}>{signal.marginRequired?.toLocaleString()}</span>
                  </div>
                </div>
                <div style={styles.positionGrid}>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Win %:</span>
                    <span style={{ ...styles.positionValue, color: getMetricColor((signal.winProbability || 0) * 100, 58, 52) }}>
                      {Number.isFinite(Number(signal.winProbability)) ? `${(signal.winProbability * 100).toFixed(1)}%` : 'N/A'}
                    </span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>RR:</span>
                    <span style={{ ...styles.positionValue, color: getMetricColor(signal.riskRewardRatio, 1.8, 1.4) }}>
                      {Number.isFinite(Number(signal.riskRewardRatio)) ? Number(signal.riskRewardRatio).toFixed(2) : signal.riskReward}
                    </span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>EV:</span>
                    <span style={{ ...styles.positionValue, color: getMetricColor(signal.expectedValue, 0.15, 0.01) }}>
                      {Number.isFinite(Number(signal.expectedValue)) ? Number(signal.expectedValue).toFixed(3) : 'N/A'}
                    </span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Kelly %:</span>
                    <span style={{ ...styles.positionValue, color: getMetricColor((signal.kellyFraction || 0) * 100, 10, 4) }}>
                      {Number.isFinite(Number(signal.kellyFraction)) ? `${(signal.kellyFraction * 100).toFixed(2)}%` : 'N/A'}
                    </span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Allocated Capital:</span>
                    <span style={styles.positionValue}>INR {Number(signal.allocatedCapital || 0).toLocaleString()}</span>
                  </div>
                </div>
              </div>

              {/* EXPIRY */}
              <div style={styles.expiryBox}>
                <div style={styles.expiryBadge}>
                   Recommended: <strong>{signal.expiry}</strong>
                </div>
                <div style={styles.expiryReason}>{signal.expiryReason}</div>
              </div>
            </div>

            {/* STRENGTH & FACTORS */}
            <div style={styles.strengthSection}>
              <div style={{
                ...styles.strengthBadge,
                background: `${getStrengthColor(signal.strength)}20`,
                borderColor: getStrengthColor(signal.strength)
              }}>
                <span style={{ color: getStrengthColor(signal.strength) }}>
                  {signal.strength === 'STRONG_TREND' && ' STRONG TREND'}
                  {signal.strength === 'MODERATE_TREND' && ' MODERATE TREND'}
                  {signal.strength === 'WEAK_TREND' && ' WEAK TREND'}
                </span>
              </div>

              {signal.factors && signal.factors.length > 0 && (
                <div style={styles.factorsBox}>
                  <div style={styles.factorsTitle}> Supporting Factors:</div>
                  <div style={styles.factorsList}>
                    {signal.factors.map((factor, i) => (
                      <div key={i} style={styles.factorItem}>
                        <span style={styles.factorBullet}></span>
                        <span style={styles.factorText}>{factor}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* GAMMA SQUEEZE ALERT */}
            {signal.gammaSqueeze && (
              <div style={styles.gammaAlert}>
                <div style={styles.gammaIcon}></div>
                <div style={styles.gammaContent}>
                  <div style={styles.gammaTitle}>GAMMA SQUEEZE DETECTED</div>
                  <div style={styles.gammaMessage}>{signal.gammaSqueeze.message}</div>
                  <div style={styles.gammaStrike}>Strike: {signal.gammaSqueeze.strike}</div>
                </div>
              </div>
            )}

            {/* MESSAGE */}
            {signal.message && (
              <div style={styles.messageBox}>
                {signal.message}
              </div>
            )}
          </>
        )}

        {/* NO TRADE - Show reason */}
        {!isTradeSignal && (
          <div style={styles.noTradeSection}>
            <div style={styles.noTradeReason}>
              <div style={styles.reasonIcon}>Info</div>
              <div style={styles.reasonText}>{signal.reason}</div>
            </div>
            
            {signal.suggestion && (
              <div style={styles.suggestion}>
                Suggestion: <strong>{signal.suggestion}</strong>
              </div>
            )}

            {signal.range && (
              <div style={styles.rangeInfo}>
                 Range: {signal.range}
              </div>
            )}

            <div style={styles.positionBox}>
              <div style={styles.positionTitle}>Institutional Filter Metrics</div>
              <div style={styles.positionGrid}>
                <div style={styles.positionItem}>
                  <span style={styles.positionLabel}>Win %:</span>
                  <span style={{ ...styles.positionValue, color: getMetricColor((signal.winProbability || 0) * 100, 58, 52) }}>
                    {Number.isFinite(Number(signal.winProbability)) ? `${(signal.winProbability * 100).toFixed(1)}%` : 'N/A'}
                  </span>
                </div>
                <div style={styles.positionItem}>
                  <span style={styles.positionLabel}>RR:</span>
                  <span style={{ ...styles.positionValue, color: getMetricColor(signal.riskRewardRatio, 1.8, 1.4) }}>
                    {Number.isFinite(Number(signal.riskRewardRatio)) ? Number(signal.riskRewardRatio).toFixed(2) : 'N/A'}
                  </span>
                </div>
                <div style={styles.positionItem}>
                  <span style={styles.positionLabel}>EV:</span>
                  <span style={{ ...styles.positionValue, color: getMetricColor(signal.expectedValue, 0.15, 0.01) }}>
                    {Number.isFinite(Number(signal.expectedValue)) ? Number(signal.expectedValue).toFixed(3) : 'N/A'}
                  </span>
                </div>
                <div style={styles.positionItem}>
                  <span style={styles.positionLabel}>Kelly %:</span>
                  <span style={{ ...styles.positionValue, color: getMetricColor((signal.kellyFraction || 0) * 100, 10, 4) }}>
                    {Number.isFinite(Number(signal.kellyFraction)) ? `${(signal.kellyFraction * 100).toFixed(2)}%` : 'N/A'}
                  </span>
                </div>
                <div style={styles.positionItem}>
                  <span style={styles.positionLabel}>Allocated Capital:</span>
                  <span style={styles.positionValue}>INR {Number(signal.allocatedCapital || 0).toLocaleString()}</span>
                </div>
              </div>
            </div>

            {/* Show scores even for NO_TRADE */}
            {signal.bullishScore !== undefined && signal.bearishScore !== undefined && (
              <div style={styles.scoreComparison}>
                <div style={styles.scoreTitle}>Market Bias Scores:</div>
                <div style={styles.scoreRow}>
                  <div style={styles.scoreItem}>
                    <span style={styles.scoreLabel}>Bullish:</span>
                    <div style={styles.scoreBar}>
                      <div style={{
                        ...styles.scoreBarFill,
                        width: `${signal.bullishScore}%`,
                        background: '#10b981'
                      }} />
                    </div>
                    <span style={styles.scoreValue}>{signal.bullishScore}/100</span>
                  </div>
                  <div style={styles.scoreItem}>
                    <span style={styles.scoreLabel}>Bearish:</span>
                    <div style={styles.scoreBar}>
                      <div style={{
                        ...styles.scoreBarFill,
                        width: `${signal.bearishScore}%`,
                        background: '#ef4444'
                      }} />
                    </div>
                    <span style={styles.scoreValue}>{signal.bearishScore}/100</span>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* INSTITUTIONAL METRICS */}
      <div style={styles.metricsGrid}>
        
        {/* NET PREMIUM FLOW */}
        {signal.netFlow !== undefined && (
          <div style={styles.metricCard}>
            <div style={styles.metricIcon}></div>
            <div style={styles.metricContent}>
              <div style={styles.metricLabel}>Net Premium Flow</div>
              <div style={{
                ...styles.metricValue,
                color: signal.netFlow > 0 ? '#10b981' : signal.netFlow < 0 ? '#ef4444' : '#64748b'
              }}>
                {(Math.abs(signal.netFlow) / 10000000).toFixed(1)}Cr
              </div>
              <div style={styles.metricSubtext}>
                {signal.netFlow > 0 ? ' Bullish Money Flow' : 
                 signal.netFlow < 0 ? ' Bearish Money Flow' : 
                 ' Neutral Flow'}
              </div>
            </div>
          </div>
        )}

        {/* GAMMA EXPOSURE */}
        {signal.gamma && (
          <div style={styles.metricCard}>
            <div style={styles.metricIcon}></div>
            <div style={styles.metricContent}>
              <div style={styles.metricLabel}>Gamma Exposure</div>
              <div style={{
                ...styles.metricValue,
                color: signal.gamma.bias === 'BULLISH_SUPPORT' ? '#10b981' : 
                       signal.gamma.bias === 'BEARISH_RESISTANCE' ? '#ef4444' : '#64748b'
              }}>
                {signal.gamma.bias.replace('_', ' ')}
              </div>
              <div style={styles.metricSubtext}>
                Net GEX: {(signal.gamma.netGEX / 1000).toFixed(0)}K
              </div>
            </div>
          </div>
        )}

        {/*  NEW: SILENT ACCUMULATION */}
        {signal.silentAccumulation?.detected && (
          <div style={{
            ...styles.metricCard,
            border: '2px solid rgba(245, 158, 11, 0.5)',
            background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(239, 68, 68, 0.1) 100%)'
          }}>
            <div style={styles.metricIcon}></div>
            <div style={styles.metricContent}>
              <div style={styles.metricLabel}>Silent Accumulation</div>
              <div style={{
                ...styles.metricValue,
                color: '#f59e0b'
              }}>
                DETECTED
              </div>
              <div style={styles.metricSubtext}>
                Score: {(signal.silentAccumulation.accumulationScore / 1000).toFixed(0)}K contracts
              </div>
              <div style={{
                fontSize: '11px',
                color: '#fbbf24',
                marginTop: '4px'
              }}>
                 Institutions building downside hedge
              </div>
            </div>
          </div>
        )}

        {/*  NEW: GAP RISK */}
        {signal.gapRisk && (
          <div style={{
            ...styles.metricCard,
            border: `2px solid ${getGapRiskColor(signal.gapRisk.probability)}`,
            background: `linear-gradient(135deg, ${getGapRiskColor(signal.gapRisk.probability)}10 0%, ${getGapRiskColor(signal.gapRisk.probability)}05 100%)`
          }}>
            <div style={styles.metricIcon}></div>
            <div style={styles.metricContent}>
              <div style={styles.metricLabel}>Overnight Gap Risk</div>
              <div style={{
                ...styles.metricValue,
                color: getGapRiskColor(signal.gapRisk.probability)
              }}>
                {signal.gapRisk.probability}
              </div>
              <div style={styles.metricSubtext}>
                Risk Score: {signal.gapRisk.gapRiskScore}/100
              </div>
              <div style={{
                fontSize: '11px',
                color: getGapRiskColor(signal.gapRisk.probability),
                marginTop: '4px'
              }}>
                {signal.gapRisk.probability === 'HIGH' && ' High gap down potential'}
                {signal.gapRisk.probability === 'MEDIUM' && ' Watch for overnight gaps'}
                {signal.gapRisk.probability === 'LOW' && ' Normal conditions'}
              </div>
            </div>
          </div>
        )}
      </div>

      {/*  BIG PLAYER ACTIVITY DETECTOR  */}
      {enrichedChain && enrichedChain.length > 0 && (() => {
        const LOT_SIZE = 65;

        //  Helpers 
        const toLots    = (qty)  => Math.round((qty || 0) / LOT_SIZE);
        const toCapital = (qty, ltp) => Math.round(toLots(qty) * LOT_SIZE * (ltp || 0));
        const fmtCr     = (n)   => {
          const abs = Math.abs(n);
          if (abs >= 10000000) return `${(abs/10000000).toFixed(1)}Cr`;
          if (abs >= 100000)   return `${(abs/100000).toFixed(1)}L`;
          if (abs >= 1000)     return `${(abs/1000).toFixed(0)}K`;
          return `${abs}`;
        };
        const fmtQty = (n) => {
          const abs = Math.abs(n || 0);
          const sign = (n||0) >= 0 ? '+' : '-';
          if (abs >= 100000) return `${sign}${(abs/100000).toFixed(1)}L`;
          if (abs >= 1000)   return `${sign}${(abs/1000).toFixed(0)}K`;
          return `${sign}${abs}`;
        };

        // Player classification by lots
        const classifyPlayer = (lots) => {
          if (lots >= 2000) return { label: 'FII / Institution',    color: '#7c3aed', icon: '' };
          if (lots >= 500)  return { label: 'Large Prop / Fund',    color: '#dc2626', icon: '' };
          if (lots >= 200)  return { label: 'Large HNI / Prop',     color: '#ea580c', icon: '' };
          if (lots >= 100)  return { label: 'HNI Trader',           color: '#d97706', icon: '' };
          if (lots >= 50)   return { label: 'Active Trader',        color: '#65a30d', icon: '' };
          return             { label: 'Retail / Small',             color: '#64748b', icon: '' };
        };

        // Conviction based on price vs premium paid
        const getConviction = (currentLtp, entryLtp) => {
          if (!entryLtp || entryLtp === 0) return null;
          const pnlPct = ((currentLtp - entryLtp) / entryLtp) * 100;
          if (pnlPct < -15) return { text: 'HOLDING LOSS (-15%+)  VERY STRONG CONVICTION', color: '#ef4444' };
          if (pnlPct < -8)  return { text: 'HOLDING SMALL LOSS  STRONG CONVICTION',        color: '#f97316' };
          if (pnlPct < 0)   return { text: 'SLIGHT LOSS  WATCHING',                        color: '#f59e0b' };
          if (pnlPct > 15)  return { text: 'IN PROFIT (+15%+)  MAY EXIT SOON',             color: '#10b981' };
          return               { text: 'NEAR ENTRY  NEUTRAL',                              color: '#94a3b8' };
        };

        //  Build activity rows for ALL strikes 
        const allStrikes = [...enrichedChain].sort((a,b) => a.strike - b.strike);
        const hasSnapshot = snapshotCount > 1;

        // For snapshot delta use snapshotOIChange, for baseline use baselineOIChange
        // Both are in SHARES  divide by 65 to get lots
        const buildActivityRows = (useBaseline) => {
          const rows = [];
          allStrikes.forEach(r => {
            const callQty = useBaseline
              ? (r.call.baselineOIChange || 0)
              : (r.call.snapshotOIChange || 0);
            const putQty  = useBaseline
              ? (r.put.baselineOIChange  || 0)
              : (r.put.snapshotOIChange  || 0);

            const callLots = toLots(Math.abs(callQty));
            const putLots  = toLots(Math.abs(putQty));

            // Only show strikes with meaningful activity (50 lots)
            if (callLots >= 50) {
              rows.push({
                strike:    r.strike,
                type:      'CE',
                qty:       callQty,
                lots:      callQty >= 0 ? callLots : -callLots,
                capital:   toCapital(Math.abs(callQty), r.call.ltp),
                ltp:       r.call.ltp,
                activity:  callQty >= 0 ? 'BUILD-UP' : 'UNWINDING',
                direction: callQty >= 0 ? 'BULLISH'  : 'BEARISH_EXIT',
                player:    classifyPlayer(callLots),
              });
            }
            if (putLots >= 50) {
              rows.push({
                strike:    r.strike,
                type:      'PE',
                qty:       putQty,
                lots:      putQty >= 0 ? putLots : -putLots,
                capital:   toCapital(Math.abs(putQty), r.put.ltp),
                ltp:       r.put.ltp,
                activity:  putQty >= 0 ? 'BUILD-UP' : 'UNWINDING',
                direction: putQty >= 0 ? 'BEARISH'  : 'BULLISH_EXIT',
                player:    classifyPlayer(putLots),
              });
            }
          });
          // Sort by absolute lots descending
          return rows.sort((a,b) => Math.abs(b.lots) - Math.abs(a.lots));
        };

        const snapRows = hasSnapshot ? buildActivityRows(false) : [];
        const baseRows = buildActivityRows(true);

        //  Totals for summary bar 
        const totalSnapCallQty = allStrikes.reduce((s,r) => s+(r.call.snapshotOIChange||0),0);
        const totalSnapPutQty  = allStrikes.reduce((s,r) => s+(r.put.snapshotOIChange||0),0);
        const totalBaseCallQty = allStrikes.reduce((s,r) => s+(r.call.baselineOIChange||0),0);
        const totalBasePutQty  = allStrikes.reduce((s,r) => s+(r.put.baselineOIChange||0),0);

        //  Activity Row Renderer 
        const ActivityRow = ({ row, highlight }) => {
          const isBuild    = row.activity === 'BUILD-UP';
          const isBullish  = row.direction === 'BULLISH' || row.direction === 'BULLISH_EXIT';
          const dirColor   = row.type === 'CE'
            ? (isBuild ? '#10b981' : '#ef4444')
            : (isBuild ? '#ef4444' : '#10b981');
          const bgColor    = highlight ? 'rgba(124,58,237,0.12)' : 'rgba(30,41,59,0.5)';
          const isHuge     = Math.abs(row.lots) >= 500;
          const isLarge    = Math.abs(row.lots) >= 200;

          return (
            <div style={{
              ...bpStyles.actRow,
              background: bgColor,
              borderLeft: `3px solid ${row.player.color}`,
              border: isHuge ? `1px solid ${row.player.color}` : '1px solid rgba(148,163,184,0.08)',
            }}>
              {/* Strike + Type */}
              <div style={bpStyles.actStrike}>
                <span style={{fontSize:'15px',fontWeight:'800',color:'#f1f5f9'}}>{row.strike}</span>
                <span style={{
                  fontSize:'11px', fontWeight:'800', padding:'2px 6px',
                  borderRadius:'4px', marginLeft:'4px',
                  background: row.type==='CE' ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                  color: row.type==='CE' ? '#10b981' : '#ef4444',
                }}>{row.type}</span>
                {isHuge  && <span style={{fontSize:'13px',marginLeft:'4px'}}></span>}
                {isLarge && !isHuge && <span style={{fontSize:'13px',marginLeft:'4px'}}></span>}
              </div>

              {/* Lots */}
              <div style={bpStyles.actLots}>
                <div style={{fontSize:'11px',color:'#64748b'}}>LOTS</div>
                <div style={{fontSize:'14px',fontWeight:'800',color:dirColor}}>
                  {row.lots >= 0 ? '+' : ''}{row.lots.toLocaleString()}
                </div>
              </div>

              {/* Raw Qty */}
              <div style={bpStyles.actQty}>
                <div style={{fontSize:'11px',color:'#64748b'}}>QTY (shares)</div>
                <div style={{fontSize:'12px',fontWeight:'600',color:'#94a3b8'}}>
                  {fmtQty(row.qty)}
                </div>
              </div>

              {/* Capital */}
              <div style={bpStyles.actCapital}>
                <div style={{fontSize:'11px',color:'#64748b'}}>CAPITAL</div>
                <div style={{fontSize:'13px',fontWeight:'700',color:'#fbbf24'}}>
                  {fmtCr(row.capital)}
                </div>
              </div>

              {/* LTP */}
              <div style={bpStyles.actLtp}>
                <div style={{fontSize:'11px',color:'#64748b'}}>LTP</div>
                <div style={{fontSize:'13px',fontWeight:'700',color:'#e2e8f0'}}>
                  {row.ltp}
                </div>
              </div>

              {/* Activity */}
              <div style={bpStyles.actActivity}>
                <div style={{fontSize:'11px',color:'#64748b'}}>ACTIVITY</div>
                <div style={{
                  fontSize:'11px', fontWeight:'700', padding:'2px 6px',
                  borderRadius:'4px',
                  background: isBuild ? 'rgba(16,185,129,0.15)' : 'rgba(239,68,68,0.15)',
                  color: isBuild ? '#10b981' : '#ef4444',
                }}>
                  {isBuild ? ' BUILD-UP' : ' UNWINDING'}
                </div>
              </div>

              {/* Player */}
              <div style={bpStyles.actPlayer}>
                <div style={{fontSize:'11px',color:'#64748b'}}>PLAYER</div>
                <div style={{fontSize:'11px',fontWeight:'700',color:row.player.color}}>
                  {row.player.icon} {row.player.label}
                </div>
              </div>
            </div>
          );
        };

        return (
          <div style={bpStyles.panel}>

            {/*  PANEL HEADER  */}
            <div style={bpStyles.header}>
              <div style={{display:'flex',alignItems:'center',gap:'10px',flexWrap:'wrap'}}>
                <span style={bpStyles.headerTitle}> BIG PLAYER ACTIVITY DETECTOR</span>
                <span style={bpStyles.expiryBadge}>{expiry || 'WEEKLY'}</span>
                {!hasSnapshot && (
                  <span style={bpStyles.warnNote}> First load  baseline only. Refresh for snapshot delta.</span>
                )}
              </div>
              <div style={{fontSize:'11px',color:'#64748b',marginTop:'4px'}}>
                Quantity  {LOT_SIZE} = Lots &nbsp;|&nbsp; Lots  {LOT_SIZE}  LTP = Capital deployed
              </div>
            </div>

            {/*  PLAYER LEGEND  */}
            <div style={bpStyles.legend}>
              {[
                {icon:'',label:'FII/Inst 2000+ lots',  color:'#7c3aed'},
                {icon:'',label:'Prop/Fund 500+ lots',  color:'#dc2626'},
                {icon:'',label:'Large HNI 200+ lots',  color:'#ea580c'},
                {icon:'',label:'HNI 100+ lots',        color:'#d97706'},
                {icon:'',label:'Active 50+ lots',      color:'#65a30d'},
              ].map(p => (
                <div key={p.label} style={{...bpStyles.legendItem, borderColor: p.color}}>
                  <span>{p.icon}</span>
                  <span style={{color: p.color, fontSize:'10px', fontWeight:'700'}}>{p.label}</span>
                </div>
              ))}
            </div>

            {/*  SUMMARY BAR  */}
            <div style={bpStyles.summaryBar}>
              <div style={bpStyles.summaryItem}>
                <span style={bpStyles.summaryLabel}> Since Open  Call OI</span>
                <span style={{...bpStyles.summaryVal, color: totalBaseCallQty>=0?'#10b981':'#ef4444'}}>
                  {fmtQty(totalBaseCallQty)} &nbsp;
                  <span style={{color:'#64748b',fontWeight:'400'}}>
                    ({toLots(Math.abs(totalBaseCallQty)).toLocaleString()} lots)
                  </span>
                </span>
              </div>
              <div style={bpStyles.summaryItem}>
                <span style={bpStyles.summaryLabel}> Since Open  Put OI</span>
                <span style={{...bpStyles.summaryVal, color: totalBasePutQty>=0?'#ef4444':'#10b981'}}>
                  {fmtQty(totalBasePutQty)} &nbsp;
                  <span style={{color:'#64748b',fontWeight:'400'}}>
                    ({toLots(Math.abs(totalBasePutQty)).toLocaleString()} lots)
                  </span>
                </span>
              </div>
              {hasSnapshot && <>
                <div style={bpStyles.summaryItem}>
                  <span style={bpStyles.summaryLabel}> Last Snapshot  Call OI</span>
                  <span style={{...bpStyles.summaryVal, color: totalSnapCallQty>=0?'#10b981':'#ef4444'}}>
                    {fmtQty(totalSnapCallQty)} &nbsp;
                    <span style={{color:'#64748b',fontWeight:'400'}}>
                      ({toLots(Math.abs(totalSnapCallQty)).toLocaleString()} lots)
                    </span>
                  </span>
                </div>
                <div style={bpStyles.summaryItem}>
                  <span style={bpStyles.summaryLabel}> Last Snapshot  Put OI</span>
                  <span style={{...bpStyles.summaryVal, color: totalSnapPutQty>=0?'#ef4444':'#10b981'}}>
                    {fmtQty(totalSnapPutQty)} &nbsp;
                    <span style={{color:'#64748b',fontWeight:'400'}}>
                      ({toLots(Math.abs(totalSnapPutQty)).toLocaleString()} lots)
                    </span>
                  </span>
                </div>
              </>}
            </div>

            {/*  SNAPSHOT ACTIVITY TABLE (last 15 min)  */}
            {hasSnapshot && (
              <div style={bpStyles.section}>
                <div style={bpStyles.sectionTitle}>
                   LAST SNAPSHOT  Strike-wise Big Player Activity
                  <span style={bpStyles.sectionNote}>sorted by lots (largest first)</span>
                </div>
                <div style={bpStyles.tableHeader}>
                  <span style={{width:'120px'}}>STRIKE</span>
                  <span style={{width:'90px'}}>LOTS</span>
                  <span style={{width:'90px'}}>QTY</span>
                  <span style={{width:'100px'}}>CAPITAL</span>
                  <span style={{width:'70px'}}>LTP</span>
                  <span style={{width:'110px'}}>ACTIVITY</span>
                  <span style={{flex:1}}>PLAYER TYPE</span>
                </div>
                {snapRows.slice(0,10).map((row,i) => (
                  <ActivityRow key={`${row.strike}-${row.type}-snap`} row={row} highlight={i<3} />
                ))}
                {snapRows.length === 0 && (
                  <div style={bpStyles.noActivity}>No significant activity (50+ lots) detected in this snapshot</div>
                )}
              </div>
            )}

            {!hasSnapshot && (
              <div style={bpStyles.waitBox}>
                <div style={{fontSize:'20px',marginBottom:'8px'}}></div>
                <div style={{fontSize:'13px',fontWeight:'700',color:'#f1f5f9',marginBottom:'4px'}}>
                  Snapshot delta not yet available
                </div>
                <div style={{fontSize:'12px',color:'#64748b'}}>
                  Download next CSV  click  Refresh Data  this section shows which strikes had BIG PLAYER activity in last 15 min
                </div>
              </div>
            )}

            {/*  BASELINE ACTIVITY TABLE (since 9:15 AM)  */}
            {baseRows.length > 0 && (
              <div style={bpStyles.section}>
                <div style={bpStyles.sectionTitle}>
                   SINCE OPEN (9:15 AM)  Strike-wise Accumulation
                  <span style={bpStyles.sectionNote}>sorted by lots (largest first)</span>
                </div>
                <div style={bpStyles.tableHeader}>
                  <span style={{width:'120px'}}>STRIKE</span>
                  <span style={{width:'90px'}}>LOTS</span>
                  <span style={{width:'90px'}}>QTY</span>
                  <span style={{width:'100px'}}>CAPITAL</span>
                  <span style={{width:'70px'}}>LTP</span>
                  <span style={{width:'110px'}}>ACTIVITY</span>
                  <span style={{flex:1}}>PLAYER TYPE</span>
                </div>
                {baseRows.slice(0,15).map((row,i) => (
                  <ActivityRow key={`${row.strike}-${row.type}-base`} row={row} highlight={i<3} />
                ))}
              </div>
            )}

            {/*  HOW TO READ THIS  */}
            <div style={bpStyles.howTo}>
              <div style={{fontWeight:'700',color:'#a78bfa',marginBottom:'8px',fontSize:'13px'}}>
                 How to Read This Like a Professional
              </div>
              <div style={bpStyles.howToGrid}>
                <div style={bpStyles.howToItem}>
                  <span style={{color:'#10b981',fontWeight:'700'}}> BUILD-UP + CE</span>
                  <span style={{color:'#94a3b8'}}> Call buying / writing. Check if price rising (buying) or falling (writing trap)</span>
                </div>
                <div style={bpStyles.howToItem}>
                  <span style={{color:'#ef4444',fontWeight:'700'}}> BUILD-UP + PE</span>
                  <span style={{color:'#94a3b8'}}> Put buying (bearish bet or hedge). Big lots = strong downside view or portfolio protection</span>
                </div>
                <div style={bpStyles.howToItem}>
                  <span style={{color:'#f59e0b',fontWeight:'700'}}> UNWINDING + CE</span>
                  <span style={{color:'#94a3b8'}}> Call sellers exiting. Resistance weakening. Possible breakout above this strike</span>
                </div>
                <div style={bpStyles.howToItem}>
                  <span style={{color:'#f59e0b',fontWeight:'700'}}> UNWINDING + PE</span>
                  <span style={{color:'#94a3b8'}}> Put buyers exiting / profit booking. Support strengthening. Bounce likely</span>
                </div>
                <div style={bpStyles.howToItem}>
                  <span style={{color:'#7c3aed',fontWeight:'700'}}> 2000+ lots at one strike</span>
                  <span style={{color:'#94a3b8'}}> FII level. This strike IS the market's opinion. Do NOT trade against it</span>
                </div>
                <div style={bpStyles.howToItem}>
                  <span style={{color:'#dc2626',fontWeight:'700'}}> 500+ lots holding loss</span>
                  <span style={{color:'#94a3b8'}}> Strong conviction. They see something you don't. Watch for follow-through</span>
                </div>
              </div>
            </div>

          </div>
        );
      })()}

      {/* DISCLAIMER */}
      <div style={styles.disclaimer}>
         <strong>Risk Disclaimer:</strong> This is an analytical tool, not financial advice. 
        Options trading involves substantial risk. Always do your own research and risk management.
        Past signals do not guarantee future performance.
      </div>
    </div>
  );
};

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    marginBottom: '24px',
  },
  card: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
  },
  mainSignalCard: {
    borderWidth: '3px',
    borderStyle: 'solid',
  },
  title: {
    fontSize: '20px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '12px',
  },
  noData: {
    fontSize: '14px',
    color: '#64748b',
    textAlign: 'center',
    padding: '20px',
  },
  signalHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '24px',
    flexWrap: 'wrap',
    gap: '16px',
  },
  signalBadge: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  signalIcon: {
    fontSize: '32px',
  },
  signalText: {
    fontSize: '28px',
    fontWeight: '800',
    letterSpacing: '1px',
  },
  confidenceBadge: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'flex-end',
    gap: '4px',
  },
  confidenceLabel: {
    fontSize: '11px',
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  confidenceScore: {
    fontSize: '32px',
    fontWeight: '800',
  },
  confidenceLevel: {
    padding: '4px 12px',
    borderRadius: '6px',
    fontSize: '11px',
    fontWeight: '700',
    letterSpacing: '0.5px',
  },
  tradeDetails: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
  },
  detailRow: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
    gap: '16px',
  },
  detailItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  detailLabel: {
    fontSize: '12px',
    color: '#94a3b8',
    fontWeight: '600',
  },
  detailValue: {
    fontSize: '20px',
    fontWeight: '700',
    color: '#e2e8f0',
  },
  levelsContainer: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
    gap: '12px',
  },
  levelBox: {
    padding: '16px',
    borderRadius: '12px',
    display: 'flex',
    flexDirection: 'column',
    gap: '6px',
  },
  slBox: {
    background: 'rgba(239, 68, 68, 0.1)',
    border: '2px solid rgba(239, 68, 68, 0.3)',
  },
  t1Box: {
    background: 'rgba(34, 197, 94, 0.1)',
    border: '2px solid rgba(34, 197, 94, 0.3)',
  },
  t2Box: {
    background: 'rgba(16, 185, 129, 0.1)',
    border: '2px solid rgba(16, 185, 129, 0.3)',
  },
  levelLabel: {
    fontSize: '11px',
    fontWeight: '700',
    color: '#cbd5e1',
  },
  levelValue: {
    fontSize: '18px',
    fontWeight: '800',
    color: '#f1f5f9',
  },
  levelPercent: {
    fontSize: '12px',
    color: '#94a3b8',
    fontWeight: '600',
  },
  positionBox: {
    padding: '16px',
    background: 'rgba(59, 130, 246, 0.05)',
    borderRadius: '12px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
  },
  positionTitle: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#60a5fa',
    marginBottom: '12px',
  },
  positionGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
    gap: '12px',
  },
  positionItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  positionLabel: {
    fontSize: '11px',
    color: '#94a3b8',
  },
  positionValue: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#e2e8f0',
  },
  expiryBox: {
    padding: '12px',
    background: 'rgba(168, 85, 247, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(168, 85, 247, 0.3)',
  },
  expiryBadge: {
    fontSize: '14px',
    color: '#c084fc',
    marginBottom: '4px',
  },
  expiryReason: {
    fontSize: '12px',
    color: '#94a3b8',
  },
  strengthSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    marginTop: '20px',
    paddingTop: '20px',
    borderTop: '1px solid rgba(148, 163, 184, 0.1)',
  },
  strengthBadge: {
    padding: '12px 20px',
    borderRadius: '8px',
    fontSize: '16px',
    fontWeight: '700',
    textAlign: 'center',
    border: '2px solid',
  },
  factorsBox: {
    padding: '16px',
    background: 'rgba(30, 41, 59, 0.5)',
    borderRadius: '8px',
  },
  factorsTitle: {
    fontSize: '13px',
    fontWeight: '700',
    color: '#cbd5e1',
    marginBottom: '12px',
  },
  factorsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  factorItem: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
  },
  factorBullet: {
    color: '#10b981',
    fontSize: '16px',
    fontWeight: '700',
  },
  factorText: {
    fontSize: '13px',
    color: '#cbd5e1',
    lineHeight: '1.5',
  },
  gammaAlert: {
    display: 'flex',
    gap: '16px',
    padding: '16px',
    background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.2) 0%, rgba(239, 68, 68, 0.2) 100%)',
    borderRadius: '12px',
    border: '2px solid rgba(245, 158, 11, 0.5)',
    marginTop: '20px',
  },
  gammaIcon: {
    fontSize: '32px',
    flexShrink: 0,
  },
  gammaContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  gammaTitle: {
    fontSize: '14px',
    fontWeight: '800',
    color: '#fbbf24',
    letterSpacing: '0.5px',
  },
  gammaMessage: {
    fontSize: '13px',
    color: '#fcd34d',
  },
  gammaStrike: {
    fontSize: '12px',
    color: '#fde68a',
  },
  messageBox: {
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.3)',
    fontSize: '14px',
    color: '#93c5fd',
    marginTop: '16px',
  },
  noTradeSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    marginTop: '16px',
  },
  noTradeReason: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '12px',
    padding: '16px',
    background: 'rgba(100, 116, 139, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(100, 116, 139, 0.3)',
  },
  reasonIcon: {
    fontSize: '24px',
    flexShrink: 0,
  },
  reasonText: {
    fontSize: '14px',
    color: '#cbd5e1',
    lineHeight: '1.6',
  },
  suggestion: {
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    fontSize: '13px',
    color: '#93c5fd',
  },
  rangeInfo: {
    padding: '12px',
    background: 'rgba(168, 85, 247, 0.1)',
    borderRadius: '8px',
    fontSize: '13px',
    color: '#c084fc',
  },
  scoreComparison: {
    padding: '16px',
    background: 'rgba(30, 41, 59, 0.5)',
    borderRadius: '8px',
  },
  scoreTitle: {
    fontSize: '13px',
    fontWeight: '700',
    color: '#cbd5e1',
    marginBottom: '12px',
  },
  scoreRow: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  scoreItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  scoreLabel: {
    fontSize: '13px',
    color: '#94a3b8',
    fontWeight: '600',
    width: '70px',
  },
  scoreBar: {
    flex: 1,
    height: '24px',
    background: 'rgba(30, 41, 59, 0.5)',
    borderRadius: '12px',
    overflow: 'hidden',
  },
  scoreBarFill: {
    height: '100%',
    transition: 'width 0.5s ease',
  },
  scoreValue: {
    fontSize: '13px',
    fontWeight: '700',
    color: '#e2e8f0',
    width: '60px',
    textAlign: 'right',
  },
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
    gap: '16px',
  },
  metricCard: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '12px',
    padding: '20px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    display: 'flex',
    gap: '16px',
    alignItems: 'center',
  },
  metricIcon: {
    fontSize: '32px',
    flexShrink: 0,
  },
  metricContent: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  metricLabel: {
    fontSize: '11px',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  metricValue: {
    fontSize: '20px',
    fontWeight: '800',
  },
  metricSubtext: {
    fontSize: '12px',
    color: '#94a3b8',
  },
  disclaimer: {
    padding: '16px',
    background: 'rgba(245, 158, 11, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(245, 158, 11, 0.3)',
    fontSize: '12px',
    color: '#fbbf24',
    lineHeight: '1.6',
  },
};

//  Big Player Activity Detector styles 
const bpStyles = {
  panel:        { background:'linear-gradient(135deg,#0a0e1a 0%,#1a1a2e 100%)', border:'1px solid rgba(124,58,237,0.3)', borderRadius:'16px', padding:'24px', marginBottom:'20px' },
  header:       { marginBottom:'16px' },
  headerTitle:  { fontSize:'16px', fontWeight:'900', color:'#a78bfa', letterSpacing:'0.5px' },
  expiryBadge:  { fontSize:'11px', padding:'3px 10px', background:'rgba(124,58,237,0.2)', borderRadius:'20px', color:'#818cf8', fontWeight:'700' },
  warnNote:     { fontSize:'11px', color:'#fbbf24', fontWeight:'600' },

  legend:       { display:'flex', flexWrap:'wrap', gap:'8px', marginBottom:'16px' },
  legendItem:   { display:'flex', alignItems:'center', gap:'5px', padding:'4px 10px', borderRadius:'20px', border:'1px solid', background:'rgba(30,41,59,0.5)', fontSize:'10px' },

  summaryBar:   { display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))', gap:'10px', marginBottom:'20px', background:'rgba(30,41,59,0.4)', borderRadius:'10px', padding:'14px' },
  summaryItem:  { display:'flex', flexDirection:'column', gap:'3px' },
  summaryLabel: { fontSize:'10px', color:'#64748b', fontWeight:'700', textTransform:'uppercase' },
  summaryVal:   { fontSize:'13px', fontWeight:'800' },

  section:      { marginBottom:'20px' },
  sectionTitle: { fontSize:'13px', fontWeight:'800', color:'#e2e8f0', marginBottom:'10px', display:'flex', alignItems:'center', gap:'10px' },
  sectionNote:  { fontSize:'10px', color:'#64748b', fontWeight:'400' },

  tableHeader:  { display:'flex', alignItems:'center', gap:'8px', padding:'6px 12px', background:'rgba(15,23,42,0.8)', borderRadius:'6px', marginBottom:'6px', fontSize:'10px', fontWeight:'700', color:'#64748b', textTransform:'uppercase', letterSpacing:'0.5px' },

  actRow:       { display:'flex', alignItems:'center', gap:'8px', padding:'10px 12px', borderRadius:'8px', marginBottom:'5px', flexWrap:'wrap' },
  actStrike:    { width:'120px', display:'flex', alignItems:'center', flexWrap:'wrap', gap:'2px' },
  actLots:      { width:'90px' },
  actQty:       { width:'90px' },
  actCapital:   { width:'100px' },
  actLtp:       { width:'70px' },
  actActivity:  { width:'110px' },
  actPlayer:    { flex:1, minWidth:'120px' },

  waitBox:      { textAlign:'center', padding:'28px', background:'rgba(30,41,59,0.4)', borderRadius:'12px', marginBottom:'16px', border:'1px dashed rgba(148,163,184,0.2)' },
  noActivity:   { fontSize:'12px', color:'#64748b', padding:'16px', textAlign:'center', fontStyle:'italic' },

  howTo:        { background:'rgba(124,58,237,0.07)', borderRadius:'12px', padding:'16px', border:'1px solid rgba(124,58,237,0.15)', marginTop:'8px' },
  howToGrid:    { display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(280px,1fr))', gap:'8px' },
  howToItem:    { display:'flex', flexDirection:'column', gap:'2px', fontSize:'11px', padding:'6px 0' },
};

export default NiftyOptionSignals;


