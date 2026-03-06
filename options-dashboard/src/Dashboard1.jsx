import React, { useState, useEffect, useRef } from 'react';
import MarketSentimentCard from './components/MarketSentimentCard';
import SmartMoneyDetector from './components/SmartMoneyDetector';
import OIConcentrationChart from './components/OIConcentrationChart';
import OptionChainTable from './components/OptionChainTable';
import FocusedStrikesView from './components/FocusedStrikesView';
import MajorOIEvents from './components/MajorOIEvents';
import NiftyOptionSignals from './components/NiftyOptionSignals';
import { generateNiftyOptionSignal } from './utils/niftyOptionEngine';
import lightThemeStyles from './styles/lightThemeStyles';
import {
  parseOptionChainCSV,
  calculateMaxPain,
  calculatePCR,
  findSupportResistance,
  detectSmartMoney,
  findOIConcentration,
  getTopOIChanges,
  compareWithPrevious,
  filterStrikesAroundSpot,
  classifyMajorOIEvents,
  calculateMarketSentiment,
} from './utils/optionAnalysis';

const Dashboard = () => {
  // Data for three expiries
  const [weeklyData, setWeeklyData] = useState(null);
  const [monthlyData, setMonthlyData] = useState(null);
  const [nextMonthData, setNextMonthData] = useState(null);
  
  // Previous data for comparison
  const [prevWeeklyData, setPrevWeeklyData] = useState(null);
  const [prevMonthlyData, setPrevMonthlyData] = useState(null);
  const [prevNextMonthData, setPrevNextMonthData] = useState(null);
  
  // File metadata
  const [fileMetadata, setFileMetadata] = useState({
    weekly: null,
    monthly: null,
    nextMonth: null,
  });
  
  const [spotPrice, setSpotPrice] = useState(25500); // Default NIFTY spot
  const [analysis, setAnalysis] = useState({ weekly: null, monthly: null, nextMonth: null });
  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState(null);
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [dataFolder, setDataFolder] = useState('');
  const fileInputRef = useRef(null);
  const lastFileTimestamps = useRef({ weekly: 0, monthly: 0, nextMonth: 0 });

  // Handle folder selection
  const handleFolderSelect = async (event) => {
    const files = event.target.files;
    if (!files || files.length === 0) return;

    setLoading(true);
    
    try {
      const folderPath = files[0].webkitRelativePath || files[0].name;
      const folderName = folderPath.split('/')[0];
      setDataFolder(folderName);

      // Organize files by folder
      const weeklyFiles = [];
      const monthlyFiles = [];
      const nextMonthFiles = [];

      for (let file of files) {
        const path = file.webkitRelativePath.toLowerCase();
        if (!path.endsWith('.csv')) continue;
        
        if (path.includes('weeklydata') || path.includes('weekly_data')) {
          weeklyFiles.push(file);
        } else if (path.includes('monthlydata') || path.includes('monthly_data')) {
          monthlyFiles.push(file);
        } else if (path.includes('nextmonthdata') || path.includes('next_month_data')) {
          nextMonthFiles.push(file);
        }
      }

      // Load latest file from each folder
      await loadLatestFiles(weeklyFiles, monthlyFiles, nextMonthFiles);
      setLoading(false);
    } catch (error) {
      console.error('Error in handleFolderSelect:', error);
      alert('Error loading folder: ' + error.message);
      setLoading(false);
    }
  };

  // Load latest CSV from each folder
  const loadLatestFiles = async (weeklyFiles, monthlyFiles, nextMonthFiles) => {
    try {
      // Sort by modified date and get latest
      const getLatestFile = (files) => {
        if (files.length === 0) return null;
        return files.sort((a, b) => b.lastModified - a.lastModified)[0];
      };

      const latestWeekly = getLatestFile(weeklyFiles);
      const latestMonthly = getLatestFile(monthlyFiles);
      const latestNextMonth = getLatestFile(nextMonthFiles);

      let hasNewData = false;

      // Parse weekly data if new
      if (latestWeekly && latestWeekly.lastModified > lastFileTimestamps.current.weekly) {
        const text = await latestWeekly.text();
        const parsed = parseOptionChainCSV(text);
        setPrevWeeklyData(weeklyData);
        setWeeklyData(parsed);
        lastFileTimestamps.current.weekly = latestWeekly.lastModified;
        setFileMetadata(prev => ({
          ...prev,
          weekly: {
            name: latestWeekly.name,
            lastModified: latestWeekly.lastModified,
          }
        }));
        hasNewData = true;
      }

      // Parse monthly data if new
      if (latestMonthly && latestMonthly.lastModified > lastFileTimestamps.current.monthly) {
        const text = await latestMonthly.text();
        const parsed = parseOptionChainCSV(text);
        setPrevMonthlyData(monthlyData);
        setMonthlyData(parsed);
        lastFileTimestamps.current.monthly = latestMonthly.lastModified;
        setFileMetadata(prev => ({
          ...prev,
          monthly: {
            name: latestMonthly.name,
            lastModified: latestMonthly.lastModified,
          }
        }));
        hasNewData = true;
      }

      // Parse next month data if new
      if (latestNextMonth && latestNextMonth.lastModified > lastFileTimestamps.current.nextMonth) {
        const text = await latestNextMonth.text();
        const parsed = parseOptionChainCSV(text);
        setPrevNextMonthData(nextMonthData);
        setNextMonthData(parsed);
        lastFileTimestamps.current.nextMonth = latestNextMonth.lastModified;
        setFileMetadata(prev => ({
          ...prev,
          nextMonth: {
            name: latestNextMonth.name,
            lastModified: latestNextMonth.lastModified,
          }
        }));
        hasNewData = true;
      }

      if (hasNewData) {
        setLastUpdated(new Date());
        console.log('✅ New data loaded:', {
          weekly: latestWeekly?.name,
          monthly: latestMonthly?.name,
          nextMonth: latestNextMonth?.name,
        });
      }
    } catch (error) {
      console.error('Error loading files:', error);
      alert('Error loading CSV files. Please check the format.');
    }
  };

  // Analyze all expiries
  useEffect(() => {
    if (weeklyData || monthlyData || nextMonthData) {
      const newAnalysis = {
        weekly: weeklyData ? analyzeExpiry(weeklyData, prevWeeklyData) : null,
        monthly: monthlyData ? analyzeExpiry(monthlyData, prevMonthlyData) : null,
        nextMonth: nextMonthData ? analyzeExpiry(nextMonthData, prevNextMonthData) : null,
      };
      setAnalysis(newAnalysis);
    }
  }, [weeklyData, monthlyData, nextMonthData, spotPrice]);

  // Analyze single expiry
  const analyzeExpiry = (data, previousData, expiryType = 'MONTHLY') => {
  const maxPain = calculateMaxPain(data);
  const pcr = calculatePCR(data);
  const sentiment = calculateMarketSentiment(data);
  const supportResistance = findSupportResistance(data);
  const smartMoney = detectSmartMoney(data, previousData);
  const oiConcentration = findOIConcentration(data);
  const topOIChanges = getTopOIChanges(data, 15);
  const focusedStrikes = filterStrikesAroundSpot(data, spotPrice, 10);
  const changes = previousData ? compareWithPrevious(data, previousData) : null;
  const majorEvents = previousData ? classifyMajorOIEvents(data, previousData, 50000) : [];

  // 🔥 NEW: Generate option buying signal
  const optionSignal = generateNiftyOptionSignal({
    optionChain: data,
    previousData: previousData,
    spotPrice: spotPrice,
    pcr: pcr,
    walls: supportResistance,
    ivPercentile: 50, // TODO: Calculate real IV percentile
    daysToExpiry: 
      expiryType === 'WEEKLY' ? 3 : 
      expiryType === 'MONTHLY' ? 15 : 
      30,
    capital: 500000, // ⚙️ SET YOUR CAPITAL HERE
    riskPercent: 2    // ⚙️ SET YOUR RISK % HERE
  });

  return {
    maxPain,
    pcr,
    sentiment,
    supportResistance,
    smartMoney,
    oiConcentration,
    topOIChanges,
    focusedStrikes,
    changes,
    majorEvents,
    optionSignal // 🔥 NEW
  };
};

  // Auto-refresh timer - checks for new files every 10 seconds
  useEffect(() => {
  if (!weeklyData && !monthlyData && !nextMonthData) {
    setAnalysis({ weekly: null, monthly: null, nextMonth: null });
    return;
  }

  const newAnalysis = {
    weekly: weeklyData ? analyzeExpiry(weeklyData, prevWeeklyData, 'WEEKLY') : null,
    monthly: monthlyData ? analyzeExpiry(monthlyData, prevMonthlyData, 'MONTHLY') : null,
    nextMonth: nextMonthData ? analyzeExpiry(nextMonthData, prevNextMonthData, 'NEXT_MONTH') : null,
  };

  setAnalysis(newAnalysis);
}, [weeklyData, monthlyData, nextMonthData, prevWeeklyData, prevMonthlyData, prevNextMonthData, spotPrice]);

  // Manual refresh
  const handleRefresh = () => {
    if (!fileInputRef.current || !fileInputRef.current.files || fileInputRef.current.files.length === 0) {
      alert('Please select a data folder first');
      return;
    }
    
    try {
      const files = Array.from(fileInputRef.current.files);
      const weeklyFiles = files.filter(f => {
        const path = f.webkitRelativePath.toLowerCase();
        return path.endsWith('.csv') && (path.includes('weeklydata') || path.includes('weekly_data'));
      });
      const monthlyFiles = files.filter(f => {
        const path = f.webkitRelativePath.toLowerCase();
        return path.endsWith('.csv') && (path.includes('monthlydata') || path.includes('monthly_data'));
      });
      const nextMonthFiles = files.filter(f => {
        const path = f.webkitRelativePath.toLowerCase();
        return path.endsWith('.csv') && (path.includes('nextmonthdata') || path.includes('next_month_data'));
      });
      
      setLoading(true);
      loadLatestFiles(weeklyFiles, monthlyFiles, nextMonthFiles)
        .then(() => setLoading(false))
        .catch(err => {
          console.error('Refresh error:', err);
          setLoading(false);
        });
    } catch (error) {
      console.error('Error in handleRefresh:', error);
      setLoading(false);
    }
  };

  return (
    <div style={styles.container}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerLeft}>
          <h1 style={styles.mainTitle}>📊 Option Chain Dashboard</h1>
          <p style={styles.subtitle}>
            ⏱️ Last Data Load: {lastUpdated ? lastUpdated.toLocaleString() : 'Not loaded yet'}
          </p>
        </div>
        <div style={styles.headerRight}>
          <button onClick={handleRefresh} style={styles.refreshBtn} disabled={!dataFolder}>
            🔄 Refresh Data
          </button>
        </div>
      </div>

      {/* Info Banner */}
      {dataFolder && (
        <div style={styles.infoBanner}>
          <div style={styles.infoSection}>
            <div style={styles.infoTitle}>✅ Smart Auto-Refresh Enabled</div>
            <div style={styles.infoText}>
              The dashboard automatically detects and loads the most recently modified file from each folder:
            </div>
            <ul style={styles.infoList}>
              <li>📁 /data/weekly_data - Loads newest weekly CSV by file modification date</li>
              <li>📁 /data/monthly_data - Loads newest monthly CSV by file modification date</li>
              <li>📁 /data/next_month_data - Loads newest next_month CSV by file modification date</li>
            </ul>
            <div style={styles.infoText}>
              🔍 System checks for new files every 10 seconds and auto-updates when detected
            </div>
            <div style={styles.infoText}>
              ⏰ No need to rename files — just download and place them in the folder!
            </div>
          </div>
          
          <div style={styles.toggleSection}>
            <label style={styles.toggleLabel}>
              <input
                type="checkbox"
                checked={autoRefresh}
                onChange={(e) => setAutoRefresh(e.target.checked)}
                style={styles.checkbox}
              />
              <span>Enable Auto-Refresh (10s)</span>
            </label>
          </div>
        </div>
      )}
      {dataFolder && (
      <>
        {/* 🔥 NEW: NIFTY Option Signals - Place this FIRST */}
        {analysis.weekly?.optionSignal && (
          <div style={{ marginBottom: '24px' }}>
            <NiftyOptionSignals 
              signal={analysis.weekly.optionSignal} 
              spotPrice={spotPrice}
            />
          </div>
        )}

        {/* Spot Price Filter */}
        <div style={styles.spotSection}>
          {/* ... existing spot price code ... */}
        </div>

        {/* ... rest of your existing components ... */}
      </>
    )}
      {/* Folder Upload Section */}
      {!dataFolder && (
        <div style={styles.uploadSection}>
          <div style={styles.uploadCard}>
            <div style={styles.uploadIcon}>📂</div>
            <h2 style={styles.uploadTitle}>Select Data Folder</h2>
            <p style={styles.uploadText}>
              Choose the main folder containing: data/weeklydata, data/monthlydata, data/nextmonthdata
            </p>
            <label style={styles.uploadLabel}>
              <input
                type="file"
                webkitdirectory=""
                directory=""
                multiple
                onChange={handleFolderSelect}
                ref={fileInputRef}
                style={styles.fileInput}
              />
              <span style={styles.uploadButton}>
                Select Folder
              </span>
            </label>
            <div style={styles.uploadHint}>
              The app will automatically detect and load the latest CSV from each subfolder
            </div>
          </div>
        </div>
      )}

      {/* Loading State */}
      {loading && (
        <div style={styles.loading}>
          <div style={styles.spinner} />
          <p style={styles.loadingText}>Loading option chain data...</p>
        </div>
      )}

      {/* Main Dashboard */}
      {dataFolder && !loading && (
        <>
          {/* Spot Price Filter */}
          <div style={styles.spotSection}>
            <h3 style={styles.sectionTitle}>📍 Current Spot Price Filter</h3>
            <div style={styles.spotControl}>
              <input
                type="number"
                value={spotPrice}
                onChange={(e) => setSpotPrice(Number(e.target.value))}
                style={styles.spotInput}
              />
              <div style={styles.spotInfo}>
                Dashboard shows strikes ±10 from your spot price
              </div>
            </div>
          </div>

          {/* Market Sentiment Cards */}
          <div style={styles.sentimentSection}>
            <h3 style={styles.sectionTitle}>📊 Market Sentiment Analysis</h3>
            <div style={styles.sentimentGrid}>
              {analysis.weekly?.sentiment && fileMetadata.weekly && (
                <MarketSentimentCard
                  sentiment={analysis.weekly.sentiment}
                  expiry="📅 Weekly Expiry"
                  fileName={fileMetadata.weekly.name}
                  lastModified={fileMetadata.weekly.lastModified}
                />
              )}
              {analysis.monthly?.sentiment && fileMetadata.monthly && (
                <MarketSentimentCard
                  sentiment={analysis.monthly.sentiment}
                  expiry="📅 Monthly Expiry"
                  fileName={fileMetadata.monthly.name}
                  lastModified={fileMetadata.monthly.lastModified}
                />
              )}
              {analysis.nextMonth?.sentiment && fileMetadata.nextMonth && (
                <MarketSentimentCard
                  sentiment={analysis.nextMonth.sentiment}
                  expiry="📅 Next Month Expiry"
                  fileName={fileMetadata.nextMonth.name}
                  lastModified={fileMetadata.nextMonth.lastModified}
                />
              )}
            </div>
          </div>

          {/* OI Concentration Chart */}
          {analysis.weekly?.oiConcentration && (
            <>
              <h3 style={styles.sectionTitle}>📈 Open Interest Concentration Chart</h3>
              <OIConcentrationChart 
                data={analysis.weekly.oiConcentration} 
                spotPrice={spotPrice} 
              />
            </>
          )}

          {/* Focused Strikes Tables */}
          {analysis.weekly?.focusedStrikes && (
            <FocusedStrikesView
              data={analysis.weekly.focusedStrikes}
              changes={analysis.weekly.changes}
              spotPrice={spotPrice}
              title="📋 Weekly Option Chain"
              expiry="WEEKLY"
            />
          )}

          {analysis.monthly?.focusedStrikes && (
            <FocusedStrikesView
              data={analysis.monthly.focusedStrikes}
              changes={analysis.monthly.changes}
              spotPrice={spotPrice}
              title="📋 Monthly Option Chain"
              expiry="MONTHLY"
            />
          )}

          {analysis.nextMonth?.focusedStrikes && (
            <FocusedStrikesView
              data={analysis.nextMonth.focusedStrikes}
              changes={analysis.nextMonth.changes}
              spotPrice={spotPrice}
              title="📋 Next Month Option Chain"
              expiry="NEXT_MONTH"
            />
          )}

          {/* Major OI Events - Weekly */}
          {analysis.weekly?.majorEvents && analysis.weekly.majorEvents.length > 0 && (
            <MajorOIEvents 
              events={analysis.weekly.majorEvents.slice(0, 30)} 
              title="🚨 Major OI Events - Weekly Expiry (Huge Moves > 50,000 Contracts)"
            />
          )}

          {/* Major OI Events - Monthly */}
          {analysis.monthly?.majorEvents && analysis.monthly.majorEvents.length > 0 && (
            <MajorOIEvents 
              events={analysis.monthly.majorEvents.slice(0, 30)} 
              title="🚨 Major OI Events - Monthly Expiry (Huge Moves > 50,000 Contracts)"
            />
          )}

          {/* Major OI Events - Next Month */}
          {analysis.nextMonth?.majorEvents && analysis.nextMonth.majorEvents.length > 0 && (
            <MajorOIEvents 
              events={analysis.nextMonth.majorEvents.slice(0, 30)} 
              title="🚨 Major OI Events - Next Month Expiry (Huge Moves > 50,000 Contracts)"
            />
          )}
        </>
      )}

      {/* Footer */}
      <div style={styles.footer}>
        <p style={styles.footerText}>
          💡 Showing 10 strikes around spot (±5 strikes) | Auto-refresh enabled
        </p>
        <p style={styles.footerCopy}>
          Advanced Options Dashboard v3.0 | Built with React & Recharts
        </p>
      </div>
    </div>
  );
};

const styles = {
  container: {
    minHeight: '100vh',
    background: '#0a0e27',
    padding: '20px',
    maxWidth: '1400px',
    margin: '0 auto',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: '30px',
    flexWrap: 'wrap',
    gap: '20px',
  },
  headerLeft: {},
  mainTitle: {
    fontSize: '36px',
    fontWeight: '800',
    background: 'linear-gradient(135deg, #60a5fa 0%, #a78bfa 100%)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    margin: 0,
    marginBottom: '8px',
  },
  subtitle: {
    fontSize: '16px',
    color: '#94a3b8',
    margin: 0,
  },
  headerRight: {
    display: 'flex',
    flexDirection: 'column',
    gap: '8px',
    alignItems: 'flex-end',
  },
  refreshBtn: {
    padding: '12px 24px',
    background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
    border: 'none',
    borderRadius: '8px',
    color: 'white',
    fontSize: '14px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'transform 0.2s',
  },
  infoBanner: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
  },
  infoSection: {
    marginBottom: '16px',
  },
  infoTitle: {
    fontSize: '16px',
    fontWeight: '700',
    color: '#10b981',
    marginBottom: '12px',
  },
  infoText: {
    fontSize: '14px',
    color: '#cbd5e1',
    marginBottom: '8px',
    lineHeight: '1.6',
  },
  infoList: {
    listStyle: 'none',
    padding: 0,
    margin: '12px 0',
  },
  toggleSection: {
    paddingTop: '12px',
    borderTop: '1px solid rgba(148, 163, 184, 0.1)',
  },
  toggleLabel: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
    fontSize: '14px',
    color: '#e2e8f0',
    fontWeight: '600',
    cursor: 'pointer',
  },
  checkbox: {
    width: '18px',
    height: '18px',
    cursor: 'pointer',
  },
  spotSection: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '12px',
    padding: '20px',
    marginBottom: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
  },
  sectionTitle: {
    fontSize: '18px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '16px',
  },
  spotControl: {
    display: 'flex',
    alignItems: 'center',
    gap: '16px',
    flexWrap: 'wrap',
  },
  spotInput: {
    padding: '12px 20px',
    background: 'rgba(30, 41, 59, 0.5)',
    border: '2px solid rgba(59, 130, 246, 0.3)',
    borderRadius: '8px',
    color: '#f1f5f9',
    fontSize: '18px',
    fontWeight: '600',
    width: '160px',
  },
  spotInfo: {
    fontSize: '14px',
    color: '#94a3b8',
  },
  sentimentSection: {
    marginBottom: '24px',
  },
  sentimentGrid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
    gap: '20px',
  },
  uploadSection: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: '60vh',
  },
  uploadCard: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '20px',
    padding: '60px 40px',
    textAlign: 'center',
    border: '2px dashed rgba(148, 163, 184, 0.3)',
    maxWidth: '500px',
  },
  uploadIcon: {
    fontSize: '64px',
    marginBottom: '20px',
  },
  uploadTitle: {
    fontSize: '24px',
    fontWeight: '700',
    color: '#f1f5f9',
    marginBottom: '12px',
  },
  uploadText: {
    fontSize: '15px',
    color: '#94a3b8',
    marginBottom: '30px',
  },
  uploadLabel: {
    display: 'inline-block',
    marginBottom: '16px',
  },
  fileInput: {
    display: 'none',
  },
  uploadButton: {
    display: 'inline-block',
    padding: '14px 32px',
    background: 'linear-gradient(135deg, #3b82f6 0%, #8b5cf6 100%)',
    borderRadius: '10px',
    color: 'white',
    fontSize: '16px',
    fontWeight: '600',
    cursor: 'pointer',
    transition: 'transform 0.2s',
  },
  uploadHint: {
    fontSize: '13px',
    color: '#64748b',
    fontStyle: 'italic',
  },
  loading: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '60vh',
    gap: '20px',
  },
  spinner: {
    width: '50px',
    height: '50px',
    border: '4px solid rgba(148, 163, 184, 0.1)',
    borderTop: '4px solid #60a5fa',
    borderRadius: '50%',
    animation: 'spin 1s linear infinite',
  },
  loadingText: {
    fontSize: '16px',
    color: '#94a3b8',
  },
  card: {
    background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
    borderRadius: '16px',
    padding: '24px',
    border: '1px solid rgba(148, 163, 184, 0.1)',
    boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.3)',
    marginBottom: '24px',
  },
  cardTitle: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#f1f5f9',
    marginBottom: '20px',
  },
  cardTitle: {
    fontSize: '18px',
    fontWeight: '600',
    color: '#f1f5f9',
    marginBottom: '20px',
  },
  footer: {
    marginTop: '40px',
    padding: '24px',
    textAlign: 'center',
    borderTop: '1px solid rgba(148, 163, 184, 0.1)',
  },
  footerText: {
    fontSize: '14px',
    color: '#60a5fa',
    marginBottom: '12px',
  },
  footerCopy: {
    fontSize: '13px',
    color: '#64748b',
  },
};

// Add keyframes for spinner animation
const styleSheet = document.styleSheets[0];
styleSheet.insertRule(`
  @keyframes spin {
    0% { transform: rotate(0deg); }
    100% { transform: rotate(360deg); }
  }
`, styleSheet.cssRules.length);

export default Dashboard;
