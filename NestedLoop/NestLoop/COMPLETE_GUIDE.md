# 📊 Option Chain Dashboard - Complete Guide

## What This Dashboard Does

This tool tracks **Open Interest (OI) changes** in NIFTY option contracts across three expiry dates (Weekly, Monthly, Next Month). It helps you identify where **institutional traders (smart money)** are placing their bets.

**In simple terms:** It shows you which strikes traders are accumulating (buying) or distributing (selling) options contracts.

---

## 🎯 Key Concepts

### 1. **Open Interest (OI)**
- **Definition:** Total number of outstanding option contracts at a specific strike price
- **Why it matters:** Higher OI = more trading activity = more likely to be a support/resistance zone
- **Example:** If a call strike has OI of 100,000, it means 100,000 call contracts are currently open

### 2. **Delta (Δ)**
- **Definition:** Change in OI since last data snapshot
- **Formula:** Δ = Current OI − Previous OI
- **Interpretation:**
  - 🟢 **Green/Positive:** Traders are BUYING (accumulating) — Bullish
  - 🔴 **Red/Negative:** Traders are SELLING (distributing) — Bearish

### 3. **Smart Money**
- **Definition:** Institutional traders, fund managers, sophisticated traders (the "big money")
- **Goal:** Identify their positions early to trade with them
- **Method:** Track large OI changes at specific strikes

### 4. **Call vs Put**
- **Call Option:** Bet that price will go UP (bullish)
- **Put Option:** Bet that price will go DOWN (bearish)

---

## 📋 How to Use the Dashboard

### Step 1: Set Your Spot Price
1. Enter the current NIFTY spot price in the **"Current Spot Price"** box
2. Dashboard auto-rounds to nearest 50-point strike (e.g., 25690 → 25700)
3. Shows ±10 strikes (±500 points) around that level
4. **Why?** Traders focus on strikes nearest to current price

### Step 2: Check Market Sentiment
Look at the three **Market Sentiment cards**:
- 🔴 **BEARISH** = More Put OI than Call OI (expect downside)
- 🟢 **BULLISH** = More Call OI than Put OI (expect upside)
- ⚪ **NEUTRAL** = Balanced

**Use it for:** Overall directional bias of the market

### Step 3: Look at OI Concentration Chart
- Bar chart showing the 40 most active strikes
- **Tall bars** = Heavy institutional activity = Potential support/resistance
- **Use it for:** Finding key price levels to watch

### Step 4: Study the Option Chain Table
This is where the **real insights** are:

| Column | Means | What to Look For |
|--------|-------|------------------|
| **Strike** | Option price level | Focus on strikes ±10 from your spot |
| **Call OI** | Current upside bets | Higher = more bullish interest |
| **Prev Call** | Previous level (gray) | Compare with current to see change |
| **Δ Call** | Change in Call OI | 🟢 Green = Buying (bullish), 🔴 Red = Selling (bearish) |
| **Put OI** | Current downside bets | Higher = more bearish interest |
| **Prev Put** | Previous level (gray) | Compare with current to see change |
| **Δ Put** | Change in Put OI | 🟢 Green = Buying puts (bearish), 🔴 Red = Selling puts (bullish) |

### Step 5: Follow Smart Money Signals
The bottom section shows **Top 5 OI changes per expiry/type**:

**Interpret as:**
- 📈 **Buying Calls** = Traders expect UPSIDE
- 📉 **Selling Calls** = Traders expect DOWNSIDE or taking profit
- 📈 **Buying Puts** = Traders expect DOWNSIDE or buying insurance  
- 📉 **Selling Puts** = Traders expect SUPPORT (bullish)

**Follow large numbers** (100+) — that's where the big money is.

---

## 💡 Real Examples

### Example 1: Strong Bullish Setup
```
Spot: 25700

Weekly Call at 25700:
- Current Call OI: 100,000
- Previous Call OI: 80,000
- Δ Call: +20,000 🟢 (Green, positive)

Interpretation: Traders just bought 20,000 call contracts at 25700.
This is a STRONG BULLISH SIGNAL — they expect price to go UP past 25700.
```

### Example 2: Weak Setup / Distribution
```
Weekly Call at 26000:
- Current Call OI: 50,000
- Previous Call OI: 60,000
- Δ Call: -10,000 🔴 (Red, negative)

Interpretation: Traders are SELLING call contracts at 26000.
Could mean: price expected to stay BELOW 26000, or they're taking profits.
This is a BEARISH SIGNAL for that strike.
```

### Example 3: Potential Support
```
Weekly Put at 25200:
- Current Put OI: 80,000
- Previous Put OI: 70,000
- Δ Put: +10,000 🟢 (Green, positive)

Interpretation: Traders are BUYING puts at 25200 (downside protection).
This suggests 25200 could act as SUPPORT level.
If price approaches 25200, it might bounce up (smart money bought protection here).
```

---

## 🔍 Advanced Strategy

### ✅ Strongest Signals
1. **Match across expiries:** If Weekly CALL at strike X shows +large buying AND Monthly CALL at strike X also shows +large buying = VERY STRONG BULLISH
2. **Large numbers:** >100,000 OI changes = Institutional activity
3. **Consistent direction:** If same strike shows buying in multiple updates = Building position
4. **Compare call/put ratio:** 
   - If Call Δ = +100,000 and Put Δ = -50,000 = Strongly bullish
   - If Call Δ = -100,000 and Put Δ = +100,000 = Strongly bearish

### ⚠️ Caution
- First-time strikes (no previous data) show as gray dash "—" — don't over-analyze
- Very small OI changes (<10,000) = Not significant, ignore
- Monitor over 2-3 updates to confirm trend (not just one snapshot)

---

## 🎮 Workflow

### Daily Trading
1. ✅ Enter your current spot price
2. ✅ Scan Smart Money Signals for the 3 expiries
3. ✅ Note which strikes have +buying activity
4. ✅ In Option Chain table, find CONFIRMATION (matching entries in multiple columns)
5. ✅ Use those strikes as your support/resistance levels for the day

### Swing Trading
1. ✅ Track same strikes across 3-5 data updates
2. ✅ Watch for consistent buying OR selling pattern
3. ✅ When you see 2+ updates with same direction = Trade along with smart money
4. ✅ Use Market Sentiment card for 3-expiry confirmation

### Long-term Positions
1. ✅ Focus on Monthly and Next Month expiries (more structural)
2. ✅ Look for strikes with consistent positive Δ over many days
3. ✅ These are accumulation zones = Support levels for months

---

## 📊 Column Color Guide

| Color | Meaning | Action |
|-------|---------|--------|
| 🟢 Green (Positive Δ) | Traders BUYING contracts | Follow them upside for calls, downside for puts |
| 🔴 Red (Negative Δ) | Traders SELLING/WRITING contracts | Expect resistance for calls, support for puts |
| ⚫ Gray "—" | No previous data (new strike) | Less reliable signal, confirm with other data |
| Black (Strike column) | Strike price level | Where traders are most active |

---

## 🕐 Time Considerations

- **Weekly Expiry:** Most active, fast-moving, shortest duration (typically 5-10 days), follow for intra-week trades
- **Monthly Expiry:** Medium-term, more structural, easier to trade, follow for swing trades
- **Next Month:** Long-term, rare big money activity, structural positions, follow for longer holds

**Data refreshes every 5 minutes** — new CSV files trigger automatic update.

---

## ❓ FAQs

**Q: What if all expiries are NEUTRAL?**
A: Market is indecisive. Trade range-bound. Wait for smart money to make a clear move.

**Q: Can I use this for intraday trading?**
A: Yes! Focus on Weekly + Monthly. If both show buying at same strike = trade that level.

**Q: What if a strike has huge positive Call + huge positive Put?**
A: Traders are VOLATILITY BUYERS. They expect big move (either direction). It's a binary zone.

**Q: How long should I track before trading?**
A: At minimum 2-3 updates (10-15 minutes) to confirm trend.

**Q: My spot changes—do I need to re-enter?**
A: Yes, manually update it whenever spot moves 100+ points to refresh your view.

---

## 🚀 Pro Tips

1. **Screenshot the Smart Money section** — saves you for next 5 minutes
2. **Compare 3 expiries vertically** — If all 3 show buying at strike 25700, that's major
3. **Watch for crossover** — When biggest Call OI and Put OI switch positions = Major reversal coming
4. **Volume confirmation** — Heavy OI changes usually followed by price move within 1-2 hours
5. **Track your trades** — Note which strikes you traded based on this data — validates your signals

---

## 📞 Support Notes

- Data comes from CSV files you place in `public/data/{weekly|monthly|next_month}_data/`
- Any filename works — dashboard auto-detects CSV
- Previous OI stored in browser localStorage — clearing browser data resets history
- If stuck, click **"? Help & Guide"** button in top-right of dashboard

---

**Last Updated:** Feb 8, 2026  
**Version:** Complete with OI history tracking
