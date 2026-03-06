# 📖 FOLDER-BASED WORKFLOW GUIDE

## 🎯 How It Works

The dashboard now automatically watches folders and loads the **latest** CSV from each subfolder. No more manual uploads every few minutes!

---

## 📂 Step 1: Setup Folder Structure

Create this exact structure on your computer:

```
data/
├── weeklydata/
├── monthlydata/
└── nextmonthdata/
```

### Example on Windows:
```
C:\Users\YourName\Desktop\data\
├── weeklydata\
├── monthlydata\
└── nextmonthdata\
```

### Example on Mac/Linux:
```
/Users/YourName/Desktop/data/
├── weeklydata/
├── monthlydata/
└── nextmonthdata/
```

---

## 📥 Step 2: Download CSVs to Folders

Every few minutes, download NSE option chain and save:

**Weekly expiry** → Save to `data/weeklydata/weekly_HHMM.csv`  
**Monthly expiry** → Save to `data/monthlydata/monthly_HHMM.csv`  
**Next month** → Save to `data/nextmonthdata/nextmonth_HHMM.csv`

### Naming Convention (Optional but Recommended):
```
weeklydata/weekly_0900.csv
weeklydata/weekly_0905.csv
weeklydata/weekly_0910.csv   ← App picks this (latest)

monthlydata/monthly_0900.csv
monthlydata/monthly_0910.csv  ← App picks this (latest)

nextmonthdata/nextmonth_0900.csv
nextmonthdata/nextmonth_0910.csv  ← App picks this (latest)
```

The app automatically selects the **newest file** by modification time.

---

## 🚀 Step 3: Load Folder in Dashboard

1. Open dashboard: `npm run dev`
2. Click **"Select Folder"** button
3. Navigate to and select the **data** folder (NOT the subfolders!)
4. Click "Select Folder" or "Upload"

**Important:** Browser will ask for folder access permission - click "Allow"

---

## ⚡ Step 4: Enable Auto-Refresh

Once folder is loaded:

1. ✅ Check **"Auto-refresh"** checkbox
2. Select refresh interval:
   - **30s** - Very active trading (high data usage)
   - **60s** - Active trading (recommended)
   - **2min** - Moderate trading
   - **5min** - Casual tracking

3. App will now automatically:
   - Reload files every X seconds
   - Pick the newest CSV from each folder
   - Update all analysis
   - Show changes from previous data

---

## 🎯 What You'll See

### Max Pain Summary (One Line)
```
📍 Max Pain Levels:  Weekly: 25,500  Monthly: 25,600  Next Month: 25,700
```

### Focused Strikes (10 strikes around spot)
If NIFTY is at **25,500**, you'll see:
```
25,000  ← 5 strikes below
25,100
25,200
25,300
25,400
25,500  ← ATM (highlighted in blue)
25,600
25,700
25,800
25,900
26,000  ← 5 strikes above
```

### Smart Money Detection
Shows **major changes** from previous CSV:
- Large OI build-ups (>5,000 contracts)
- Volume spikes
- Pattern formation (Long/Short build-up)
- Separated by expiry (Weekly/Monthly/Next Month)

### Change Indicators
Each strike shows:
- Current OI
- **▲ +1,234** ← Increase from last file
- **▼ -567** ← Decrease from last file
- Build-up pattern badges

---

## 💡 Pro Tips

### Tip 1: Continuous Downloads
Set up a script or manual process to download CSVs every 1-5 minutes:
```bash
# Example: Download every 2 minutes
while true; do
  # Download NSE CSV for weekly
  curl "NSE_URL" > data/weeklydata/weekly_$(date +%H%M).csv
  sleep 120
done
```

### Tip 2: Clean Old Files
Periodically delete old CSVs to save space:
```bash
# Keep only last 10 files in each folder
cd data/weeklydata && ls -t | tail -n +11 | xargs rm
```

### Tip 3: Spot Price Updates
- App uses default 25,500
- **Manually update** spot price in dashboard for accurate ATM detection
- Changes apply to all three expiries instantly

### Tip 4: Smart Money Alerts
Watch for:
- **Weekly + Monthly both showing build-up** → Strong signal
- **Opposite patterns** → Potential hedge
- **Concentrated strikes** → Major institutional positioning

---

## 🔍 Understanding the Display

### Strike Colors
- **Blue background** → ATM strike (closest to spot)
- **Green numbers** → Positive OI/price changes
- **Red numbers** → Negative OI/price changes

### Pattern Badges
- 🔥 **LONG BUILD** → Bullish (Calls) or Bearish (Puts)
- ❄️ **SHORT BUILD** → Bearish (Calls) or Bullish (Puts)
- ⚡ **COVERING** → Shorts closing, bullish momentum
- 💨 **UNWINDING** → Longs closing, bearish momentum

### Smart Money Significance
- **🔥 HIGH** → OI change >5,000 contracts
- **⚡ MEDIUM** → Volume/OI ratio >0.7
- **💡 LOW** → Moderate activity

---

## 🐛 Troubleshooting

### Issue: "No files loaded"
**Solution:**
- Verify folder structure: data/weeklydata, data/monthlydata, data/nextmonthdata
- Check CSV files exist in subfolders
- Ensure CSVs are named with .csv extension

### Issue: "Data not updating"
**Solution:**
- Check auto-refresh is enabled (checkbox)
- Verify new CSVs are being added to folders
- Click "Refresh Now" button manually
- Check browser console (F12) for errors

### Issue: "Wrong strikes showing"
**Solution:**
- Update spot price manually in dashboard
- Spot price determines which 10 strikes display
- Default is 25,500 - adjust to current NIFTY/BANKNIFTY

### Issue: "Changes not showing"
**Solution:**
- Changes compare current vs previous CSV
- First load has no previous data
- Wait for second auto-refresh cycle
- Ensure CSVs have different data

---

## 📊 Recommended Workflow

### For Day Trading:
```
9:00 AM  → Select folder, enable 60s auto-refresh
9:05 AM  → Check Max Pain, note key levels
9:10 AM  → Watch smart money build-ups
9:15 AM+ → Monitor changes continuously
3:30 PM  → Disable auto-refresh, review session
```

### For Swing Trading:
```
Daily:
- Download option chain at 10 AM, 2 PM, 3:15 PM
- Enable 2-5 min auto-refresh
- Focus on Weekly + Monthly patterns
- Note major OI shifts for next day planning
```

### For Expiry Day:
```
- Enable 30s auto-refresh
- Watch Max Pain closely
- Monitor Weekly expiry exclusively
- Track OI unwinding patterns
- Spot tends to move toward Max Pain
```

---

## 🎓 Reading the Signals

### Bullish Signals:
✅ Max Pain above current spot  
✅ PCR > 1.2 (more puts)  
✅ Call OI unwinding at higher strikes  
✅ Put OI build-up at lower strikes (support)  
✅ Short covering in calls  

### Bearish Signals:
❌ Max Pain below current spot  
❌ PCR < 0.8 (more calls)  
❌ Put OI unwinding at lower strikes  
❌ Call OI build-up at lower strikes (resistance)  
❌ Short covering in puts  

### Neutral Signals:
⚠️ Max Pain near spot  
⚠️ PCR 0.8-1.2  
⚠️ Equal call + put activity  
⚠️ Low OI changes across strikes  

---

## 🚀 Advanced Usage

### Multi-Monitor Setup:
1. Open 3 browser windows
2. Each shows different expiry
3. Compare patterns side-by-side
4. Spot divergences

### Data Export:
- Browser console: `console.table(data)`
- Copy table data
- Paste to Excel for further analysis

### Custom Alerts:
Open browser console and add:
```javascript
// Alert when Weekly PCR > 1.5
if (weeklyPCR > 1.5) {
  alert('Weekly PCR Extremely Bullish!');
}
```

---

## 📝 Quick Reference

| Action | Keyboard Shortcut |
|--------|------------------|
| Refresh data | Click button |
| Change spot | Type in input |
| Toggle auto-refresh | Click checkbox |
| Open console | F12 |

---

## ⚠️ Important Notes

1. **Browser permissions** - Must allow folder access
2. **File names don't matter** - App sorts by modification time
3. **CSV format matters** - Must be NSE option chain format
4. **Memory usage** - Browser may slow with 100+ files, clean old ones
5. **Network not needed** - Works offline once folder selected

---

## 🎉 You're Ready!

With this setup, you have a **professional-grade** options monitoring system that:

✅ Auto-tracks 3 expiries simultaneously  
✅ Shows focused, actionable data (10 strikes)  
✅ Detects smart money moves instantly  
✅ Compares changes automatically  
✅ Updates every minute (or your interval)  

**Happy Trading! 📈💰**
