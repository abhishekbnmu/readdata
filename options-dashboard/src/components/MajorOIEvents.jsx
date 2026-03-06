import React from 'react';

const MajorOIEvents = ({ events, title = "🚨 Major OI Events" }) => {
  if (!events || events.length === 0) {
    return (
      <div style={styles.card}>
        <h3 style={styles.title}>{title}</h3>
        <p style={styles.noData}>No major OI events detected (threshold: 50,000 contracts)</p>
      </div>
    );
  }

  const getActivityIcon = (activity) => {
    if (activity.includes('ACCUMULATOR')) return '🔥';
    if (activity.includes('WRITER')) return '📝';
    return '📊';
  };

  const getActivityColor = (signal) => {
    if (signal === 'BULLISH') return '#10b981';
    if (signal === 'BEARISH') return '#ef4444';
    return '#f59e0b';
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>{title}</h3>
        <div style={styles.info}>
          Significant institutional activity detected! These are strikes where major OI changes occurred (&gt;50,000 contracts).
        </div>
      </div>

      <div style={styles.eventsList}>
        {events.map((event, index) => (
          <div key={index} style={styles.eventItem}>
            <div style={styles.eventHeader}>
              <div style={styles.strikeSection}>
                <span style={styles.strikeLabel}>Strike {event.strike.toLocaleString()}</span>
              </div>
            </div>

            <div style={styles.eventBody}>
              <div style={styles.eventRow}>
                <span style={styles.typeIcon}>
                  {event.type === 'CALL' ? '📞' : '📱'} {event.type}S
                </span>
                <span style={styles.oiValue}>
                  (OI: {event.oi.toLocaleString()})
                </span>
              </div>

              <div style={styles.eventRow}>
                <span style={styles.activityIcon}>{getActivityIcon(event.activity)}</span>
                <span style={{
                  ...styles.activityText,
                  color: getActivityColor(event.signal),
                  fontWeight: '700',
                }}>
                  {event.activity} {Math.abs(event.oiChange).toLocaleString()} contracts
                </span>
              </div>

              <div style={styles.descriptionRow}>
                <span style={styles.signalIcon}>
                  {event.signal === 'BULLISH' ? '💪' : '⚠️'}
                </span>
                <span style={styles.description}>{event.description}</span>
              </div>
            </div>

            {index < events.length - 1 && <div style={styles.divider} />}
          </div>
        ))}
      </div>

      <div style={styles.footer}>
        <div style={styles.footerIcon}>💡</div>
        <div style={styles.footerText}>
          <strong>How to interpret:</strong> ACCUMULATOR = Smart money buying/building positions | 
          WRITER = Institutions selling/creating new contracts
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
    marginBottom: '24px',
  },
  header: {
    marginBottom: '20px',
  },
  title: {
    fontSize: '20px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '12px',
  },
  info: {
    fontSize: '13px',
    color: '#94a3b8',
    lineHeight: '1.6',
    padding: '12px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
  },
  eventsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0',
    maxHeight: '600px',
    overflowY: 'auto',
  },
  eventItem: {
    padding: '16px 0',
  },
  eventHeader: {
    marginBottom: '12px',
  },
  strikeSection: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  strikeLabel: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#60a5fa',
  },
  eventBody: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    paddingLeft: '8px',
  },
  eventRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  typeIcon: {
    fontSize: '13px',
    fontWeight: '600',
    color: '#cbd5e1',
  },
  oiValue: {
    fontSize: '12px',
    color: '#64748b',
  },
  activityIcon: {
    fontSize: '16px',
  },
  activityText: {
    fontSize: '14px',
    textTransform: 'uppercase',
    letterSpacing: '0.3px',
  },
  descriptionRow: {
    display: 'flex',
    alignItems: 'flex-start',
    gap: '8px',
    paddingLeft: '24px',
  },
  signalIcon: {
    fontSize: '16px',
    flexShrink: 0,
  },
  description: {
    fontSize: '13px',
    color: '#94a3b8',
    lineHeight: '1.5',
  },
  divider: {
    height: '1px',
    background: 'rgba(148, 163, 184, 0.1)',
    marginTop: '16px',
  },
  noData: {
    fontSize: '14px',
    color: '#64748b',
    textAlign: 'center',
    padding: '40px 20px',
    fontStyle: 'italic',
  },
  footer: {
    display: 'flex',
    gap: '12px',
    padding: '16px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
    marginTop: '20px',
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

export default MajorOIEvents;
