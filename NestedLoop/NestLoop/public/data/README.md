Place CSV files here for the dashboard to pick up.

Preferred locations (checked in order):

- /data/weekly_data/weekly.csv
- /data/weekly/weekly.csv
- /data/weekly.csv

- /data/monthly_data/monthly.csv
- /data/monthly/monthly.csv
- /data/monthly.csv

- /data/next_month_data/next_month.csv
- /data/next_month/next_month.csv
- /data/next_month.csv

The app polls every 5 minutes and will load the first readable CSV it finds for each view. If you want to replace files automatically every 5 minutes, drop the new files into the corresponding `_data` folder (for example, `weekly_data/weekly.csv`).