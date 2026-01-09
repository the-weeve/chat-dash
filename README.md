# Aerovex Static Marketing Dashboard (v1)

A single-page static dashboard you can host on GitHub + Netlify.

## Files
- `index.html` — UI/layout
- `styles.css` — styling
- `app.js` — CSV parsing, KPIs, charts
- `data/sample.csv` — example file you can upload

## Run locally
Just open `index.html` in a browser (Chrome/Edge).  
If your browser blocks local file access, run a tiny local server:

**Python**
```bash
python -m http.server 8000
```
Then open `http://localhost:8000`

## Deploy to Netlify
1. Push this folder to a GitHub repo.
2. Netlify → Add new site → Import from Git → select the repo.
3. Build command: *(leave blank)*
4. Publish directory: `/` (repo root)
5. Deploy.

## CSV format (canonical)
Required columns:
- `date` (YYYY-MM-DD)
- `spend`
- `impressions`
- `clicks`
- `conversions`

Optional:
- `revenue`
- `channel` (e.g., Meta, Google Ads)
- `campaign`

The app will auto-map many common Meta/Google export column names to these fields (see `normalizeHeaders()` in `app.js`).

## Privacy
This dashboard is static: all parsing and charting happens in your browser.
No data is sent anywhere unless you add integrations later.
