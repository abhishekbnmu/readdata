import React from 'react';

const MaxPainCard = ({ maxPain, spotPrice }) => {
  if (!maxPain) return null;

  const distance = spotPrice ? ((maxPain.strike - spotPrice) / spotPrice * 100).toFixed(2) : 0;
  const direction = distance > 0 ? 'above' : 'below';

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>🎯 Max Pain Analysis</h3>
        <div style={styles.badge}>Critical Level</div>
      </div>
      
      <div style={styles.mainValue}>
        <span style={styles.label}>Max Pain Strike</span>
        <span style={styles.strike}>{maxPain.strike?.toLocaleString()}</span>
      </div>

      {spotPrice && (
        <div style={styles.comparison}>
          <div style={styles.compItem}>
            <span style={styles.compLabel}>Current Spot</span>
            <span style={styles.compValue}>{spotPrice.toLocaleString()}</span>
          </div>
          <div style={styles.compItem}>
            <span style={styles.compLabel}>Distance</span>
            <span style={{
              ...styles.compValue,
              color: Math.abs(distance) > 2 ? '#f59e0b' : '#10b981'
            }}>
              {Math.abs(distance)}% {direction}
            </span>
          </div>
        </div>
      )}

      <div style={styles.info}>
        <div style={styles.infoIcon}>💡</div>
        <div style={styles.infoText}>
          Market tends to gravitate toward Max Pain at expiry. This is where option writers lose the least amount of money.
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
    marginBottom: '20px',
  },
  title: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#f1f5f9',
    margin: 0,
  },
  badge: {
    background: 'rgba(239, 68, 68, 0.2)',
    color: '#fca5a5',
    padding: '4px 12px',
    borderRadius: '12px',
    fontSize: '12px',
    fontWeight: '600',
  },
  mainValue: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    marginBottom: '20px',
  },
  label: {
    fontSize: '14px',
    color: '#94a3b8',
  },
  strike: {
    fontSize: '36px',
    fontWeight: '700',
    color: '#60a5fa',
    letterSpacing: '-0.5px',
  },
  comparison: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '16px',
    marginBottom: '20px',
    padding: '16px',
    background: 'rgba(30, 41, 59, 0.5)',
    borderRadius: '12px',
  },
  compItem: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  compLabel: {
    fontSize: '12px',
    color: '#64748b',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  compValue: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#e2e8f0',
  },
  info: {
    display: 'flex',
    gap: '12px',
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
  },
  infoIcon: {
    fontSize: '20px',
    flexShrink: 0,
  },
  infoText: {
    fontSize: '13px',
    color: '#cbd5e1',
    lineHeight: '1.5',
  },
};

export default MaxPainCard;
