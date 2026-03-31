// Port Douglas Weather — Daily Summaries page logic

const STATION_START = '2025-03'; // earliest month with data
let currentMonth = currentMonthAEST();
let gridYear = null; // year shown in the dropdown grid

function init() {
  updateMonthDisplay();
  loadSummaries();

  // Close dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (gridClickInProgress) { gridClickInProgress = false; return; }
    const nav = document.getElementById('monthNav');
    if (!nav.contains(e.target)) closeMonthGrid();
  });

  // Event delegation on the grid — handles year arrows and month buttons
  // so we don't rely on inline onclick surviving innerHTML replacement
  document.getElementById('monthGrid').addEventListener('mousedown', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    // Flag to prevent the document click handler from closing the grid
    gridClickInProgress = true;
    const action = btn.dataset.action;
    if (action === 'prevYear') gridPrevYear();
    else if (action === 'nextYear') gridNextYear();
    else if (action === 'month') goToMonth(btn.dataset.month);
  });
}

let gridClickInProgress = false;

function prevMonth() {
  const prev = offsetMonth(currentMonth, -1);
  if (prev >= STATION_START) {
    currentMonth = prev;
    updateMonthDisplay();
    loadSummaries();
  }
}

function nextMonth() {
  const latest = currentMonthAEST();
  const next = offsetMonth(currentMonth, 1);
  if (next <= latest) {
    currentMonth = next;
    updateMonthDisplay();
    loadSummaries();
  }
}

function goToMonth(monthStr) {
  currentMonth = monthStr;
  closeMonthGrid();
  updateMonthDisplay();
  loadSummaries();
}

function goLatest() {
  currentMonth = currentMonthAEST();
  closeMonthGrid();
  updateMonthDisplay();
  loadSummaries();
}

function updateMonthDisplay() {
  document.getElementById('monthDisplay').textContent = formatMonth(currentMonth);

  // Disable arrows at boundaries
  const prevBtn = document.getElementById('monthPrev');
  const nextBtn = document.getElementById('monthNext');
  prevBtn.disabled = offsetMonth(currentMonth, -1) < STATION_START;
  nextBtn.disabled = offsetMonth(currentMonth, 1) > currentMonthAEST();
}

function toggleMonthGrid() {
  const grid = document.getElementById('monthGrid');
  const btn = document.getElementById('monthDisplay');
  const isOpen = grid.classList.contains('open');

  if (isOpen) {
    closeMonthGrid();
  } else {
    gridYear = parseInt(currentMonth.split('-')[0]);
    renderMonthGrid();
    grid.classList.add('open');
    btn.classList.add('open');
  }
}

function closeMonthGrid() {
  document.getElementById('monthGrid').classList.remove('open');
  document.getElementById('monthDisplay').classList.remove('open');
}

function renderMonthGrid() {
  const latest = currentMonthAEST();
  const startYear = parseInt(STATION_START.split('-')[0]);
  const startMonth = parseInt(STATION_START.split('-')[1]);
  const latestYear = parseInt(latest.split('-')[0]);
  const latestMonth = parseInt(latest.split('-')[1]);
  const currentM = parseInt(currentMonth.split('-')[1]);
  const currentY = parseInt(currentMonth.split('-')[0]);

  const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
    'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  let html = `
    <div class="month-grid-year">
      <button data-action="prevYear" ${gridYear <= startYear ? 'disabled' : ''}>&lsaquo;</button>
      <span>${gridYear}</span>
      <button data-action="nextYear" ${gridYear >= latestYear ? 'disabled' : ''}>&rsaquo;</button>
    </div>
    <div class="month-grid-months">
  `;

  for (let m = 1; m <= 12; m++) {
    const monthStr = `${gridYear}-${String(m).padStart(2, '0')}`;
    const isBefore = gridYear < startYear || (gridYear === startYear && m < startMonth);
    const isAfter = gridYear > latestYear || (gridYear === latestYear && m > latestMonth);
    const disabled = isBefore || isAfter;
    const isActive = gridYear === currentY && m === currentM;

    html += `<button data-action="month" data-month="${monthStr}" ${disabled ? 'disabled' : ''} class="${isActive ? 'active' : ''}">${monthNames[m - 1]}</button>`;
  }

  html += '</div>';
  document.getElementById('monthGrid').innerHTML = html;
}

function gridPrevYear() {
  const startYear = parseInt(STATION_START.split('-')[0]);
  if (gridYear > startYear) {
    gridYear--;
    renderMonthGrid();
  }
}

function gridNextYear() {
  const latestYear = parseInt(currentMonthAEST().split('-')[0]);
  if (gridYear < latestYear) {
    gridYear++;
    renderMonthGrid();
  }
}

async function loadSummaries() {
  const { startTime, endTime } = monthToTimestamps(currentMonth);

  document.getElementById('pageTitle').textContent =
    `${formatMonth(currentMonth)} — Daily Summaries`;

  document.getElementById('summaryTableWrapper').innerHTML =
    '<div class="loading"><div class="spinner"></div></div>';

  try {
    const data = await fetchDailySummary(startTime, endTime);

    // Fetch dewpoint timeseries per day (API limits timeseries to ~1 day)
    const entries = Array.isArray(data) ? data : [data];
    const dayDates = entries
      .filter(e => e.DailySummaryWeather)
      .map(e => {
        const d = toAEST(e.DailySummaryWeather.DailyDate);
        return d.toISOString().split('T')[0];
      });

    const dewFetches = dayDates.map(dateStr => {
      const { startTime: ds, endTime: de } = dayToTimestamps(dateStr);
      return fetchTimeseries(['dewpoint'], ds, de, 30).catch(() => []);
    });
    const dewResults = await Promise.all(dewFetches);

    // Merge all day results into one dailyDewpoints map
    const dailyDewpoints = {};
    for (let i = 0; i < dayDates.length; i++) {
      const dd = computeDailyDewpoints(dewResults[i]);
      Object.assign(dailyDewpoints, dd);
    }

    renderTable(data, dailyDewpoints);
  } catch (err) {
    document.getElementById('summaryTableWrapper').innerHTML =
      '<div class="error-msg">Failed to load daily summaries. Please try again.</div>';
    console.error(err);
  }
}

/** Compute daily average and max dewpoint from timeseries data, keyed by YYYY-MM-DD */
function computeDailyDewpoints(tsData) {
  const parsed = parseTimeseries(tsData);
  const dewPts = parsed.dewpoint || [];
  const byDay = {};
  for (const pt of dewPts) {
    if (pt.value == null) continue;
    const d = toAEST(pt.time);
    const key = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    if (!byDay[key]) byDay[key] = { sum: 0, count: 0, max: -Infinity };
    byDay[key].sum += pt.value;
    byDay[key].count++;
    if (pt.value > byDay[key].max) byDay[key].max = pt.value;
  }
  const result = {};
  for (const [key, val] of Object.entries(byDay)) {
    result[key] = { avg: val.sum / val.count, max: val.max };
  }
  return result;
}

// solarDesc() is now in utils.js

function renderTable(data, dailyDewpoints) {
  // Handle both single object and array responses
  const entries = Array.isArray(data) ? data : [data];

  if (entries.length === 0 || !entries[0].DailySummaryWeather) {
    document.getElementById('summaryTableWrapper').innerHTML =
      '<div class="error-msg">No data available for this period.</div>';
    return;
  }

  // Extract daily summaries and sort by date
  const days = entries
    .filter(e => e.DailySummaryWeather)
    .map(e => e.DailySummaryWeather)
    .sort((a, b) => a.DailyDate - b.DailyDate);

  // Find extremes for highlighting
  const minTemps = days.map(d => d.MinTemperature).filter(v => v != null);
  const maxTemps = days.map(d => d.MaxTemperature).filter(v => v != null);
  const rains = days.map(d => d.Total24hPrecipitation).filter(v => v != null && v > 0);

  const coolestMin = Math.min(...minTemps);
  const warmestMin = Math.max(...minTemps);
  const coolestMax = Math.min(...maxTemps);
  const warmestMax = Math.max(...maxTemps);
  const heaviestRain = rains.length ? Math.max(...rains) : 0;
  const lightestRain = rains.length ? Math.min(...rains) : 0;

  // Wind extremes (in m/s for comparison)
  const windVals = days.map(d => d.MaxAvg10minWindSpeed).filter(v => v != null);
  const gustVals = days.map(d => d.MaxWindGust).filter(v => v != null);
  const maxWind = windVals.length ? Math.max(...windVals) : null;
  const minWind = windVals.length ? Math.min(...windVals) : null;
  const maxGustVal = gustVals.length ? Math.max(...gustVals) : null;
  const minGustVal = gustVals.length ? Math.min(...gustVals) : null;

  // Compute averages
  const avgMinTemp = minTemps.length ? (minTemps.reduce((a, b) => a + b, 0) / minTemps.length) : null;
  const avgMaxTemp = maxTemps.length ? (maxTemps.reduce((a, b) => a + b, 0) / maxTemps.length) : null;
  const totalRain = days.reduce((sum, d) => sum + (d.Total24hPrecipitation || 0), 0);

  // Wind averages (in knots)
  const avgWinds = days.map(d => d.MaxAvg10minWindSpeed).filter(v => v != null);
  const avgMaxAvgWind = avgWinds.length ? (avgWinds.reduce((a, b) => a + b, 0) / avgWinds.length) : null;
  const gusts = days.map(d => d.MaxWindGust).filter(v => v != null);
  const avgMaxGust = gusts.length ? (gusts.reduce((a, b) => a + b, 0) / gusts.length) : null;

  // Solar MJ/m² per day
  const solarMJs = days.map(d => d.Total24hIrradiance != null ? d.Total24hIrradiance * 60 / 1000000 : null);
  const validSolarMJs = solarMJs.filter(v => v != null);
  const avgSolarMJ = validSolarMJs.length ? (validSolarMJs.reduce((a, b) => a + b, 0) / validSolarMJs.length) : null;

  // Highest extremes with dates
  const extremeMinDay = days.reduce((best, d) => d.MinTemperature != null && (best == null || d.MinTemperature < best.MinTemperature) ? d : best, null);
  const extremeMaxDay = days.reduce((best, d) => d.MaxTemperature != null && (best == null || d.MaxTemperature > best.MaxTemperature) ? d : best, null);
  const extremeWindDay = days.reduce((best, d) => d.MaxAvg10minWindSpeed != null && (best == null || d.MaxAvg10minWindSpeed > best.MaxAvg10minWindSpeed) ? d : best, null);
  const extremeGustDay = days.reduce((best, d) => d.MaxWindGust != null && (best == null || d.MaxWindGust > best.MaxWindGust) ? d : best, null);
  const extremeSolarDay = days.reduce((best, d, i) => solarMJs[i] != null && (best == null || solarMJs[i] > best.mj) ? { day: d, mj: solarMJs[i] } : best, null);
  const highestRainDay = days.reduce((best, d) => d.Total24hPrecipitation != null && (best == null || d.Total24hPrecipitation > best.Total24hPrecipitation) ? d : best, null);

  // Lowest extremes with dates
  const highMinDay = days.reduce((best, d) => d.MinTemperature != null && (best == null || d.MinTemperature > best.MinTemperature) ? d : best, null);
  const lowMaxDay = days.reduce((best, d) => d.MaxTemperature != null && (best == null || d.MaxTemperature < best.MaxTemperature) ? d : best, null);
  const lowestWindDay = days.reduce((best, d) => d.MaxAvg10minWindSpeed != null && (best == null || d.MaxAvg10minWindSpeed < best.MaxAvg10minWindSpeed) ? d : best, null);
  const lowestGustDay = days.reduce((best, d) => d.MaxWindGust != null && (best == null || d.MaxWindGust < best.MaxWindGust) ? d : best, null);
  const lowestSolarDay = days.reduce((best, d, i) => solarMJs[i] != null && (best == null || solarMJs[i] < best.mj) ? { day: d, mj: solarMJs[i] } : best, null);
  const lowestRainDay = days.reduce((best, d) => d.Total24hPrecipitation != null && (best == null || d.Total24hPrecipitation < best.Total24hPrecipitation) ? d : best, null);

  // Dewpoint daily averages for bolding extremes
  const dewAvgs = Object.values(dailyDewpoints).map(d => d.avg);

  let html = `
    <table class="obs-table">
      <thead>
        <tr>
          <th>Date</th>
          <th>Min Temp (°C)</th>
          <th>Max Temp (°C)</th>
          <th>Avg Dew Pt (°C)</th>
          <th>Max Avg Wind (kt)</th>
          <th>Max Gust (kt)</th>
          <th>Rain (mm)</th>
          <th>Sky</th>
        </tr>
      </thead>
      <tbody>
  `;

  for (const day of days) {
    const dateTs = day.DailyDate;
    const dateLabel = formatDateShort(dateTs);
    const dayName = formatDayName(dateTs);
    const dateISO = toAEST(dateTs).toISOString().split('T')[0];

    let minT = day.MinTemperature != null ? day.MinTemperature.toFixed(1) : '-';
    let maxT = day.MaxTemperature != null ? day.MaxTemperature.toFixed(1) : '-';
    let avgWind = day.MaxAvg10minWindSpeed != null ? msToKnots(day.MaxAvg10minWindSpeed).toFixed(0) : '-';
    let gust = day.MaxWindGust != null ? msToKnots(day.MaxWindGust).toFixed(0) : '-';
    let rain = day.Total24hPrecipitation != null ? day.Total24hPrecipitation.toFixed(1) : '-';
    const solarMJ = day.Total24hIrradiance != null ? (day.Total24hIrradiance * 60 / 1000000).toFixed(1) : null;
    const solar = solarDesc(solarMJ, dateTs);
    const dewDay = dailyDewpoints[dateISO];
    let dewAvg = dewDay ? dewDay.avg.toFixed(1) : '-';

    // Bold extremes (lowest and highest in each column)
    const b = v => `<b>${v}</b>`;
    const n = days.length;
    if (n > 1) {
      if (day.MinTemperature === coolestMin || day.MinTemperature === warmestMin) minT = b(minT);
      if (day.MaxTemperature === coolestMax || day.MaxTemperature === warmestMax) maxT = b(maxT);
      if (day.MaxAvg10minWindSpeed === maxWind || day.MaxAvg10minWindSpeed === minWind) avgWind = b(avgWind);
      if (day.MaxWindGust === maxGustVal || day.MaxWindGust === minGustVal) gust = b(gust);
      if (day.Total24hPrecipitation === heaviestRain && heaviestRain > 0) rain = b(rain);
      if (day.Total24hPrecipitation != null && day.Total24hPrecipitation > 0 && day.Total24hPrecipitation === lightestRain) rain = b(rain);
      if (dewDay && dewAvgs.length > 1) {
        const minDew = Math.min(...dewAvgs);
        const maxDew = Math.max(...dewAvgs);
        if (Math.abs(dewDay.avg - minDew) < 0.05 || Math.abs(dewDay.avg - maxDew) < 0.05) dewAvg = b(dewAvg);
      }
    }

    // Highlight classes
    let minCellClass = '';
    let maxCellClass = '';
    if (day.MinTemperature === coolestMin && minTemps.length > 1) minCellClass = 'cell-highlight-cool';
    if (day.MinTemperature === warmestMin && minTemps.length > 1) minCellClass = 'cell-highlight-warm';
    if (day.MaxTemperature === coolestMax && maxTemps.length > 1) maxCellClass = 'cell-highlight-cool';
    if (day.MaxTemperature === warmestMax && maxTemps.length > 1) maxCellClass = 'cell-highlight-warm';

    html += `
      <tr>
        <td style="text-align:left"><a href="graphs.html#${dateISO}" style="color:var(--accent)">${dayName.substring(0, 3)} ${dateLabel}</a></td>
        <td class="${minCellClass} ${tempBgClass(day.MinTemperature)}">${minT}</td>
        <td class="${maxCellClass} ${tempBgClass(day.MaxTemperature)}">${maxT}</td>
        <td class="${dewDay ? dewBgClass(dewDay.avg) : ''}">${dewAvg}</td>
        <td class="${windBgClass(day.MaxAvg10minWindSpeed != null ? msToKnots(day.MaxAvg10minWindSpeed) : null)}">${avgWind}</td>
        <td class="${windBgClass(day.MaxWindGust != null ? msToKnots(day.MaxWindGust) : null)}">${gust}</td>
        <td class="${rainBgClass(day.Total24hPrecipitation)}">${rain}</td>
        <td>${solarMJ != null ? skyIcon(solar, `${solar} — ${solarMJ} MJ/m²`) : skyIcon(solar)}</td>
      </tr>
    `;
  }

  // Dewpoint averages and extremes
  const avgDewpoint = dewAvgs.length ? (dewAvgs.reduce((a, b) => a + b, 0) / dewAvgs.length) : null;
  let extremeDewDay = null;
  let extremeDewMax = -Infinity;
  let extremeDewDate = '';
  let lowestDewDay = null;
  let lowestDewMin = Infinity;
  let lowestDewDate = '';
  for (const day of days) {
    const iso = toAEST(day.DailyDate).toISOString().split('T')[0];
    const dd = dailyDewpoints[iso];
    if (dd && dd.max > extremeDewMax) {
      extremeDewMax = dd.max;
      extremeDewDay = day;
      extremeDewDate = formatDateShort(day.DailyDate);
    }
    if (dd && dd.avg < lowestDewMin) {
      lowestDewMin = dd.avg;
      lowestDewDay = day;
      lowestDewDate = formatDateShort(day.DailyDate);
    }
  }

  // Averages row (includes total rain)
  html += `
    <tr class="totals-row">
      <td style="text-align:left">${formatMonth(currentMonth)} Averages</td>
      <td>${avgMinTemp != null ? avgMinTemp.toFixed(1) : '-'}</td>
      <td>${avgMaxTemp != null ? avgMaxTemp.toFixed(1) : '-'}</td>
      <td>${avgDewpoint != null ? avgDewpoint.toFixed(1) : '-'}</td>
      <td>${avgMaxAvgWind != null ? msToKnots(avgMaxAvgWind).toFixed(1) : '-'}</td>
      <td>${avgMaxGust != null ? msToKnots(avgMaxGust).toFixed(1) : '-'}</td>
      <td class="${rainClass(totalRain)}">${totalRain.toFixed(1)} total</td>
      <td>${avgSolarMJ != null ? avgSolarMJ.toFixed(1) + ' MJ' : '-'}</td>
    </tr>
  `;

  // Lowest row
  const fmtExtremeDate = (day) => day ? formatDateShort(day.DailyDate) : '';
  html += `
    <tr class="totals-row">
      <td style="text-align:left">${formatMonth(currentMonth)} Lowest</td>
      <td>${extremeMinDay ? extremeMinDay.MinTemperature.toFixed(1) + ' (' + fmtExtremeDate(extremeMinDay) + ')' : '-'}</td>
      <td>${lowMaxDay ? lowMaxDay.MaxTemperature.toFixed(1) + ' (' + fmtExtremeDate(lowMaxDay) + ')' : '-'}</td>
      <td>${lowestDewDay ? lowestDewMin.toFixed(1) + ' (' + lowestDewDate + ')' : '-'}</td>
      <td>${lowestWindDay ? msToKnots(lowestWindDay.MaxAvg10minWindSpeed).toFixed(1) + ' (' + fmtExtremeDate(lowestWindDay) + ')' : '-'}</td>
      <td>${lowestGustDay ? msToKnots(lowestGustDay.MaxWindGust).toFixed(1) + ' (' + fmtExtremeDate(lowestGustDay) + ')' : '-'}</td>
      <td>${lowestRainDay ? lowestRainDay.Total24hPrecipitation.toFixed(1) + ' (' + fmtExtremeDate(lowestRainDay) + ')' : '-'}</td>
      <td>${lowestSolarDay ? Math.max(0, lowestSolarDay.mj).toFixed(1) + ' MJ (' + fmtExtremeDate(lowestSolarDay.day) + ')' : '-'}</td>
    </tr>
  `;

  // Highest row
  html += `
    <tr class="totals-row">
      <td style="text-align:left">${formatMonth(currentMonth)} Highest</td>
      <td>${highMinDay ? highMinDay.MinTemperature.toFixed(1) + ' (' + fmtExtremeDate(highMinDay) + ')' : '-'}</td>
      <td>${extremeMaxDay ? extremeMaxDay.MaxTemperature.toFixed(1) + ' (' + fmtExtremeDate(extremeMaxDay) + ')' : '-'}</td>
      <td>${extremeDewDay ? extremeDewMax.toFixed(1) + ' (' + extremeDewDate + ')' : '-'}</td>
      <td>${extremeWindDay ? msToKnots(extremeWindDay.MaxAvg10minWindSpeed).toFixed(1) + ' (' + fmtExtremeDate(extremeWindDay) + ')' : '-'}</td>
      <td>${extremeGustDay ? msToKnots(extremeGustDay.MaxWindGust).toFixed(1) + ' (' + fmtExtremeDate(extremeGustDay) + ')' : '-'}</td>
      <td>${highestRainDay ? highestRainDay.Total24hPrecipitation.toFixed(1) + ' (' + fmtExtremeDate(highestRainDay) + ')' : '-'}</td>
      <td>${extremeSolarDay ? extremeSolarDay.mj.toFixed(1) + ' MJ (' + fmtExtremeDate(extremeSolarDay.day) + ')' : '-'}</td>
    </tr>
  `;

  html += '</tbody></table>';
  document.getElementById('summaryTableWrapper').innerHTML = html;
}

function toggleNav() {
  document.getElementById('mainNav').classList.toggle('open');
}

init();
