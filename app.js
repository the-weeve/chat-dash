/* Aerovex Static Dashboard (v1)
   - Upload a CSV in-browser, compute KPIs, render charts.
   - No backend; safe for GitHub + Netlify.
*/
const $ = (id) => document.getElementById(id);

const fileInput = $("fileInput");
const dropzone = $("dropzone");
const fileMeta = $("fileMeta");
const rangeSelect = $("rangeSelect");
const channelSelect = $("channelSelect");
const clearBtn = $("clearBtn");
const downloadTemplateBtn = $("downloadTemplateBtn");

let spendChart = null;
let perfChart = null;

let currentDaily = []; // normalized daily rows
let currentRaw = [];   // normalized row-level (if needed later)

function toNumber(v) {
  if (v === null || v === undefined) return 0;
  const s = String(v).replace(/[%,$]/g, "").replace(/,/g, "").trim();
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

function formatMoney(n) {
  return n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 0 });
}
function formatInt(n) {
  return Math.round(n).toLocaleString();
}
function parseDate(s) {
  const d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

function normalizeHeaders(row) {
  // Map common export headers to our canonical headers.
  // Extend as needed for your exact exports.
  const map = {
    // date
    "date": "date",
    "day": "date",
    "start date": "date",
    "date start": "date",

    // spend
    "spend": "spend",
    "cost": "spend",
    "amount spent": "spend",
    "amount spent (usd)": "spend",
    "cost (usd)": "spend",

    // impressions
    "impressions": "impressions",

    // clicks
    "clicks": "clicks",
    "link clicks": "clicks",
    "clicks (all)": "clicks",

    // conversions
    "conversions": "conversions",
    "purchases": "conversions",
    "results": "conversions",
    "all conv.": "conversions",
    "all conversions": "conversions",

    // revenue / value
    "revenue": "revenue",
    "conversion value": "revenue",
    "purchase conversion value": "revenue",
    "conv. value": "revenue",

    // optional descriptors
    "channel": "channel",
    "source": "channel",
    "platform": "channel",
    "campaign": "campaign",
    "campaign name": "campaign",
  };

  const out = {};
  for (const [k, v] of Object.entries(row)) {
    const key = String(k).trim().toLowerCase();
    const mapped = map[key] || key;
    out[mapped] = v;
  }
  return out;
}

function enrichDefaults(rows) {
  // Ensure optional fields exist for filters.
  return rows.map(r => ({
    channel: (r.channel ?? "Unknown").toString().trim() || "Unknown",
    campaign: (r.campaign ?? "All Campaigns").toString().trim() || "All Campaigns",
    ...r
  }));
}

function sortRowsByDate(rows) {
  return rows
    .map(r => ({ ...r, _d: parseDate(r.date) }))
    .filter(r => r._d)
    .sort((a, b) => a._d - b._d);
}

function groupByDay(rows) {
  const map = new Map();
  for (const r of rows) {
    const d = r._d;
    const key = new Date(d.getFullYear(), d.getMonth(), d.getDate()).toISOString().slice(0,10);
    const channel = (r.channel ?? "Unknown").toString().trim() || "Unknown";

    // group by day+channel so channel filter works correctly
    const groupKey = `${key}|||${channel}`;

    if (!map.has(groupKey)) {
      map.set(groupKey, {
        date: key,
        channel,
        spend: 0,
        impressions: 0,
        clicks: 0,
        conversions: 0,
        revenue: 0
      });
    }
    const agg = map.get(groupKey);
    agg.spend += toNumber(r.spend);
    agg.impressions += toNumber(r.impressions);
    agg.clicks += toNumber(r.clicks);
    agg.conversions += toNumber(r.conversions);
    agg.revenue += toNumber(r.revenue);
  }
  return Array.from(map.values()).sort((a,b)=> a.date.localeCompare(b.date));
}

function unique(arr) {
  return Array.from(new Set(arr));
}

function updateChannelOptions(dailyRows) {
  const channels = unique(dailyRows.map(r => r.channel)).sort((a,b)=>a.localeCompare(b));
  // preserve "all"
  channelSelect.innerHTML = "";
  const optAll = document.createElement("option");
  optAll.value = "all";
  optAll.textContent = "All channels";
  channelSelect.appendChild(optAll);

  for (const c of channels) {
    const opt = document.createElement("option");
    opt.value = c;
    opt.textContent = c;
    channelSelect.appendChild(opt);
  }
  channelSelect.value = "all";
}

function applyFilters() {
  const range = rangeSelect.value;    // "all" or number days
  const channel = channelSelect.value; // "all" or channel name

  let rows = currentDaily.slice();

  if (channel !== "all") {
    rows = rows.filter(r => r.channel === channel);
  }

  // range filter uses the max date in the dataset
  if (range !== "all" && rows.length) {
    const days = Number(range);
    const maxDate = new Date(rows[rows.length - 1].date);
    const minDate = new Date(maxDate);
    minDate.setDate(minDate.getDate() - (days - 1)); // inclusive window
    rows = rows.filter(r => new Date(r.date) >= minDate);
  }

  // now collapse across channels (if "all") into per-day totals for charts/KPIs
  const perDay = new Map();
  for (const r of rows) {
    if (!perDay.has(r.date)) {
      perDay.set(r.date, { date: r.date, spend:0, impressions:0, clicks:0, conversions:0, revenue:0 });
    }
    const a = perDay.get(r.date);
    a.spend += r.spend;
    a.impressions += r.impressions;
    a.clicks += r.clicks;
    a.conversions += r.conversions;
    a.revenue += r.revenue;
  }
  const collapsed = Array.from(perDay.values()).sort((a,b)=> a.date.localeCompare(b.date));

  updateKPIs(collapsed);
  drawCharts(collapsed);
}

function updateKPIs(rows) {
  const spend = rows.reduce((s,r)=>s + r.spend, 0);
  const impressions = rows.reduce((s,r)=>s + r.impressions, 0);
  const clicks = rows.reduce((s,r)=>s + r.clicks, 0);
  const conversions = rows.reduce((s,r)=>s + r.conversions, 0);

  const ctr = impressions > 0 ? (clicks / impressions) : 0;
  const cpa = conversions > 0 ? (spend / conversions) : null;

  $("kpiSpend").textContent = formatMoney(spend);
  $("kpiImpr").textContent = formatInt(impressions);
  $("kpiClicks").textContent = formatInt(clicks);
  $("kpiConv").textContent = formatInt(conversions);

  const days = Math.max(1, rows.length);
  $("kpiSpendSub").textContent = `Avg/day: ${formatMoney(spend / days)}`;
  $("kpiImprSub").textContent = `Avg/day: ${formatInt(impressions / days)}`;
  $("kpiClicksSub").textContent = `CTR: ${(ctr * 100).toFixed(2)}%`;
  $("kpiConvSub").textContent = `CPA: ${cpa === null ? "—" : formatMoney(cpa)}`;
}

function drawCharts(daily) {
  const labels = daily.map(d => d.date);
  const spend = daily.map(d => d.spend);
  const clicks = daily.map(d => d.clicks);
  const conv = daily.map(d => d.conversions);

  if (spendChart) spendChart.destroy();
  spendChart = new Chart($("chartSpend"), {
    type: "line",
    data: {
      labels,
      datasets: [{ label: "Spend", data: spend, tension: 0.25 }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#e6edf3" } } },
      scales: {
        x: { ticks: { color: "#9aa4b2" }, grid: { color: "rgba(35,48,68,0.35)" } },
        y: { ticks: { color: "#9aa4b2" }, grid: { color: "rgba(35,48,68,0.35)" } }
      }
    }
  });

  if (perfChart) perfChart.destroy();
  perfChart = new Chart($("chartPerf"), {
    type: "line",
    data: {
      labels,
      datasets: [
        { label: "Clicks", data: clicks, tension: 0.25 },
        { label: "Conversions", data: conv, tension: 0.25 }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { labels: { color: "#e6edf3" } } },
      scales: {
        x: { ticks: { color: "#9aa4b2" }, grid: { color: "rgba(35,48,68,0.35)" } },
        y: { ticks: { color: "#9aa4b2" }, grid: { color: "rgba(35,48,68,0.35)" } }
      }
    }
  });
}

function handleCSV(file) {
  fileMeta.textContent = `Loading: ${file.name} (${Math.round(file.size / 1024).toLocaleString()} KB)`;

  Papa.parse(file, {
    header: true,
    skipEmptyLines: true,
    complete: (results) => {
      const raw = results.data || [];
      const normalized = enrichDefaults(raw.map(normalizeHeaders));

      if (!normalized.length || !normalized[0].date) {
        fileMeta.textContent = `Loaded ${raw.length} rows, but couldn't find a "date" column. Rename your date column to "date" or update the mapping in app.js.`;
        return;
      }

      const sorted = sortRowsByDate(normalized);
      if (!sorted.length) {
        fileMeta.textContent = `Loaded ${raw.length} rows, but couldn't parse any dates. Use YYYY-MM-DD in the date column.`;
        return;
      }

      currentRaw = sorted;
      currentDaily = groupByDay(sorted);

      updateChannelOptions(currentDaily);
      fileMeta.textContent = `Loaded ${raw.length.toLocaleString()} rows → ${currentDaily.length.toLocaleString()} day+channel records`;
      applyFilters();
    },
    error: (err) => {
      fileMeta.textContent = `Error parsing CSV: ${err?.message || err}`;
    }
  });
}

// Drag & drop styling
["dragenter", "dragover"].forEach(evt =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault(); e.stopPropagation();
    dropzone.style.borderColor = "#4f8cff";
  })
);
["dragleave", "drop"].forEach(evt =>
  dropzone.addEventListener(evt, (e) => {
    e.preventDefault(); e.stopPropagation();
    dropzone.style.borderColor = "#233044";
  })
);

dropzone.addEventListener("drop", (e) => {
  const file = e.dataTransfer?.files?.[0];
  if (file) handleCSV(file);
});

fileInput.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) handleCSV(file);
});

rangeSelect.addEventListener("change", applyFilters);
channelSelect.addEventListener("change", applyFilters);

clearBtn.addEventListener("click", () => {
  fileInput.value = "";
  loadDemo();
  fileMeta.textContent = "No file loaded (demo data shown).";
});

downloadTemplateBtn.addEventListener("click", () => {
  const rows = [
    ["date","channel","campaign","spend","impressions","clicks","conversions","revenue"],
    ["2026-01-01","Meta","Winter Promo",120,4200,82,6,0],
    ["2026-01-02","Google Ads","Brand Search",140,5100,95,7,0],
  ];
  const csv = rows.map(r => r.join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "dashboard_template.csv";
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
});

function loadDemo() {
  // Demo data across two channels
  const demo = [
    {date:"2025-12-15", channel:"Meta", spend:120, impressions:4200, clicks:82, conversions:6},
    {date:"2025-12-16", channel:"Meta", spend:140, impressions:5100, clicks:95, conversions:7},
    {date:"2025-12-17", channel:"Meta", spend:110, impressions:4700, clicks:76, conversions:5},
    {date:"2025-12-18", channel:"Meta", spend:160, impressions:5600, clicks:108, conversions:9},
    {date:"2025-12-19", channel:"Meta", spend:150, impressions:5400, clicks:102, conversions:8},

    {date:"2025-12-15", channel:"Google Ads", spend:70, impressions:2800, clicks:60, conversions:3},
    {date:"2025-12-16", channel:"Google Ads", spend:80, impressions:3000, clicks:64, conversions:4},
    {date:"2025-12-17", channel:"Google Ads", spend:65, impressions:2600, clicks:56, conversions:3},
    {date:"2025-12-18", channel:"Google Ads", spend:90, impressions:3400, clicks:72, conversions:5},
    {date:"2025-12-19", channel:"Google Ads", spend:85, impressions:3300, clicks:70, conversions:4},
  ];

  const sorted = sortRowsByDate(demo);
  currentRaw = sorted;
  currentDaily = groupByDay(sorted);
  updateChannelOptions(currentDaily);
  applyFilters();
}
loadDemo();
