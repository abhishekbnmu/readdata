import React from 'react';

const SmartMoneyDetector = ({ alerts }) => {
  if (!alerts || alerts.length === 0) return null;

  const getActivityColor = (activity) => {
    if (activity === 'BUILD-UP') return '#10b981';
    if (activity === 'UNWINDING') return '#ef4444';
    return '#f59e0b';
  };

  const getSignificanceBadge = (significance) => {
    const colors = {
      HIGH: { bg: '#dc262620', color: '#fca5a5', text: '🔥 HIGH' },
      MEDIUM: { bg: '#f59e0b20', color: '#fbbf24', text: '⚡ MEDIUM' },
      LOW: { bg: '#3b82f620', color: '#93c5fd', text: '💡 LOW' }
    };
    return colors[significance] || colors.MEDIUM;
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>🎯 Smart Money Detection</h3>
        <div style={styles.count}>{alerts.length} Alerts</div>
      </div>

      <div style={styles.alertsList}>
        {alerts.map((alert, index) => {
          const badge = getSignificanceBadge(alert.significance);
          return (
            <div key={index} style={styles.alertItem}>
              <div style={styles.alertHeader}>
                <div style={styles.strikeInfo}>
                  <span style={styles.strike}>{alert.strike.toLocaleString()}</span>
                  <span style={{
                    ...styles.optionType,
                    background: alert.type === 'CALL' ? '#22c55e20' : '#ef444420',
                    color: alert.type === 'CALL' ? '#86efac' : '#fca5a5',
                  }}>
                    {alert.type}
                  </span>
                </div>
                <div style={{
                  ...styles.significanceBadge,
                  background: badge.bg,
                  color: badge.color,
                }}>
                  {badge.text}
                </div>
              </div>

              <div style={styles.alertBody}>
                <div style={styles.activityRow}>
                  <span style={styles.activityLabel}>Activity:</span>
                  <span style={{
                    ...styles.activityValue,
                    color: getActivityColor(alert.activity)
                  }}>
                    {alert.activity.replace('_', ' ')}
                  </span>
                </div>
                <div style={styles.activityRow}>
                  <span style={styles.activityLabel}>Magnitude:</span>
                  <span style={styles.magnitude}>
                    {alert.magnitude.toLocaleString()} contracts
                  </span>
                </div>
              </div>

              {index < alerts.length - 1 && <div style={styles.divider} />}
            </div>
          );
        })}
      </div>

      <div style={styles.footer}>
        <div style={styles.footerIcon}>💡</div>
        <div style={styles.footerText}>
          Large OI changes and volume spikes indicate institutional activity. Monitor these levels closely.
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
  count: {
    background: 'rgba(59, 130, 246, 0.2)',
    color: '#60a5fa',
    padding: '4px 12px',
    borderRadius: '12px',
    fontSize: '13px',
    fontWeight: '600',
  },
  alertsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0',
    marginBottom: '20px',
    maxHeight: '400px',
    overflowY: 'auto',
  },
  alertItem: {
    padding: '16px 0',
  },
  alertHeader: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '12px',
  },
  strikeInfo: {
    display: 'flex',
    alignItems: 'center',
    gap: '12px',
  },
  strike: {
    fontSize: '20px',
    fontWeight: '700',
    color: '#e2e8f0',
  },
  optionType: {
    padding: '4px 10px',
    borderRadius: '6px',
    fontSize: '11px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  significanceBadge: {
    padding: '4px 12px',
    borderRadius: '8px',
    fontSize: '11px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  alertBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    paddingLeft: '12px',
  },
  activityRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  activityLabel: {
    fontSize: '13px',
    color: '#94a3b8',
    minWidth: '80px',
  },
  activityValue: {
    fontSize: '14px',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: '0.3px',
  },
  magnitude: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#cbd5e1',
  },
  divider: {
    height: '1px',
    background: 'rgba(148, 163, 184, 0.1)',
    marginTop: '16px',
  },
  footer: {
    display: 'flex',
    gap: '12px',
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
  },
  footerIcon: {
    fontSize: '20px',
    flexShrink: 0,
  },
  footerText: {
    fontSize: '13px',
    color: '#cbd5e1',
    lineHeight: '1.5',
  },
};

export default SmartMoneyDetector;
