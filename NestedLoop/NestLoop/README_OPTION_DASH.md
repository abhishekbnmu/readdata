Option Chain Dashboard

Overview
- This small dashboard reads CSV option chain files from `public/data/weekly.csv`, `public/data/monthly.csv`, and `public/data/next_month.csv`, parses them, and shows OI summaries and charts.

How to use
1. Place your uploaded CSV files into separate folders under `public/data/`:

- `public/data/weekly/weekly.csv`
- `public/data/monthly/monthly.csv`
- `public/data/next_month/next_month.csv`

The app will also fall back to `public/data/weekly.csv`, `public/data/monthly.csv`, and `public/data/next_month.csv` if files are placed at the root `public/data`.
2. Install dependencies and run the dev server:

```
npm install
npm run dev
```

Notes
- The app fetches CSVs from `/data/*.csv` and refreshes every 5 minutes.
- The parser now attempts to detect two common formats:
	- Standard CSV with headers (fields like `STRIKE`, `CALL_OI`, `PUT_OI`, `CALL_OI_CHANGE`, `PUT_OI_CHANGE`).
	- Vendor layout where each row contains CALLS columns, then a STRIKE column, then PUTS columns on the same row (as in the samples you attached). The parser heuristically locates the strike column and nearby Call/Put OI and OI-change values.
	If your CSV uses a different layout, adjust `src/lib/parser.js` or send a sample and I'll adapt it.
- The dashboard uses a simple heuristic: if total Call OI > Put OI, it shows `bullish`, else `bearish`.

Next steps
- Add price feed to combine price + OI analysis for stronger "smart money" signals.
- Improve parsing/column mapping for different vendor CSV formats.
