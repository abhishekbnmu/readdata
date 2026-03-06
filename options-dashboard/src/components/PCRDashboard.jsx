import React from 'react';

const PCRDashboard = ({ pcr }) => {
  if (!pcr) return null;

  const getSignalColor = (signal) => {
    if (signal === 'BULLISH') return '#10b981';
    if (signal === 'BEARISH') return '#ef4444';
    return '#f59e0b';
  };

  const getRatioColor = (ratio, threshold = 1.0) => {
    if (ratio > 1.3) return '#10b981';
    if (ratio > threshold) return '#22c55e';
    if (ratio > 0.7) return '#f59e0b';
    return '#ef4444';
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>📊 Put-Call Ratio (PCR)</h3>
        <div style={{
          ...styles.signalBadge,
          background: `${getSignalColor(pcr.interpretation.signal)}20`,
          color: getSignalColor(pcr.interpretation.signal),
        }}>
          {pcr.interpretation.signal}
        </div>
      </div>

      <div style={styles.ratiosGrid}>
        <div style={styles.ratioCard}>
          <span style={styles.ratioLabel}>OI Ratio</span>
          <span style={{
            ...styles.ratioValue,
            color: getRatioColor(pcr.oiRatio)
          }}>
            {pcr.oiRatio.toFixed(2)}
          </span>
          <div style={styles.ratioBar}>
            <div style={{
              ...styles.ratioBarFill,
              width: `${Math.min((pcr.oiRatio / 2) * 100, 100)}%`,
              background: getRatioColor(pcr.oiRatio)
            }} />
          </div>
        </div>

        <div style={styles.ratioCard}>
          <span style={styles.ratioLabel}>Volume Ratio</span>
          <span style={{
            ...styles.ratioValue,
            color: getRatioColor(pcr.volumeRatio)
          }}>
            {pcr.volumeRatio.toFixed(2)}
          </span>
          <div style={styles.ratioBar}>
            <div style={{
              ...styles.ratioBarFill,
              width: `${Math.min((pcr.volumeRatio / 2) * 100, 100)}%`,
              background: getRatioColor(pcr.volumeRatio)
            }} />
          </div>
        </div>

        <div style={styles.ratioCard}>
          <span style={styles.ratioLabel}>Value Ratio</span>
          <span style={{
            ...styles.ratioValue,
            color: getRatioColor(pcr.valueRatio)
          }}>
            {pcr.valueRatio.toFixed(2)}
          </span>
          <div style={styles.ratioBar}>
            <div style={{
              ...styles.ratioBarFill,
              width: `${Math.min((pcr.valueRatio / 2) * 100, 100)}%`,
              background: getRatioColor(pcr.valueRatio)
            }} />
          </div>
        </div>
      </div>

      <div style={styles.interpretation}>
        <div style={styles.interpHeader}>Market Interpretation</div>
        <div style={styles.interpText}>{pcr.interpretation.reason}</div>
      </div>

      <div style={styles.guide}>
        <div style={styles.guideItem}>
          <div style={{ ...styles.guideDot, background: '#10b981' }} />
          <span style={styles.guideText}>PCR &gt; 1.5: Oversold (Bullish)</span>
        </div>
        <div style={styles.guideItem}>
          <div style={{ ...styles.guideDot, background: '#22c55e' }} />
          <span style={styles.guideText}>PCR &gt; 1.0: More Puts (Cautious Bullish)</span>
        </div>
        <div style={styles.guideItem}>
          <div style={{ ...styles.guideDot, background: '#f59e0b' }} />
          <span style={styles.guideText}>PCR 0.7-1.0: Neutral</span>
        </div>
        <div style={styles.guideItem}>
          <div style={{ ...styles.guideDot, background: '#ef4444' }} />
          <span style={styles.guideText}>PCR &lt; 0.7: Overbought (Bearish)</span>
        </div>
      </div>
    </div>
  );
};

const styles = {
  card: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '24px',
  },
  title: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#f1f5f9',
    margin: 0,
  },
  signalBadge: {
    padding: '6px 16px',
    borderRadius: '12px',
    fontSize: '13px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  ratiosGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(3, 1fr)',
    gap: '16px',
    marginBottom: '24px',
  },
  ratioCard: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    padding: '16px',
    background: 'rgba(30, 41, 59, 0.5)',
    borderRadius: '12px',
  },
  ratioLabel: {
    fontSize: '12px',
    color: '#94a3b8',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  ratioValue: {
    fontSize: '28px',
    fontWeight: '700',
    letterSpacing: '-0.5px',
  },
  ratioBar: {
    height: '6px',
    background: 'rgba(148, 163, 184, 0.1)',
    borderRadius: '3px',
    overflow: 'hidden',
  },
  ratioBarFill: {
    height: '100%',
    transition: 'width 0.3s ease',
    borderRadius: '3px',
  },
  interpretation: {
    padding: '16px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '12px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
    marginBottom: '20px',
  },
  interpHeader: {
    fontSize: '13px',
    color: '#60a5fa',
    fontWeight: '600',
    marginBottom: '8px',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  interpText: {
    fontSize: '15px',
    color: '#e2e8f0',
    lineHeight: '1.5',
  },
  guide: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
  },
  guideItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
  },
  guideDot: {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    flexShrink: 0,
  },
  guideText: {
    fontSize: '13px',
    color: '#cbd5e1',
  },
};

export default PCRDashboard;
