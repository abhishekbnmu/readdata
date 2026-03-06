# ⚡ QUICK START GUIDE

Get your Options Dashboard running in 3 minutes!

## Step 1: Install Dependencies

```bash
cd options-dashboard
npm install
```

Wait for all packages to download (~2-3 minutes)

## Step 2: Start the App

```bash
npm run dev
```

Your browser will automatically open to `http://localhost:3000`

## Step 3: Organize Your Data

Create folder structure:
```
data/
├── weeklydata/
├── monthlydata/
└── nextmonthdata/
```

Download NSE option chain CSVs and save them in respective folders.

## Step 4: Select Data Folder

1. Click **"Select Folder"** button
2. Choose the main **data** folder
3. App automatically finds latest CSV from each subfolder
4. Analysis appears instantly!

## Step 5: Enable Auto-Refresh

- Toggle **"Auto-refresh"** checkbox
- Select interval (30s/60s/2min/5min)
- App will reload latest files automatically
- Keep downloading CSVs to folders - app picks them up!

## What You'll See

### Immediate Insights
✅ **Max Pain Level** - Where market wants to close  
✅ **PCR Sentiment** - Bullish/Bearish signal  
✅ **Smart Money Alerts** - Large institutional moves  
✅ **Support/Resistance** - Key price levels  
✅ **OI Concentration** - Where big money is positioned  

### Interactive Features
- Filter option chain (ATM/ITM/OTM)
- Adjust spot price in real-time
- View top OI changes
- Track volume spikes

## Sample Workflow

1. **Download CSV from NSE** (every 5-10 mins)
2. **Upload to dashboard**
3. **Check Max Pain** - Is spot near it?
4. **Review PCR** - Market sentiment
5. **Look for alerts** - Smart money moves
6. **Identify levels** - Support/Resistance
7. **Make trading decisions**

## Pro Tips

🎯 **Upload frequently** - Market changes fast  
🎯 **Watch OI changes** - More important than static OI  
🎯 **Cross-verify** - Use with price action  
🎯 **Focus on extremes** - PCR > 1.5 or < 0.5  
🎯 **Max Pain matters** - Especially near expiry  

## Common Issues

**Q: Dashboard won't load?**  
A: Make sure you ran `npm install` first

**Q: CSV upload fails?**  
A: Ensure it's NSE format option chain export

**Q: Data looks wrong?**  
A: Update the spot price manually

**Q: Want to use different index?**  
A: Works with any option chain CSV (BANKNIFTY, FINNIFTY, etc.)

## Next Steps

Once comfortable:
- Customize thresholds in code
- Add your own indicators
- Build automated strategies
- Export analysis to Excel

## Need Help?

Check the full **README.md** for:
- Detailed feature explanations
- Technical documentation
- Customization guide
- API integration ideas

---

**Happy Trading! 🚀📈**
