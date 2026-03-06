import React from 'react';

const SupportResistance = ({ levels, spotPrice }) => {
  if (!levels) return null;

  const { support, resistance } = levels;

  const getStrengthColor = (strength) => {
    return strength === 'STRONG' ? '#ef4444' : '#f59e0b';
  };

  return (
    <div style={styles.card}>
      <div style={styles.header}>
        <h3 style={styles.title}>📍 Support & Resistance Levels</h3>
        {spotPrice && (
          <div style={styles.spotPrice}>
            Spot: {spotPrice.toLocaleString()}
          </div>
        )}
      </div>

      <div style={styles.grid}>
        {/* Resistance */}
        <div style={styles.section}>
          <div style={styles.sectionHeader}>
            <span style={styles.sectionIcon}>⬆️</span>
            <span style={styles.sectionTitle}>Resistance</span>
          </div>
          <div style={styles.levelsList}>
            {resistance.length > 0 ? (
              resistance.map((level, index) => (
                <div key={index} style={styles.levelItem}>
                  <div style={styles.levelMain}>
                    <span style={styles.levelStrike}>{level.strike.toLocaleString()}</span>
                    <div style={{
                      ...styles.strengthBadge,
                      background: `${getStrengthColor(level.strength)}20`,
                      color: getStrengthColor(level.strength),
                    }}>
                      {level.strength}
                    </div>
                  </div>
                  <div style={styles.levelOI}>
                    Call OI: {level.oi.toLocaleString()}
                  </div>
                  {spotPrice && (
                    <div style={styles.levelDistance}>
                      {((level.strike - spotPrice) / spotPrice * 100).toFixed(2)}% away
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div style={styles.noData}>No significant resistance detected</div>
            )}
          </div>
        </div>

        {/* Support */}
        <div style={styles.section}>
          <div style={styles.sectionHeader}>
            <span style={styles.sectionIcon}>⬇️</span>
            <span style={styles.sectionTitle}>Support</span>
          </div>
          <div style={styles.levelsList}>
            {support.length > 0 ? (
              support.map((level, index) => (
                <div key={index} style={styles.levelItem}>
                  <div style={styles.levelMain}>
                    <span style={styles.levelStrike}>{level.strike.toLocaleString()}</span>
                    <div style={{
                      ...styles.strengthBadge,
                      background: `${getStrengthColor(level.strength)}20`,
                      color: getStrengthColor(level.strength),
                    }}>
                      {level.strength}
                    </div>
                  </div>
                  <div style={styles.levelOI}>
                    Put OI: {level.oi.toLocaleString()}
                  </div>
                  {spotPrice && (
                    <div style={styles.levelDistance}>
                      {((spotPrice - level.strike) / spotPrice * 100).toFixed(2)}% away
                    </div>
                  )}
                </div>
              ))
            ) : (
              <div style={styles.noData}>No significant support detected</div>
            )}
          </div>
        </div>
      </div>

      <div style={styles.info}>
        <div style={styles.infoIcon}>📌</div>
        <div style={styles.infoText}>
          High OI strikes act as magnets. Strong levels (2-3x avg OI) indicate significant institutional positions.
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
  spotPrice: {
    fontSize: '14px',
    color: '#60a5fa',
    fontWeight: '600',
    padding: '6px 12px',
    background: 'rgba(59, 130, 246, 0.1)',
    borderRadius: '8px',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: '20px',
    marginBottom: '20px',
  },
  section: {
    background: 'rgba(30, 41, 59, 0.5)',
    borderRadius: '12px',
    padding: '16px',
  },
  sectionHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '16px',
    paddingBottom: '12px',
    borderBottom: '1px solid rgba(148, 163, 184, 0.1)',
  },
  sectionIcon: {
    fontSize: '18px',
  },
  sectionTitle: {
    fontSize: '15px',
    fontWeight: '600',
    color: '#e2e8f0',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  levelsList: {
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
  },
  levelItem: {
    padding: '12px',
    background: 'rgba(15, 23, 42, 0.5)',
    borderRadius: '8px',
    border: '1px solid rgba(148, 163, 184, 0.05)',
  },
  levelMain: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: '8px',
  },
  levelStrike: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#f1f5f9',
  },
  strengthBadge: {
    padding: '3px 10px',
    borderRadius: '6px',
    fontSize: '10px',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
  },
  levelOI: {
    fontSize: '13px',
    color: '#94a3b8',
    marginBottom: '4px',
  },
  levelDistance: {
    fontSize: '12px',
    color: '#60a5fa',
    fontWeight: '600',
  },
  noData: {
    fontSize: '13px',
    color: '#64748b',
    fontStyle: 'italic',
    textAlign: 'center',
    padding: '20px',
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

export default SupportResistance;
