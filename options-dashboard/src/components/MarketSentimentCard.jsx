import React from 'react';

const MarketSentimentCard = ({ sentiment, expiry, fileName, lastModified }) => {
  if (!sentiment) return null;

  const getSentimentColor = (signal) => {
    if (signal === 'BULLISH') return '#10b981';
    if (signal === 'BEARISH') return '#ef4444';
    return '#f59e0b';
  };

  const getSentimentIcon = (signal) => {
    if (signal === 'BULLISH') return '📈';
    if (signal === 'BEARISH') return '📉';
    return '➡️';
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <div style={styles.expiryBadge}>{expiry}</div>
        {lastModified && (
          <div style={styles.timestamp}>
            🕐 {new Date(lastModified).toLocaleTimeString()}
          </div>
        )}
      </div>

      {fileName && (
        <div style={styles.fileName}>
          📄 {fileName}
        </div>
      )}

      <div style={styles.sentimentRow}>
        <span style={styles.sentimentLabel}>Sentiment:</span>
        <div style={{
          ...styles.sentimentBadge,
          background: `${getSentimentColor(sentiment.sentiment)}20`,
          color: getSentimentColor(sentiment.sentiment),
        }}>
          {getSentimentIcon(sentiment.sentiment)} {sentiment.sentiment}
        </div>
      </div>

      <div style={styles.oiRow}>
        <div style={styles.oiItem}>
          <span style={styles.oiLabel}>Call:</span>
          <span style={styles.oiValue}>{sentiment.callOI.toLocaleString()}</span>
        </div>
        <div style={styles.divider}>|</div>
        <div style={styles.oiItem}>
          <span style={styles.oiLabel}>Put:</span>
          <span style={styles.oiValue}>{sentiment.putOI.toLocaleString()}</span>
        </div>
      </div>

      <div style={styles.ratioRow}>
        <span style={styles.ratioLabel}>P/C Ratio:</span>
        <span style={styles.ratioValue}>{sentiment.ratio}</span>
      </div>

      <div style={styles.description}>
        {sentiment.description}
      </div>
    </div>
  );
};

const styles = {
  card: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '12px',
    padding: '20px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '12px',
  },
  expiryBadge: {
    fontSize: '14px',
    fontWeight: '700',
    color: '#60a5fa',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  timestamp: {
    fontSize: '11px',
    color: '#64748b',
  },
  fileName: {
    fontSize: '12px',
    color: '#94a3b8',
    marginBottom: '12px',
    padding: '6px 10px',
    background: 'rgba(30, 41, 59, 0.5)',
    borderRadius: '6px',
  },
  sentimentRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
    marginBottom: '16px',
  },
  sentimentLabel: {
    fontSize: '13px',
    color: '#cbd5e1',
    fontWeight: '600',
  },
  sentimentBadge: {
    padding: '6px 14px',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  oiRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    marginBottom: '12px',
    padding: '12px',
    background: 'rgba(30, 41, 59, 0.3)',
    borderRadius: '8px',
  },
  oiItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
    flex: 1,
  },
  oiLabel: {
    fontSize: '11px',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  oiValue: {
    fontSize: '16px',
    fontWeight: '700',
    color: '#e2e8f0',
  },
  divider: {
    color: '#334155',
    fontSize: '18px',
  },
  ratioRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '12px',
  },
  ratioLabel: {
    fontSize: '12px',
    color: '#94a3b8',
  },
  ratioValue: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#60a5fa',
  },
  description: {
    fontSize: '12px',
    color: '#94a3b8',
    lineHeight: '1.5',
    padding: '10px',
    background: 'rgba(59, 130, 246, 0.05)',
    borderRadius: '6px',
    borderLeft: '3px solid rgba(59, 130, 246, 0.3)',
  },
};

export default MarketSentimentCard;
