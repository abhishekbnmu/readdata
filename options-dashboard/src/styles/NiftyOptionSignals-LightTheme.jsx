import React from 'react';

/**
 * ═══════════════════════════════════════════════════════════
 * NIFTY OPTION SIGNAL DASHBOARD - LIGHT THEME
 * ═══════════════════════════════════════════════════════════
 * Clean white/light professional theme
 */

const NiftyOptionSignals = ({ signal, spotPrice }) => {
  if (!signal) {
    return (
      <div style={styles.card}>
        <h3 style={styles.title}>🎯 NIFTY Option Buying Engine</h3>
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

  const getMetricColor = (value, good, warn) => {
    const n = Number(value);
    if (!Number.isFinite(n)) return '#64748b';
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
              {signal.signal === 'BUY_CE' && '🚀'}
              {signal.signal === 'BUY_PE' && '📉'}
              {signal.signal === 'NO_TRADE' && '⏸️'}
            </span>
            <span style={{
              ...styles.signalText,
              color: getSignalColor(signal.signal)
            }}>
              {signal.signal === 'BUY_CE' && 'BUY CALL'}
              {signal.signal === 'BUY_PE' && 'BUY PUT'}
              {signal.signal === 'NO_TRADE' && 'NO TRADE'}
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
              background: `${confidenceInfo.color}15`,
              color: confidenceInfo.color,
              border: `2px solid ${confidenceInfo.color}40`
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
                  <div style={styles.detailValue}>₹{signal.entryPrice?.toFixed(2)}</div>
                </div>
                <div style={styles.detailItem}>
                  <div style={styles.detailLabel}>Spot Price</div>
                  <div style={styles.detailValue}>{spotPrice?.toLocaleString()}</div>
                </div>
              </div>

              {/* SL & TARGETS */}
              <div style={styles.levelsContainer}>
                <div style={{...styles.levelBox, ...styles.slBox}}>
                  <div style={styles.levelLabel}>🛑 Stoploss</div>
                  <div style={styles.levelValue}>₹{signal.stoploss}</div>
                  <div style={{...styles.levelPercent, color: '#dc2626'}}>-{((1 - signal.stoploss/signal.entryPrice) * 100).toFixed(0)}%</div>
                </div>
                <div style={{...styles.levelBox, ...styles.t1Box}}>
                  <div style={styles.levelLabel}>🎯 Target 1</div>
                  <div style={styles.levelValue}>₹{signal.target1}</div>
                  <div style={{...styles.levelPercent, color: '#16a34a'}}>+{((signal.target1/signal.entryPrice - 1) * 100).toFixed(0)}%</div>
                </div>
                <div style={{...styles.levelBox, ...styles.t2Box}}>
                  <div style={styles.levelLabel}>🚀 Target 2</div>
                  <div style={styles.levelValue}>₹{signal.target2}</div>
                  <div style={{...styles.levelPercent, color: '#059669'}}>+{((signal.target2/signal.entryPrice - 1) * 100).toFixed(0)}%</div>
                </div>
                <div style={{...styles.levelBox, ...styles.t3Box}}>
                  <div style={styles.levelLabel}>T3</div>
                  <div style={styles.levelValue}>₹{signal.target3 ?? 'N/A'}</div>
                  <div style={{...styles.levelPercent, color: '#0284c7'}}>
                    {Number.isFinite(Number(signal.target3)) ? `+${((signal.target3/signal.entryPrice - 1) * 100).toFixed(0)}%` : 'N/A'}
                  </div>
                </div>
              </div>
              {/* POSITION SIZING */}
              <div style={styles.positionBox}>
                <div style={styles.positionTitle}>📊 Position Sizing</div>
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
                    <span style={styles.positionValue}>₹{signal.totalRisk?.toLocaleString()}</span>
                  </div>
                  <div style={styles.positionItem}>
                    <span style={styles.positionLabel}>Margin Req:</span>
                    <span style={styles.positionValue}>₹{signal.marginRequired?.toLocaleString()}</span>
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
                  📅 Recommended: <strong>{signal.expiry}</strong>
                </div>
                <div style={styles.expiryReason}>{signal.expiryReason}</div>
              </div>
            </div>

            {/* STRENGTH & FACTORS */}
            <div style={styles.strengthSection}>
              <div style={{
                ...styles.strengthBadge,
                background: `${getStrengthColor(signal.strength)}10`,
                borderColor: getStrengthColor(signal.strength),
                color: getStrengthColor(signal.strength)
              }}>
                {signal.strength === 'STRONG_TREND' && '💪 STRONG TREND'}
                {signal.strength === 'MODERATE_TREND' && '📊 MODERATE TREND'}
                {signal.strength === 'WEAK_TREND' && '⚠️ WEAK TREND'}
              </div>

              {signal.factors && signal.factors.length > 0 && (
                <div style={styles.factorsBox}>
                  <div style={styles.factorsTitle}>✅ Supporting Factors:</div>
                  <div style={styles.factorsList}>
                    {signal.factors.map((factor, i) => (
                      <div key={i} style={styles.factorItem}>
                        <span style={styles.factorBullet}>•</span>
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
                <div style={styles.gammaIcon}>🔥</div>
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

        {/* NO TRADE */}
        {!isTradeSignal && (
          <div style={styles.noTradeSection}>
            <div style={styles.noTradeReason}>
              <div style={styles.reasonIcon}>ℹ️</div>
              <div style={styles.reasonText}>{signal.reason}</div>
            </div>
            
            {signal.suggestion && (
              <div style={styles.suggestion}>
                💡 <strong>Suggestion:</strong> {signal.suggestion}
              </div>
            )}

            {signal.range && (
              <div style={styles.rangeInfo}>
                📊 Range: {signal.range}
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
            <div style={styles.metricIcon}>💰</div>
            <div style={styles.metricContent}>
              <div style={styles.metricLabel}>Net Premium Flow</div>
              <div style={{
                ...styles.metricValue,
                color: signal.netFlow > 0 ? '#10b981' : signal.netFlow < 0 ? '#ef4444' : '#64748b'
              }}>
                ₹{(Math.abs(signal.netFlow) / 10000000).toFixed(1)}Cr
              </div>
              <div style={styles.metricSubtext}>
                {signal.netFlow > 0 ? '📈 Bullish Money Flow' : 
                 signal.netFlow < 0 ? '📉 Bearish Money Flow' : 
                 '➡️ Neutral Flow'}
              </div>
            </div>
          </div>
        )}

        {/* GAMMA EXPOSURE */}
        {signal.gamma && (
          <div style={styles.metricCard}>
            <div style={styles.metricIcon}>⚡</div>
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
      </div>

      {/* DISCLAIMER */}
      <div style={styles.disclaimer}>
        ⚠️ <strong>Risk Disclaimer:</strong> This is an analytical tool, not financial advice. 
        Options trading involves substantial risk. Always do your own research and risk management.
        Past signals do not guarantee future performance.
      </div>
    </div>
  );
};

// ═══════════════════════════════════════════════════════════
// LIGHT THEME STYLES
// ═══════════════════════════════════════════════════════════

const styles = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: '20px',
    marginBottom: '24px',
  },
  card: {
    background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  },
  mainSignalCard: {
    borderWidth: '3px',
    borderStyle: 'solid',
  },
  title: {
    fontSize: '20px',
    fontWeight: '700',
    color: '#1e293b',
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
    color: '#64748b',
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
    color: '#64748b',
    fontWeight: '600',
  },
  detailValue: {
    fontSize: '20px',
    fontWeight: '700',
    color: '#0f172a',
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
    background: 'rgba(239, 68, 68, 0.05)',
    border: '2px solid rgba(239, 68, 68, 0.3)',
  },
  t1Box: {
    background: 'rgba(34, 197, 94, 0.05)',
    border: '2px solid rgba(34, 197, 94, 0.3)',
  },
  t2Box: {
    background: 'rgba(16, 185, 129, 0.05)',
    border: '2px solid rgba(16, 185, 129, 0.3)',
  },
  t3Box: {
    background: 'rgba(6, 182, 212, 0.05)',
    border: '2px solid rgba(6, 182, 212, 0.3)',
  },
  levelLabel: {
    fontSize: '11px',
    fontWeight: '700',
    color: '#475569',
  },
  levelValue: {
    fontSize: '18px',
    fontWeight: '800',
    color: '#0f172a',
  },
  levelPercent: {
    fontSize: '12px',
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
    color: '#2563eb',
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
    color: '#64748b',
  },
  positionValue: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#0f172a',
  },
  expiryBox: {
    padding: '12px',
    background: 'rgba(168, 85, 247, 0.05)',
    borderRadius: '8px',
    border: '1px solid rgba(168, 85, 247, 0.2)',
  },
  expiryBadge: {
    fontSize: '14px',
    color: '#7c3aed',
    marginBottom: '4px',
  },
  expiryReason: {
    fontSize: '12px',
    color: '#64748b',
  },
  strengthSection: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
    marginTop: '20px',
    paddingTop: '20px',
    borderTop: '1px solid #e2e8f0',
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
    background: '#f8fafc',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
  },
  factorsTitle: {
    fontSize: '13px',
    fontWeight: '700',
    color: '#334155',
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
    color: '#475569',
    lineHeight: '1.5',
  },
  gammaAlert: {
    display: 'flex',
    gap: '16px',
    padding: '16px',
    background: 'linear-gradient(135deg, rgba(245, 158, 11, 0.1) 0%, rgba(239, 68, 68, 0.1) 100%)',
    borderRadius: '12px',
    border: '2px solid rgba(245, 158, 11, 0.4)',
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
    color: '#d97706',
    letterSpacing: '0.5px',
  },
  gammaMessage: {
    fontSize: '13px',
    color: '#92400e',
  },
  gammaStrike: {
    fontSize: '12px',
    color: '#78350f',
  },
  messageBox: {
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.05)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
    fontSize: '14px',
    color: '#1e40af',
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
    background: 'rgba(100, 116, 139, 0.05)',
    borderRadius: '8px',
    border: '1px solid rgba(100, 116, 139, 0.2)',
  },
  reasonIcon: {
    fontSize: '24px',
    flexShrink: 0,
  },
  reasonText: {
    fontSize: '14px',
    color: '#334155',
    lineHeight: '1.6',
  },
  suggestion: {
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.05)',
    borderRadius: '8px',
    fontSize: '13px',
    color: '#1e40af',
    border: '1px solid rgba(59, 130, 246, 0.2)',
  },
  rangeInfo: {
    padding: '12px',
    background: 'rgba(168, 85, 247, 0.05)',
    borderRadius: '8px',
    fontSize: '13px',
    color: '#6b21a8',
    border: '1px solid rgba(168, 85, 247, 0.2)',
  },
  scoreComparison: {
    padding: '16px',
    background: '#f8fafc',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
  },
  scoreTitle: {
    fontSize: '13px',
    fontWeight: '700',
    color: '#334155',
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
    color: '#64748b',
    fontWeight: '600',
    width: '70px',
  },
  scoreBar: {
    flex: 1,
    height: '24px',
    background: '#e2e8f0',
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
    color: '#0f172a',
    width: '60px',
    textAlign: 'right',
  },
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
    gap: '16px',
  },
  metricCard: {
    background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
    borderRadius: '12px',
    padding: '20px',
    border: '1px solid #e2e8f0',
    display: 'flex',
    gap: '16px',
    alignItems: 'center',
    boxShadow: '0 2px 4px -1px rgba(0, 0, 0, 0.06)',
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
    color: '#64748b',
  },
  disclaimer: {
    padding: '16px',
    background: 'rgba(245, 158, 11, 0.05)',
    borderRadius: '8px',
    border: '1px solid rgba(245, 158, 11, 0.2)',
    fontSize: '12px',
    color: '#92400e',
    lineHeight: '1.6',
  },
};

export default NiftyOptionSignals;

