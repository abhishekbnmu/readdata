# 🎯 INSTALLATION & SETUP INSTRUCTIONS

## Prerequisites

Before you begin, make sure you have:
- **Node.js** (version 16 or higher) - [Download here](https://nodejs.org/)
- **npm** (comes with Node.js)
- A code editor (VS Code recommended)
- Modern web browser (Chrome, Firefox, Safari, Edge)

---

## ⚡ Quick Installation (5 Minutes)

### Step 1: Extract the Project
```bash
# Navigate to the extracted folder
cd options-dashboard
```

### Step 2: Install Dependencies
```bash
npm install
```

This will install:
- React 18.2
- Recharts (for charts)
- PapaParse (CSV parsing)
- Vite (build tool)
- Other utilities

**Time:** 2-3 minutes depending on internet speed

### Step 3: Start Development Server
```bash
npm run dev
```

**Expected output:**
```
VITE v5.0.0  ready in 1234 ms

➜  Local:   http://localhost:3000/
➜  Network: use --host to expose
```

### Step 4: Open in Browser
Your browser should automatically open to `http://localhost:3000`

If not, manually visit: **http://localhost:3000**

---

## 🎬 First Use

### 1. Download Option Chain CSV
Go to NSE India website:
- Navigate to Option Chain section
- Select NIFTY or BANKNIFTY
- Export to CSV

### 2. Upload to Dashboard
- Click **"Choose CSV File"** button
- Select your downloaded CSV
- Wait 2-3 seconds for analysis

### 3. Explore Features
✅ View Max Pain level  
✅ Check PCR sentiment  
✅ Review Smart Money alerts  
✅ Identify Support/Resistance  
✅ Analyze OI Concentration  
✅ Filter Option Chain (ATM/ITM/OTM)  

---

## 📁 Project Structure Overview

```
options-dashboard/
│
├── src/                          # Source code
│   ├── components/               # React components
│   │   ├── MaxPainCard.jsx
│   │   ├── PCRDashboard.jsx
│   │   ├── SmartMoneyDetector.jsx
│   │   ├── SupportResistance.jsx
│   │   ├── OIConcentrationChart.jsx
│   │   └── OptionChainTable.jsx
│   │
│   ├── utils/                    # Calculation logic
│   │   └── optionAnalysis.js
│   │
│   ├── Dashboard.jsx             # Main component
│   └── main.jsx                  # Entry point
│
├── index.html                    # HTML template
├── package.json                  # Dependencies
├── vite.config.js                # Build config
│
├── README.md                     # Main documentation
├── QUICK_START.md                # Quick guide
├── PROJECT_DOCUMENTATION.md      # Complete docs
└── SETUP.md                      # This file
```

---

## 🛠️ Available Commands

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Preview production build
npm run preview
```

---

## 🎨 Customization

### Change Default Spot Price
**File:** `src/Dashboard.jsx` (Line ~12)
```javascript
const [spotPrice, setSpotPrice] = useState(25500); // Change this
```

### Modify Alert Thresholds
**File:** `src/utils/optionAnalysis.js` (Line ~175)
```javascript
if (Math.abs(row.call.oiChange) > 5000) { // Adjust threshold
```

### Update Colors
Components use inline styles. Example:
**File:** `src/components/MaxPainCard.jsx`
```javascript
const styles = {
  card: {
    background: 'YOUR_COLOR',
    // ...
  }
}
```

---

## 📊 CSV Format Requirements

Your CSV must have these columns (NSE standard format):

**Header Row 1:** `CALLS,,PUTS`

**Header Row 2:**
```
,OI,CHNG IN OI,VOLUME,IV,LTP,CHNG,BID QTY,BID,ASK,ASK QTY,STRIKE,
BID QTY,BID,ASK,ASK QTY,CHNG,LTP,IV,VOLUME,CHNG IN OI,OI,
```

**Data Rows:** Comma-separated values with strikes and option data

---

## 🐛 Troubleshooting

### Issue: "npm: command not found"
**Solution:** Install Node.js from https://nodejs.org/

### Issue: "Module not found"
**Solution:** Run `npm install` again

### Issue: Port 3000 already in use
**Solution:** 
```bash
# Kill process on port 3000
npx kill-port 3000

# Or use different port
npm run dev -- --port 3001
```

### Issue: CSV upload fails
**Solution:**
- Verify it's NSE option chain format
- Check file isn't corrupted
- Ensure all commas are present
- Remove any extra rows/columns

### Issue: Blank charts
**Solution:**
- Data might be filtered out (check filters)
- Adjust spot price if needed
- Verify CSV has OI data

### Issue: Wrong calculations
**Solution:**
- Update spot price manually
- Re-upload CSV
- Check console for errors (F12)

---

## 🚀 Production Deployment

### Option 1: Vercel (Recommended)
```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel
```

### Option 2: Netlify
1. Build project: `npm run build`
2. Upload `dist/` folder to Netlify
3. Done!

### Option 3: GitHub Pages
```bash
# Build
npm run build

# Deploy dist/ to gh-pages branch
```

---

## 🔄 Updating the App

### Pull Latest Changes
```bash
git pull origin main
npm install
```

### Add New Features
1. Modify code in `src/`
2. Test locally: `npm run dev`
3. Build: `npm run build`
4. Deploy

---

## 📚 Next Steps

### Learn the Code
1. Read `PROJECT_DOCUMENTATION.md` for deep dive
2. Explore `src/utils/optionAnalysis.js` for calculations
3. Check component files for UI logic

### Enhance Features
- Add email alerts
- Integrate with broker API
- Build mobile app version
- Add backtesting

### Trading Strategies
- Study PCR patterns
- Track Max Pain accuracy
- Monitor OI build-ups
- Test on paper before real money

---

## ⚙️ Configuration Options

### Vite Config
**File:** `vite.config.js`
```javascript
export default defineConfig({
  server: {
    port: 3000,        // Change port
    open: true,        // Auto-open browser
    host: true,        // Expose to network
  }
})
```

### Package.json Scripts
Add custom scripts:
```json
{
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "deploy": "your-deploy-command"  // Add this
  }
}
```

---

## 🔒 Security Notes

1. **Never commit API keys** (if you add any)
2. **Use .env for secrets**
3. **Validate CSV before parsing**
4. **Sanitize user inputs**
5. **Keep dependencies updated**

---

## 📱 Browser Compatibility

✅ Chrome/Edge (latest)  
✅ Firefox (latest)  
✅ Safari 14+  
⚠️ IE11 (not supported)  

---

## 💾 Storage & State

Currently, everything is **in-memory only**:
- Data resets on page refresh
- No persistence across sessions

**To add persistence:**
1. Use `localStorage` for saved settings
2. Save historical data to IndexedDB
3. Implement backend API for cloud storage

---

## 🎯 Performance Optimization

### Tips for Large Option Chains
1. Filter data before rendering (use ATM filter)
2. Limit table rows (paginate if needed)
3. Debounce spot price updates
4. Use React.memo for components

### Build Optimization
```bash
# Analyze bundle size
npm run build -- --mode analyze
```

---

## 📞 Support Resources

### Documentation
- **README.md** - Overview & features
- **QUICK_START.md** - 3-minute setup
- **PROJECT_DOCUMENTATION.md** - Complete guide
- **SETUP.md** - This file

### Code Comments
All functions have inline documentation:
```javascript
/**
 * Calculate Max Pain
 * @param {Array} optionChain - Parsed option data
 * @returns {Object} Max pain strike and value
 */
```

### Community
- Share improvements
- Report issues
- Suggest features

---

## ✅ Verification Checklist

Before going live, verify:

- [ ] `npm install` completed successfully
- [ ] `npm run dev` starts without errors
- [ ] Dashboard loads in browser
- [ ] CSV upload works
- [ ] All components render
- [ ] Charts display correctly
- [ ] Calculations are accurate
- [ ] Console has no errors
- [ ] Mobile responsive (test on phone)
- [ ] Production build works: `npm run build`

---

## 🎉 You're Ready!

Everything is set up and ready to use. 

**Next Steps:**
1. Download option chain CSV
2. Upload to dashboard
3. Start analyzing!

**Happy Trading! 📈💰**

---

**Need Help?**  
Check other .md files for detailed guides!
