// Port Douglas Weather — Climate page logic

const STATION_START = '2025-03';
const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN',
  'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

async function init() {
  try {
    const [allData, dewData] = await Promise.all([
      fetchAllMonthlyData(),
      fetchAllMonthlyDewpoints()
    ]);
    const stats = aggregateByMonth(allData, dewData);
    renderAverages(stats);
    renderDailyRecords(stats);
    renderMonthlyRecords(stats);
  } catch (err) {
    console.error('Climate load error:', err);
    const msg = '<div class="error-msg">Failed to load climate data. Please try again.</div>';
    document.getElementById('averagesTable').innerHTML = msg;
    document.getElementById('dailyRecordsTable').innerHTML = msg;
    document.getElementById('monthlyRecordsTable').innerHTML = msg;
  }
}

/** Fetch daily summaries for every month from station start to current */
async function fetchAllMonthlyData() {
  const latest = currentMonthAEST();
  const months = [];
  let m = STATION_START;
  while (m <= latest) {
    months.push(m);
    m = offsetMonth(m, 1);
  }

  const fetches = months.map(month => {
    const { startTime, endTime } = monthToTimestamps(month);
    return fetchDailySummary(startTime, endTime)
      .then(data => ({ month, data }))
      .catch(() => ({ month, data: [] }));
  });

  return Promise.all(fetches);
}

/** Fetch dewpoint timeseries per-day for all months, compute daily min/max/avg.
 *  The API caps timeseries at ~49 points (~1 day), so we must fetch each day individually.
 *  Uses 60-min resolution (24 pts/day) to reduce load while still capturing extremes. */
async function fetchAllMonthlyDewpoints() {
  const latest = currentMonthAEST();
  const months = [];
  let m = STATION_START;
  while (m <= latest) {
    months.push(m);
    m = offsetMonth(m, 1);
  }

  // Build list of all dates up to today
  const now = new Date();
  const aest = new Date(now.getTime() + 10 * 3600000);
  const today = `${aest.getUTCFullYear()}-${String(aest.getUTCMonth() + 1).padStart(2, '0')}-${String(aest.getUTCDate()).padStart(2, '0')}`;

  const allDates = [];
  for (const month of months) {
    const [y, mo] = month.split('-').map(Number);
    const daysInMonth = new Date(y, mo, 0).getDate();
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      if (iso <= today) allDates.push(iso);
    }
  }

  // Fire ALL requests concurrently — each is small (24 points at 60-min res)
  const allDailyDew = {};
  const fetches = allDates.map(dateStr => {
    const { startTime, endTime } = dayToTimestamps(dateStr);
    return fetchTimeseries(['dewpoint'], startTime, endTime, 60)
      .then(tsData => {
        if (!tsData || !tsData.length) return;
        const parsed = parseTimeseries(tsData);
        const dewPts = parsed.dewpoint || [];
        if (dewPts.length === 0) return;
        let sum = 0, count = 0, max = -Infinity, min = Infinity;
        for (const pt of dewPts) {
          if (pt.value == null) continue;
          sum += pt.value;
          count++;
          if (pt.value > max) max = pt.value;
          if (pt.value < min) min = pt.value;
        }
        if (count > 0) {
          allDailyDew[dateStr] = { avg: sum / count, max, min };
        }
      })
      .catch(() => {});
  });

  await Promise.all(fetches);
  return allDailyDew;
}

/**
 * Aggregate all daily data by calendar month (1-12).
 * Returns an object with months[1..12] and an 'annual' entry.
 */
function aggregateByMonth(allData, dewData) {
  const months = {};
  for (let i = 1; i <= 12; i++) months[i] = { days: [], monthlyInstances: [], dewDays: [] };

  const allDays = [];
  const allDewDays = [];
  const monthlyInstanceMap = {};

  for (const { month, data } of allData) {
    const entries = Array.isArray(data) ? data : [data];
    const days = entries
      .filter(e => e.DailySummaryWeather)
      .map(e => e.DailySummaryWeather);

    if (days.length < 10) continue;

    const EXCLUDE_RAIN = ['2026-01', '2026-02'];
    const excludeRain = EXCLUDE_RAIN.includes(month);
    if (excludeRain) {
      for (const d of days) d.Total24hPrecipitation = null;
    }

    const calMonth = parseInt(month.split('-')[1]);

    months[calMonth].days.push(...days);
    allDays.push(...days);

    // Collect dew point data for days in this month (with date attached)
    const dewDaysForMonth = [];
    for (const d of days) {
      const dateObj = toAEST(d.DailyDate);
      const iso = `${dateObj.getUTCFullYear()}-${String(dateObj.getUTCMonth() + 1).padStart(2, '0')}-${String(dateObj.getUTCDate()).padStart(2, '0')}`;
      if (dewData[iso]) {
        const dewEntry = { ...dewData[iso], date: iso };
        dewDaysForMonth.push(dewEntry);
        months[calMonth].dewDays.push(dewEntry);
        allDewDays.push(dewEntry);
      }
    }

    const minTemps = days.map(d => d.MinTemperature).filter(v => v != null);
    const maxTemps = days.map(d => d.MaxTemperature).filter(v => v != null);
    const validRains = days.map(d => d.Total24hPrecipitation).filter(v => v != null);
    const totalRain = validRains.length ? validRains.reduce((a, b) => a + b, 0) : null;
    const solarVals = days.map(d => d.Total24hIrradiance).filter(v => v != null && v > 0 && (v * 60 / 1000000) >= 1);
    const solarMJs = solarVals.map(v => v * 60 / 1000000);
    const avgSolar = solarMJs.length ? solarMJs.reduce((a, b) => a + b, 0) / solarMJs.length : null;
    const totalSolar = solarMJs.length ? solarMJs.reduce((a, b) => a + b, 0) : null;

    // Dew point monthly instance stats
    const dewAvgs = dewDaysForMonth.map(d => d.avg);
    const avgDew = dewAvgs.length ? dewAvgs.reduce((a, b) => a + b, 0) / dewAvgs.length : null;

    const instance = {
      month,
      calMonth,
      avgMax: maxTemps.length ? maxTemps.reduce((a, b) => a + b, 0) / maxTemps.length : null,
      avgMin: minTemps.length ? minTemps.reduce((a, b) => a + b, 0) / minTemps.length : null,
      totalRain,
      avgDew,
      avgSolar,
      totalSolar,
      dayCount: days.length
    };

    months[calMonth].monthlyInstances.push(instance);
    monthlyInstanceMap[month] = instance;
  }

  for (let i = 1; i <= 12; i++) {
    months[i].stats = computeMonthStats(months[i]);
  }

  const annualStats = computeMonthStats({
    days: allDays,
    monthlyInstances: Object.values(monthlyInstanceMap),
    dewDays: allDewDays
  });

  // Annual mean rain = sum of all monthly mean rains
  if (annualStats) {
    let annualMeanRain = 0;
    for (let i = 1; i <= 12; i++) {
      if (months[i].stats && months[i].stats.meanRain != null) {
        annualMeanRain += months[i].stats.meanRain;
      }
    }
    annualStats.meanRain = annualMeanRain;
  }

  return { months, annual: annualStats };
}

/** Helper: get AEST date string from a daily summary record */
function dayDate(d) {
  const dt = toAEST(d.DailyDate);
  return `${dt.getUTCDate()}/${dt.getUTCMonth() + 1}/${dt.getUTCFullYear()}`;
}

/** Helper: find extreme value and its date from daily records */
function findExtreme(days, field, isMax) {
  let best = null;
  let bestDate = null;
  for (const d of days) {
    const v = d[field];
    if (v == null) continue;
    if (best == null || (isMax ? v > best : v < best)) {
      best = v;
      bestDate = dayDate(d);
    }
  }
  return { value: best, date: bestDate };
}

/** Helper: find extreme from dew point day entries */
function findDewExtreme(dewDays, field, isMax) {
  let best = null;
  let bestDate = null;
  for (const d of dewDays) {
    const v = d[field];
    if (v == null || v === -Infinity || v === Infinity) continue;
    if (best == null || (isMax ? v > best : v < best)) {
      best = v;
      bestDate = d.date ? formatRecordDate(d.date) : null;
    }
  }
  return { value: best, date: bestDate };
}

/** Format ISO date (YYYY-MM-DD) to display date (D/M/YYYY) */
function formatRecordDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d}/${m}/${y}`;
}

/** Helper: find extreme solar value and date.
 *  Filter out days with solar < 1 MJ/m² — sensor errors or partial days */
function findSolarExtreme(days, isMax) {
  let best = null;
  let bestDate = null;
  for (const d of days) {
    const v = d.Total24hIrradiance;
    if (v == null || v <= 0) continue;
    const mj = v * 60 / 1000000;
    if (mj < 1) continue; // skip sensor errors and partial days
    if (best == null || (isMax ? mj > best : mj < best)) {
      best = mj;
      bestDate = dayDate(d);
    }
  }
  return { value: best, date: bestDate };
}

/** Compute averages and records for a set of days, dew days, and monthly instances */
function computeMonthStats({ days, monthlyInstances, dewDays }) {
  if (days.length === 0) return null;
  dewDays = dewDays || [];

  const minTemps = days.map(d => d.MinTemperature).filter(v => v != null);
  const maxTemps = days.map(d => d.MaxTemperature).filter(v => v != null);
  const rains = days.map(d => d.Total24hPrecipitation).filter(v => v != null);
  const solarVals = days.map(d => d.Total24hIrradiance).filter(v => v != null && v > 0 && (v * 60 / 1000000) >= 1);

  // Long term averages
  const meanMax = maxTemps.length ? maxTemps.reduce((a, b) => a + b, 0) / maxTemps.length : null;
  const meanMin = minTemps.length ? minTemps.reduce((a, b) => a + b, 0) / minTemps.length : null;

  // Mean rain
  const totalRainAll = rains.reduce((a, b) => a + b, 0);
  const numInstances = monthlyInstances.length || 1;
  const meanRain = rains.length ? totalRainAll / numInstances : null;

  // Mean rain days per month instance
  const rainDays = rains.filter(v => v >= 0.2).length;
  const meanRainDays = rains.length ? rainDays / numInstances : null;

  // Mean daily solar (MJ/m²)
  const solarMJs = solarVals.map(v => v * 60 / 1000000);
  const meanSolar = solarMJs.length ? solarMJs.reduce((a, b) => a + b, 0) / solarMJs.length : null;

  // Mean dew point (average of daily averages)
  const dewAvgs = dewDays.map(d => d.avg).filter(v => v != null);
  const meanDew = dewAvgs.length ? dewAvgs.reduce((a, b) => a + b, 0) / dewAvgs.length : null;

  // Daily records — temperature (with dates)
  const highMaxR = findExtreme(days, 'MaxTemperature', true);
  const lowMaxR = findExtreme(days, 'MaxTemperature', false);
  const highMinR = findExtreme(days, 'MinTemperature', true);
  const lowMinR = findExtreme(days, 'MinTemperature', false);

  // Daily records — rain (with date)
  const highRainDayR = findExtreme(days, 'Total24hPrecipitation', true);

  // Daily records — dew point (with dates)
  const highDewR = findDewExtreme(dewDays, 'max', true);
  const lowDewR = findDewExtreme(dewDays, 'min', false);

  // Daily records — solar (with dates)
  const highSolarDayR = findSolarExtreme(days, true);
  const lowSolarDayR = findSolarExtreme(days, false);

  // Monthly records — temperature
  const avgMaxes = monthlyInstances.map(m => m.avgMax).filter(v => v != null);
  const avgMins = monthlyInstances.map(m => m.avgMin).filter(v => v != null);
  const highMeanMax = avgMaxes.length ? Math.max(...avgMaxes) : null;
  const lowMeanMax = avgMaxes.length ? Math.min(...avgMaxes) : null;
  const highMeanMin = avgMins.length ? Math.max(...avgMins) : null;
  const lowMeanMin = avgMins.length ? Math.min(...avgMins) : null;

  // Monthly records — rain
  const monthRains = monthlyInstances.map(m => m.totalRain).filter(v => v != null);
  const highMonthRain = monthRains.length ? Math.max(...monthRains) : null;
  const lowMonthRain = monthRains.length ? Math.min(...monthRains) : null;

  // Monthly records — dew point
  const monthDewAvgs = monthlyInstances.map(m => m.avgDew).filter(v => v != null);
  const highMeanDew = monthDewAvgs.length ? Math.max(...monthDewAvgs) : null;
  const lowMeanDew = monthDewAvgs.length ? Math.min(...monthDewAvgs) : null;

  // Monthly records — solar
  const monthSolarAvgs = monthlyInstances.map(m => m.avgSolar).filter(v => v != null);
  const highMeanSolar = monthSolarAvgs.length ? Math.max(...monthSolarAvgs) : null;
  const lowMeanSolar = monthSolarAvgs.length ? Math.min(...monthSolarAvgs) : null;

  return {
    meanMax, meanMin, meanRain, meanRainDays, meanSolar, meanDew,
    // Daily records now store {value, date}
    highMax: highMaxR.value, highMaxDate: highMaxR.date,
    lowMax: lowMaxR.value, lowMaxDate: lowMaxR.date,
    highMin: highMinR.value, highMinDate: highMinR.date,
    lowMin: lowMinR.value, lowMinDate: lowMinR.date,
    highRainDay: highRainDayR.value, highRainDayDate: highRainDayR.date,
    highDew: highDewR.value, highDewDate: highDewR.date,
    lowDew: lowDewR.value, lowDewDate: lowDewR.date,
    highSolarDay: highSolarDayR.value, highSolarDayDate: highSolarDayR.date,
    lowSolarDay: lowSolarDayR.value, lowSolarDayDate: lowSolarDayR.date,
    highMeanMax, lowMeanMax, highMeanMin, lowMeanMin, highMonthRain, lowMonthRain,
    highMeanDew, lowMeanDew, highMeanSolar, lowMeanSolar
  };
}

/** Get current calendar month number (1-12) */
function currentCalMonth() {
  const now = new Date();
  const aest = new Date(now.getTime() + 10 * 3600000);
  return aest.getUTCMonth() + 1;
}

/** Render a climate table header row with month columns */
function tableHeader() {
  const curMonth = currentCalMonth();
  let html = '<tr><th></th>';
  for (let i = 0; i < 12; i++) {
    const cls = (i + 1 === curMonth) ? ' class="climate-current-month"' : '';
    html += `<th${cls}>${MONTH_NAMES[i]}</th>`;
  }
  html += '<th>ANNUAL</th></tr>';
  return html;
}

/** Cell renderers with colour classes */
function tempCell(stats, field, month) {
  if (!stats) return '<td>-</td>';
  const val = stats[field];
  if (val == null) return '<td>-</td>';
  const curMonth = currentCalMonth();
  const cls = [tempBgClass(val)];
  if (month === curMonth) cls.push('climate-current-month');
  return `<td class="${cls.join(' ')}">${val.toFixed(1)}</td>`;
}

function dewCell(stats, field, month) {
  if (!stats) return '<td>-</td>';
  const val = stats[field];
  if (val == null) return '<td>-</td>';
  const curMonth = currentCalMonth();
  const cls = [dewBgClass(val)];
  if (month === curMonth) cls.push('climate-current-month');
  return `<td class="${cls.join(' ')}">${val.toFixed(1)}</td>`;
}

function rainCell(stats, field, month) {
  if (!stats) return '<td>-</td>';
  const val = stats[field];
  if (val == null) return '<td>-</td>';
  const curMonth = currentCalMonth();
  const cls = [rainBgClass(val)];
  if (month === curMonth) cls.push('climate-current-month');
  return `<td class="${cls.join(' ')}">${val.toFixed(1)}</td>`;
}

function plainCell(stats, field, dp, month) {
  if (!stats) return '<td>-</td>';
  const val = stats[field];
  if (val == null) return '<td>-</td>';
  const curMonth = currentCalMonth();
  const cls = (month === curMonth) ? ' class="climate-current-month"' : '';
  return `<td${cls}>${val.toFixed(dp)}</td>`;
}

/** Cell renderers for daily records — include tooltip with date */
function tempRecordCell(stats, field, month) {
  if (!stats) return '<td>-</td>';
  const val = stats[field];
  if (val == null) return '<td>-</td>';
  const curMonth = currentCalMonth();
  const cls = [tempBgClass(val)];
  if (month === curMonth) cls.push('climate-current-month');
  const dateField = field + 'Date';
  const title = stats[dateField] ? ` title="${stats[dateField]}"` : '';
  return `<td class="${cls.join(' ')}"${title}>${val.toFixed(1)}</td>`;
}

function dewRecordCell(stats, field, month) {
  if (!stats) return '<td>-</td>';
  const val = stats[field];
  if (val == null) return '<td>-</td>';
  const curMonth = currentCalMonth();
  const cls = [dewBgClass(val)];
  if (month === curMonth) cls.push('climate-current-month');
  const dateField = field + 'Date';
  const title = stats[dateField] ? ` title="${stats[dateField]}"` : '';
  return `<td class="${cls.join(' ')}"${title}>${val.toFixed(1)}</td>`;
}

function rainRecordCell(stats, field, month) {
  if (!stats) return '<td>-</td>';
  const val = stats[field];
  if (val == null) return '<td>-</td>';
  const curMonth = currentCalMonth();
  const cls = [rainBgClass(val)];
  if (month === curMonth) cls.push('climate-current-month');
  const dateField = field + 'Date';
  const title = stats[dateField] ? ` title="${stats[dateField]}"` : '';
  return `<td class="${cls.join(' ')}"${title}>${val.toFixed(1)}</td>`;
}

/** Build a row across all months + annual */
function buildRow(label, allStats, field, cellFn) {
  let html = `<tr><td class="climate-label">${label}</td>`;
  for (let i = 1; i <= 12; i++) {
    const s = allStats.months[i].stats;
    html += cellFn(s, field, i);
  }
  html += cellFn(allStats.annual, field, 0);
  html += '</tr>';
  return html;
}

function renderAverages(stats) {
  let html = '<table class="obs-table climate-table"><thead>' + tableHeader() + '</thead><tbody>';
  const curMonth = currentCalMonth();

  // Temperature
  html += buildRow('Mean Max (°C)', stats, 'meanMax', tempCell);
  html += buildRow('Mean Min (°C)', stats, 'meanMin', tempCell);

  // Dew point
  html += buildRow('Mean Dewpoint (°C)', stats, 'meanDew', dewCell);

  // Rain
  html += buildRow('Mean Rain (mm)', stats, 'meanRain', rainCell);
  html += '<tr><td class="climate-label">Mean Rain Days</td>';
  for (let i = 1; i <= 12; i++) {
    const s = stats.months[i].stats;
    const cls = (i === curMonth) ? ' class="climate-current-month"' : '';
    html += s && s.meanRainDays != null ? `<td${cls}>${s.meanRainDays.toFixed(1)}</td>` : `<td${cls}>-</td>`;
  }
  html += stats.annual && stats.annual.meanRainDays != null ? `<td>${stats.annual.meanRainDays.toFixed(1)}</td>` : '<td>-</td>';
  html += '</tr>';

  // Solar
  html += '<tr><td class="climate-label">Mean Solar (MJ/m²)</td>';
  for (let i = 1; i <= 12; i++) {
    const s = stats.months[i].stats;
    const cls = (i === curMonth) ? ' class="climate-current-month"' : '';
    html += s && s.meanSolar != null ? `<td${cls}>${s.meanSolar.toFixed(1)}</td>` : `<td${cls}>-</td>`;
  }
  html += stats.annual && stats.annual.meanSolar != null ? `<td>${stats.annual.meanSolar.toFixed(1)}</td>` : '<td>-</td>';
  html += '</tr>';

  html += '</tbody></table>';
  document.getElementById('averagesTable').innerHTML = html;
}

/** Build a solar row for daily records (plain, 1dp, with tooltip date) */
function buildSolarRecordRow(label, allStats, field) {
  let html = `<tr><td class="climate-label">${label}</td>`;
  const curMonth = currentCalMonth();
  const dateField = field + 'Date';
  for (let i = 1; i <= 12; i++) {
    const s = allStats.months[i].stats;
    if (!s || s[field] == null) {
      html += '<td>-</td>';
    } else {
      const cls = (i === curMonth) ? ' class="climate-current-month"' : '';
      const title = s[dateField] ? ` title="${s[dateField]}"` : '';
      html += `<td${cls}${title}>${s[field].toFixed(1)}</td>`;
    }
  }
  const a = allStats.annual;
  const annTitle = a && a[dateField] ? ` title="${a[dateField]}"` : '';
  html += a && a[field] != null ? `<td${annTitle}>${a[field].toFixed(1)}</td>` : '<td>-</td>';
  html += '</tr>';
  return html;
}

/** Build a solar row for averages/monthly records (no tooltip) */
function buildSolarRow(label, allStats, field) {
  let html = `<tr><td class="climate-label">${label}</td>`;
  const curMonth = currentCalMonth();
  for (let i = 1; i <= 12; i++) {
    const s = allStats.months[i].stats;
    if (!s || s[field] == null) {
      html += '<td>-</td>';
    } else {
      const cls = (i === curMonth) ? ' class="climate-current-month"' : '';
      html += `<td${cls}>${s[field].toFixed(1)}</td>`;
    }
  }
  const a = allStats.annual;
  html += a && a[field] != null ? `<td>${a[field].toFixed(1)}</td>` : '<td>-</td>';
  html += '</tr>';
  return html;
}

function renderDailyRecords(stats) {
  let html = '<table class="obs-table climate-table"><thead>' + tableHeader() + '</thead><tbody>';

  // Temperature (with date tooltips)
  html += buildRow('High Max (°C)', stats, 'highMax', tempRecordCell);
  html += buildRow('Low Max (°C)', stats, 'lowMax', tempRecordCell);
  html += buildRow('High Min (°C)', stats, 'highMin', tempRecordCell);
  html += buildRow('Low Min (°C)', stats, 'lowMin', tempRecordCell);

  // Dew point (with date tooltips)
  html += buildRow('High Dewpoint (°C)', stats, 'highDew', dewRecordCell);
  html += buildRow('Low Dewpoint (°C)', stats, 'lowDew', dewRecordCell);

  // Rain (with date tooltips)
  html += buildRow('High Rain (mm)', stats, 'highRainDay', rainRecordCell);

  // Solar (with date tooltips)
  html += buildSolarRecordRow('High Solar (MJ/m²)', stats, 'highSolarDay');
  html += buildSolarRecordRow('Low Solar (MJ/m²)', stats, 'lowSolarDay');

  html += '</tbody></table>';
  document.getElementById('dailyRecordsTable').innerHTML = html;
}

function renderMonthlyRecords(stats) {
  let html = '<table class="obs-table climate-table"><thead>' + tableHeader() + '</thead><tbody>';

  // Temperature
  html += buildRow('High Mean Max (°C)', stats, 'highMeanMax', tempCell);
  html += buildRow('Low Mean Max (°C)', stats, 'lowMeanMax', tempCell);
  html += buildRow('High Mean Min (°C)', stats, 'highMeanMin', tempCell);
  html += buildRow('Low Mean Min (°C)', stats, 'lowMeanMin', tempCell);

  // Dew point
  html += buildRow('High Mean Dewpoint (°C)', stats, 'highMeanDew', dewCell);
  html += buildRow('Low Mean Dewpoint (°C)', stats, 'lowMeanDew', dewCell);

  // Rain
  html += buildRow('High Rain (mm)', stats, 'highMonthRain', rainCell);
  html += buildRow('Low Rain (mm)', stats, 'lowMonthRain', rainCell);

  // Solar
  html += buildSolarRow('High Mean Solar (MJ/m²)', stats, 'highMeanSolar');
  html += buildSolarRow('Low Mean Solar (MJ/m²)', stats, 'lowMeanSolar');

  html += '</tbody></table>';
  document.getElementById('monthlyRecordsTable').innerHTML = html;
}

function toggleNav() {
  document.getElementById('mainNav').classList.toggle('open');
}

init();
