# 🚀 Advanced Options Trading Dashboard

A powerful, **auto-refreshing** options trading analysis dashboard built with React. Simply select your data folder and the app automatically tracks Weekly, Monthly, and Next Month expiries - showing you exactly where smart money is moving!

![Dashboard Preview](https://img.shields.io/badge/React-18.2.0-blue) ![Status](https://img.shields.io/badge/Status-Production%20Ready-green)

## 🎯 New in v3.0

### 🔥 Folder-Based Auto-Tracking
- **Select folder once** - App watches 3 subfolders automatically
- **Auto-refresh** - Loads latest CSV every 30s/60s/2min/5min
- **Three expiries** - Weekly, Monthly, Next Month side-by-side
- **Focused view** - Shows only 10 strikes around spot (±5)
- **Change detection** - Compares with previous data automatically

### 📂 Folder Structure
```
data/
├── weeklydata/
│   ├── weekly_09_00.csv
│   ├── weekly_09_05.csv
│   └── weekly_09_10.csv  ← Latest loaded automatically
├── monthlydata/
│   ├── monthly_09_00.csv
│   └── monthly_09_10.csv  ← Latest loaded automatically
└── nextmonthdata/
    ├── nextmonth_09_00.csv
    └── nextmonth_09_10.csv  ← Latest loaded automatically
```

## 🎯 Key Features

### 📊 Core Analytics
- **Max Pain Calculator** - Identify where option writers lose the least
- **Put-Call Ratio (PCR)** - Three types: OI, Volume, and Value-weighted
- **Support & Resistance Levels** - Auto-detect from high OI strikes
- **OI Concentration Zones** - Visual heatmap of institutional positioning

### 🎯 Smart Money Detection
- **Large OI Changes** - Track institutional build-up/unwinding
- **Volume Spikes** - Detect unusual activity
- **Pattern Recognition** - Long/Short build-up, covering, unwinding
- **Top OI Changes** - Real-time tracking of major moves

### 📈 Advanced Analysis
- **OI Build-up Classification**
  - Long Call Build-up (Bullish)
  - Short Call Build-up (Bearish)
  - Long Put Build-up (Bearish)
  - Short Put Build-up (Bullish)
  
- **Volume to OI Ratio** - Identify fresh vs stale positions
- **IV Analysis** - Track implied volatility across strikes
- **ATM/ITM/OTM Filtering** - Focus on relevant strikes

### 📋 Interactive Option Chain Table
- Filter by ATM, ITM, OTM
- Color-coded OI changes
- Real-time spot price integration
- Comprehensive data view

## 🛠️ Technology Stack

- **React 18.2** - UI framework
- **Recharts 2.10** - Data visualization
- **PapaParse 5.4** - CSV parsing
- **Vite 5.0** - Build tool
- **Date-fns 2.30** - Date utilities

## 📦 Installation

```bash
# Clone or extract the project
cd options-dashboard

# Install dependencies
npm install

# Start development server
npm run dev

# Build for production
npm run build
```

## SQL Server Persistence (New)

The app now supports importing each new CSV snapshot into SQL Server and reading latest data back from DB for display.

1. Copy `.env.example` to `.env` and set:
   - `DB_SERVER`
   - `DB_NAME`
   - `DB_USER`
   - `DB_PASSWORD`
   - `VITE_API_BASE_URL`
2. Run:
   - `npm install`
   - `npm run dev`
3. This starts:
   - React UI (Vite)
   - Local API (`server/server.js`) that creates tables automatically:
     - `dbo.OptionChainSnapshots`
     - `dbo.OptionChainRows`

## 🚀 Quick Start

1. **Launch the app**
   ```bash
   npm run dev
   ```
   Opens at `http://localhost:3000`

2. **Upload CSV**
   - Click "Choose CSV File"
   - Select your option chain CSV export from NSE
   - Dashboard will automatically analyze the data

3. **Adjust Spot Price**
   - Update the NIFTY spot price for accurate ATM calculations
   - All metrics recalculate automatically

4. **Explore Analysis**
   - View Max Pain level
   - Check PCR sentiment
   - Monitor smart money moves
   - Identify support/resistance

## 📄 CSV Format

Your CSV should follow NSE option chain export format:

```csv
CALLS,,PUTS
,OI,CHNG IN OI,VOLUME,IV,LTP,CHNG,BID QTY,BID,ASK,ASK QTY,STRIKE,BID QTY,BID,ASK,ASK QTY,CHNG,LTP,IV,VOLUME,CHNG IN OI,OI,
,4,-,-,-,-,-,"1,690","2,483.00","2,818.00",650,"23,100.00",650,3.55,3.95,"1,560",-1.20,3.50,27.47,"4,462",267,"6,071",
...
```

## 🎨 Features Breakdown

### Max Pain Analysis
Shows the strike price where option writers (sellers) would lose the least amount of money at expiry. Market often gravitates toward this level.

**Interpretation:**
- Distance > 2% → High probability of movement
- Distance < 1% → Market near equilibrium

### Put-Call Ratio (PCR)
**Signals:**
- PCR > 1.5 → Oversold (Bullish)
- PCR > 1.0 → Protective Put buying (Cautious Bullish)
- PCR 0.7-1.0 → Neutral
- PCR < 0.7 → Overbought (Bearish)

### Smart Money Detection
Flags:
- OI changes > 5,000 contracts
- Volume/OI ratio > 0.7
- Unusual activity patterns

### OI Build-up Patterns

| Call OI | Call Price | Signal | Interpretation |
|---------|-----------|--------|----------------|
| ↑ | ↑ | BULLISH | Long Call Build-up |
| ↑ | ↓ | BEARISH | Short Call Build-up (resistance) |
| ↓ | ↑ | BULLISH | Short Covering |
| ↓ | ↓ | BEARISH | Long Unwinding |

| Put OI | Put Price | Signal | Interpretation |
|--------|----------|--------|----------------|
| ↑ | ↑ | BEARISH | Long Put Build-up |
| ↑ | ↓ | BULLISH | Short Put Build-up (support) |
| ↓ | ↑ | BEARISH | Short Covering |
| ↓ | ↓ | BULLISH | Long Unwinding |

## 🔄 Workflow

1. **Download CSV** from NSE every few minutes
2. **Upload to Dashboard**
3. **Review Key Metrics:**
   - Max Pain vs Spot
   - PCR sentiment
   - Smart money alerts
4. **Check Support/Resistance**
5. **Analyze Option Chain** with filters
6. **Track OI Changes** for trend confirmation

## 📊 Use Cases

### For Intraday Traders
- Monitor real-time OI changes
- Identify immediate support/resistance
- Track smart money moves

### For Swing Traders
- Analyze weekly OI build-up patterns
- Identify institutional positioning
- Plan entries/exits based on Max Pain

### For Options Sellers
- Find high IV strikes for premium selling
- Identify support/resistance for spreads
- Monitor put/call writing activity

### For Hedgers
- Track put protection levels
- Identify crowd positioning
- Plan hedge ratios

## 🎯 Pro Tips

1. **Upload frequently** - Every 5-10 minutes during market hours
2. **Watch OI changes** - More important than absolute OI
3. **Combine with price action** - Don't use in isolation
4. **Max Pain is magnetic** - Especially near expiry
5. **High PCR + Price drop** = Potential bottom
6. **Low PCR + Price rise** = Potential top

## 🔧 Customization

### Update Spot Price Trigger
Edit `Dashboard.jsx`:
```javascript
const [spotPrice, setSpotPrice] = useState(YOUR_DEFAULT);
```

### Modify Alert Thresholds
Edit `src/utils/optionAnalysis.js`:
```javascript
// In detectSmartMoney function
if (Math.abs(row.call.oiChange) > YOUR_THRESHOLD) {
  // Alert logic
}
```

### Change Color Schemes
All styles are inline in components - easy to customize!

## 📈 Future Enhancements (DIY)

- Auto-refresh with API integration
- Historical data tracking & charting
- Email/SMS alerts
- Strategy builder
- Multi-expiry comparison
- Export to PDF/Excel
- Mobile app version

## ⚠️ Disclaimer

This tool is for educational and informational purposes only. It does NOT provide financial advice. Always:
- Do your own research
- Consult a financial advisor
- Trade at your own risk
- Past performance ≠ future results

## 🤝 Contributing

Feel free to fork, modify, and enhance! Some ideas:
- Add new indicators
- Improve visualizations
- Integrate with broker APIs
- Add backtesting

## 📝 License

MIT License - Free to use and modify

## 🙏 Credits

Built with ❤️ for the options trading community

**Happy Trading! 📈💰**
