/**
 * ═══════════════════════════════════════════════════════════
 * COMPLETE LIGHT THEME FOR OPTIONS DASHBOARD
 * ═══════════════════════════════════════════════════════════
 * 
 * Replace the styles object in your Dashboard.jsx with this one
 * for a complete white/light professional theme
 */

export const lightThemeStyles = {
  // ═══════════════════════════════════════════════════════════
  // MAIN DASHBOARD CONTAINER
  // ═══════════════════════════════════════════════════════════
  dashboard: {
    minHeight: '100vh',
    background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)',
    padding: '24px',
    fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
  },

  // ═══════════════════════════════════════════════════════════
  // HEADER
  // ═══════════════════════════════════════════════════════════
  header: {
    background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
    padding: '24px',
    borderRadius: '16px',
    marginBottom: '24px',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)',
    border: '1px solid #e2e8f0',
  },

  title: {
    fontSize: '32px',
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: '8px',
    background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
  },

  subtitle: {
    fontSize: '14px',
    color: '#64748b',
    fontWeight: '500',
  },

  // ═══════════════════════════════════════════════════════════
  // FOLDER SELECTION
  // ═══════════════════════════════════════════════════════════
  folderSection: {
    background: '#ffffff',
    padding: '20px',
    borderRadius: '12px',
    marginBottom: '20px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  },

  folderButton: {
    padding: '12px 24px',
    background: 'linear-gradient(135deg, #3b82f6 0%, #2563eb 100%)',
    color: '#ffffff',
    border: 'none',
    borderRadius: '8px',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
    boxShadow: '0 4px 6px -1px rgba(59, 130, 246, 0.3)',
  },

  folderButtonHover: {
    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
    transform: 'translateY(-2px)',
    boxShadow: '0 6px 8px -1px rgba(59, 130, 246, 0.4)',
  },

  folderPath: {
    marginTop: '12px',
    padding: '12px',
    background: '#f8fafc',
    borderRadius: '6px',
    fontSize: '13px',
    color: '#475569',
    border: '1px solid #e2e8f0',
  },

  // ═══════════════════════════════════════════════════════════
  // SPOT PRICE SECTION
  // ═══════════════════════════════════════════════════════════
  spotSection: {
    background: '#ffffff',
    padding: '20px',
    borderRadius: '12px',
    marginBottom: '24px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  },

  spotLabel: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#475569',
    marginBottom: '8px',
  },

  spotInput: {
    width: '100%',
    maxWidth: '300px',
    padding: '12px 16px',
    fontSize: '16px',
    fontWeight: '700',
    color: '#0f172a',
    background: '#f8fafc',
    border: '2px solid #cbd5e1',
    borderRadius: '8px',
    outline: 'none',
    transition: 'all 0.3s ease',
  },

  spotInputFocus: {
    borderColor: '#3b82f6',
    background: '#ffffff',
    boxShadow: '0 0 0 3px rgba(59, 130, 246, 0.1)',
  },

  // ═══════════════════════════════════════════════════════════
  // CARDS (General containers)
  // ═══════════════════════════════════════════════════════════
  card: {
    background: '#ffffff',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '20px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  },

  cardTitle: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#0f172a',
    marginBottom: '16px',
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },

  cardSubtitle: {
    fontSize: '13px',
    color: '#64748b',
    marginBottom: '12px',
  },

  // ═══════════════════════════════════════════════════════════
  // TABLES
  // ═══════════════════════════════════════════════════════════
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    background: '#ffffff',
    borderRadius: '8px',
    overflow: 'hidden',
    border: '1px solid #e2e8f0',
  },

  tableHeader: {
    background: 'linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%)',
    borderBottom: '2px solid #cbd5e1',
  },

  th: {
    padding: '12px 16px',
    textAlign: 'left',
    fontSize: '12px',
    fontWeight: '700',
    color: '#475569',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    borderBottom: '2px solid #cbd5e1',
  },

  td: {
    padding: '12px 16px',
    fontSize: '14px',
    color: '#1e293b',
    borderBottom: '1px solid #f1f5f9',
  },

  tableRowHover: {
    background: '#f8fafc',
    transition: 'background 0.2s ease',
  },

  // Strike price column
  strikeCell: {
    padding: '12px 16px',
    fontSize: '15px',
    fontWeight: '700',
    color: '#0f172a',
    background: '#f8fafc',
    borderLeft: '3px solid #3b82f6',
    borderRight: '3px solid #3b82f6',
  },

  strikeCellATM: {
    background: 'rgba(59, 130, 246, 0.1)',
    borderLeft: '3px solid #2563eb',
    borderRight: '3px solid #2563eb',
    fontWeight: '800',
  },

  // ═══════════════════════════════════════════════════════════
  // BADGES & LABELS
  // ═══════════════════════════════════════════════════════════
  badge: {
    padding: '4px 12px',
    borderRadius: '6px',
    fontSize: '11px',
    fontWeight: '700',
    letterSpacing: '0.5px',
    display: 'inline-block',
  },

  badgeBullish: {
    background: 'rgba(16, 185, 129, 0.1)',
    color: '#059669',
    border: '1px solid rgba(16, 185, 129, 0.3)',
  },

  badgeBearish: {
    background: 'rgba(239, 68, 68, 0.1)',
    color: '#dc2626',
    border: '1px solid rgba(239, 68, 68, 0.3)',
  },

  badgeNeutral: {
    background: 'rgba(100, 116, 139, 0.1)',
    color: '#475569',
    border: '1px solid rgba(100, 116, 139, 0.3)',
  },

  // ═══════════════════════════════════════════════════════════
  // METRICS / STATS CARDS
  // ═══════════════════════════════════════════════════════════
  metricsGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
    gap: '16px',
    marginBottom: '24px',
  },

  metricCard: {
    background: 'linear-gradient(135deg, #ffffff 0%, #f8fafc 100%)',
    padding: '20px',
    borderRadius: '12px',
    border: '1px solid #e2e8f0',
    boxShadow: '0 2px 4px -1px rgba(0, 0, 0, 0.06)',
  },

  metricLabel: {
    fontSize: '12px',
    color: '#64748b',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    marginBottom: '8px',
  },

  metricValue: {
    fontSize: '28px',
    fontWeight: '800',
    color: '#0f172a',
    marginBottom: '4px',
  },

  metricSubtext: {
    fontSize: '13px',
    color: '#64748b',
  },

  // ═══════════════════════════════════════════════════════════
  // PCR SECTION
  // ═══════════════════════════════════════════════════════════
  pcrCard: {
    background: 'linear-gradient(135deg, #ffffff 0%, #f0f9ff 100%)',
    padding: '24px',
    borderRadius: '12px',
    border: '2px solid #bfdbfe',
    marginBottom: '24px',
  },

  pcrValue: {
    fontSize: '48px',
    fontWeight: '800',
    background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
  },

  // ═══════════════════════════════════════════════════════════
  // OI CHANGE INDICATORS
  // ═══════════════════════════════════════════════════════════
  oiPositive: {
    color: '#059669',
    fontWeight: '600',
  },

  oiNegative: {
    color: '#dc2626',
    fontWeight: '600',
  },

  oiNeutral: {
    color: '#64748b',
  },

  // ═══════════════════════════════════════════════════════════
  // BUILD-UP PATTERNS
  // ═══════════════════════════════════════════════════════════
  patternLongBuildUp: {
    padding: '4px 8px',
    background: 'rgba(16, 185, 129, 0.1)',
    color: '#059669',
    borderRadius: '4px',
    fontSize: '11px',
    fontWeight: '700',
    border: '1px solid rgba(16, 185, 129, 0.3)',
  },

  patternShortBuildUp: {
    padding: '4px 8px',
    background: 'rgba(239, 68, 68, 0.1)',
    color: '#dc2626',
    borderRadius: '4px',
    fontSize: '11px',
    fontWeight: '700',
    border: '1px solid rgba(239, 68, 68, 0.3)',
  },

  patternShortCovering: {
    padding: '4px 8px',
    background: 'rgba(34, 197, 94, 0.1)',
    color: '#16a34a',
    borderRadius: '4px',
    fontSize: '11px',
    fontWeight: '700',
    border: '1px solid rgba(34, 197, 94, 0.3)',
  },

  patternLongUnwinding: {
    padding: '4px 8px',
    background: 'rgba(251, 146, 60, 0.1)',
    color: '#ea580c',
    borderRadius: '4px',
    fontSize: '11px',
    fontWeight: '700',
    border: '1px solid rgba(251, 146, 60, 0.3)',
  },

  // ═══════════════════════════════════════════════════════════
  // MAX PAIN
  // ═══════════════════════════════════════════════════════════
  maxPainCard: {
    background: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
    padding: '20px',
    borderRadius: '12px',
    border: '2px solid #fbbf24',
    marginBottom: '20px',
  },

  maxPainValue: {
    fontSize: '36px',
    fontWeight: '800',
    color: '#92400e',
  },

  // ═══════════════════════════════════════════════════════════
  // SENTIMENT INDICATORS
  // ═══════════════════════════════════════════════════════════
  sentimentBullish: {
    padding: '12px 20px',
    background: 'linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)',
    color: '#065f46',
    borderRadius: '8px',
    fontSize: '16px',
    fontWeight: '700',
    border: '2px solid #10b981',
  },

  sentimentBearish: {
    padding: '12px 20px',
    background: 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)',
    color: '#991b1b',
    borderRadius: '8px',
    fontSize: '16px',
    fontWeight: '700',
    border: '2px solid #ef4444',
  },

  sentimentNeutral: {
    padding: '12px 20px',
    background: 'linear-gradient(135deg, #f1f5f9 0%, #e2e8f0 100%)',
    color: '#334155',
    borderRadius: '8px',
    fontSize: '16px',
    fontWeight: '700',
    border: '2px solid #94a3b8',
  },

  // ═══════════════════════════════════════════════════════════
  // SUPPORT/RESISTANCE
  // ═══════════════════════════════════════════════════════════
  supportLevel: {
    padding: '8px 12px',
    background: 'rgba(34, 197, 94, 0.1)',
    borderLeft: '4px solid #22c55e',
    marginBottom: '8px',
    borderRadius: '4px',
  },

  resistanceLevel: {
    padding: '8px 12px',
    background: 'rgba(239, 68, 68, 0.1)',
    borderLeft: '4px solid #ef4444',
    marginBottom: '8px',
    borderRadius: '4px',
  },

  // ═══════════════════════════════════════════════════════════
  // TABS (for Weekly/Monthly/Next Month)
  // ═══════════════════════════════════════════════════════════
  tabsContainer: {
    display: 'flex',
    gap: '8px',
    marginBottom: '20px',
    borderBottom: '2px solid #e2e8f0',
    paddingBottom: '0',
  },

  tab: {
    padding: '12px 24px',
    background: 'transparent',
    color: '#64748b',
    border: 'none',
    borderBottom: '3px solid transparent',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'all 0.3s ease',
  },

  tabActive: {
    color: '#3b82f6',
    borderBottom: '3px solid #3b82f6',
    background: 'rgba(59, 130, 246, 0.05)',
  },

  // ═══════════════════════════════════════════════════════════
  // LOADING STATE
  // ═══════════════════════════════════════════════════════════
  loading: {
    padding: '40px',
    textAlign: 'center',
    color: '#64748b',
    fontSize: '16px',
    background: '#ffffff',
    borderRadius: '12px',
    border: '1px solid #e2e8f0',
  },

  // ═══════════════════════════════════════════════════════════
  // INFO BOXES
  // ═══════════════════════════════════════════════════════════
  infoBox: {
    padding: '16px',
    background: 'rgba(59, 130, 246, 0.05)',
    borderRadius: '8px',
    border: '1px solid rgba(59, 130, 246, 0.2)',
    marginBottom: '16px',
  },

  infoText: {
    fontSize: '13px',
    color: '#1e40af',
    lineHeight: '1.6',
  },

  warningBox: {
    padding: '16px',
    background: 'rgba(245, 158, 11, 0.05)',
    borderRadius: '8px',
    border: '1px solid rgba(245, 158, 11, 0.2)',
    marginBottom: '16px',
  },

  warningText: {
    fontSize: '13px',
    color: '#92400e',
    lineHeight: '1.6',
  },

  // ═══════════════════════════════════════════════════════════
  // LEGEND
  // ═══════════════════════════════════════════════════════════
  legend: {
    padding: '16px',
    background: '#f8fafc',
    borderRadius: '8px',
    border: '1px solid #e2e8f0',
    marginTop: '20px',
  },

  legendTitle: {
    fontSize: '13px',
    fontWeight: '700',
    color: '#475569',
    marginBottom: '12px',
  },

  legendItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    marginBottom: '6px',
    fontSize: '12px',
    color: '#64748b',
  },

  legendDot: {
    width: '12px',
    height: '12px',
    borderRadius: '50%',
  },

  // ═══════════════════════════════════════════════════════════
  // UTILITIES
  // ═══════════════════════════════════════════════════════════
  textPrimary: {
    color: '#0f172a',
  },

  textSecondary: {
    color: '#64748b',
  },

  textSuccess: {
    color: '#059669',
  },

  textDanger: {
    color: '#dc2626',
  },

  textWarning: {
    color: '#d97706',
  },

  divider: {
    height: '1px',
    background: '#e2e8f0',
    margin: '20px 0',
  },
};

export default lightThemeStyles;
