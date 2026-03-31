// Port Douglas Weather — Observations page logic

const STATION_START_DATE = '2025-03-01'; // earliest date with data
let currentDate = todayAEST();
let tempChart = null;
let rainChart = null;
let windChart = null;

// Chart zoom state
let chartRangeHours = parseInt(localStorage.getItem('obsChartRangeHours')) || 24;
let cachedTempData = null;
let cachedWindData = null;
let cachedTempDataHiRes = null;
let cachedWindDataHiRes = null;
let cachedStartTime = null;
let cachedEndTime = null;

// Forecast overlay data (today only)
let forecastData = null;  // { time[], temperature_2m[], dew_point_2m[], precipitation[], wind_speed_10m[], wind_gusts_10m[], wind_direction_10m[], pressure_msl[] }

let gridMonth = null; // YYYY-MM shown in the day dropdown
let gridClickInProgress = false;

function init() {
  // Check for date in URL hash (e.g. graphs.html#2025-03-15)
  const hashDate = window.location.hash.replace('#', '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(hashDate) && hashDate >= STATION_START_DATE && hashDate <= todayAEST()) {
    currentDate = hashDate;
  }

  updateDayDisplay();
  loadObs();

  // Close dropdown when clicking outside
  document.addEventListener('click', (e) => {
    if (gridClickInProgress) { gridClickInProgress = false; return; }
    const nav = document.getElementById('dateNav');
    if (!nav.contains(e.target)) closeDayGrid();
  });

  // Event delegation on the day grid
  document.getElementById('dayGrid').addEventListener('mousedown', (e) => {
    const btn = e.target.closest('button');
    if (!btn || btn.disabled) return;
    gridClickInProgress = true;
    const action = btn.dataset.action;
    if (action === 'prevMonth') gridPrevMonth();
    else if (action === 'nextMonth') gridNextMonth();
    else if (action === 'day') goToDate(btn.dataset.date);
  });
}

function prevDay() {
  const prev = offsetDay(currentDate, -1);
  if (prev >= STATION_START_DATE) {
    currentDate = prev;
    updateDayDisplay();
    loadObs();
  }
}

function nextDay() {
  const next = offsetDay(currentDate, 1);
  if (next <= todayAEST()) {
    currentDate = next;
    updateDayDisplay();
    loadObs();
  }
}

function goToDate(dateStr) {
  currentDate = dateStr;
  closeDayGrid();
  updateDayDisplay();
  loadObs();
}

function goLatest() {
  currentDate = todayAEST();
  closeDayGrid();
  updateDayDisplay();
  loadObs();
}

function updateDayDisplay() {
  // Format as "Saturday 28 Mar 2026"
  const [y, m, d] = currentDate.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const dow = days[new Date(parseInt(y), parseInt(m) - 1, parseInt(d)).getDay()];
  document.getElementById('dayDisplay').textContent = `${dow} ${parseInt(d)} ${months[parseInt(m)-1]} ${y}`;
  const pageTitle = document.getElementById('pageTitle');
  if (pageTitle) pageTitle.textContent = `Graphs \u2014 ${dow} ${parseInt(d)} ${months[parseInt(m)-1]} ${y}`;

  // Disable arrows at boundaries
  document.getElementById('dayPrev').disabled = offsetDay(currentDate, -1) < STATION_START_DATE;
  document.getElementById('dayNext').disabled = currentDate >= todayAEST();
}

function toggleDayGrid() {
  const grid = document.getElementById('dayGrid');
  const btn = document.getElementById('dayDisplay');
  if (grid.classList.contains('open')) {
    closeDayGrid();
  } else {
    gridMonth = currentDate.substring(0, 7); // YYYY-MM
    renderDayGrid();
    grid.classList.add('open');
    btn.classList.add('open');
  }
}

function closeDayGrid() {
  document.getElementById('dayGrid').classList.remove('open');
  document.getElementById('dayDisplay').classList.remove('open');
}

function gridPrevMonth() {
  gridMonth = offsetMonth(gridMonth, -1);
  renderDayGrid();
}

function gridNextMonth() {
  gridMonth = offsetMonth(gridMonth, 1);
  renderDayGrid();
}

function renderDayGrid() {
  const today = todayAEST();
  const startMonth = STATION_START_DATE.substring(0, 7);
  const latestMonth = today.substring(0, 7);
  const [gridY, gridM] = gridMonth.split('-').map(Number);
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

  // First day of month — what weekday? (0=Sun)
  const firstDay = new Date(gridY, gridM - 1, 1).getDay();
  const daysInMonth = new Date(gridY, gridM, 0).getDate();

  let html = `
    <div class="day-grid-header">
      <button data-action="prevMonth" ${gridMonth <= startMonth ? 'disabled' : ''}>&lsaquo;</button>
      <span>${months[gridM - 1]} ${gridY}</span>
      <button data-action="nextMonth" ${gridMonth >= latestMonth ? 'disabled' : ''}>&rsaquo;</button>
    </div>
    <div class="day-grid-weekdays">
      <span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span>
    </div>
    <div class="day-grid-days">
  `;

  // Empty cells before first day
  for (let i = 0; i < firstDay; i++) {
    html += '<span class="day-empty"></span>';
  }

  for (let d = 1; d <= daysInMonth; d++) {
    const dateStr = `${gridMonth}-${String(d).padStart(2, '0')}`;
    const disabled = dateStr < STATION_START_DATE || dateStr > today;
    const isActive = dateStr === currentDate;
    html += `<button data-action="day" data-date="${dateStr}" ${disabled ? 'disabled' : ''} class="${isActive ? 'active' : ''}">${d}</button>`;
  }

  html += '</div>';
  document.getElementById('dayGrid').innerHTML = html;
}

async function loadObs() {
  const { startTime, endTime } = dayToTimestamps(currentDate);

  cachedStartTime = startTime;
  cachedEndTime = endTime;

  document.getElementById('pageTitle').textContent =
    `Graphs — ${formatDate(startTime + 10 * 3600000)}`;

  document.getElementById('obsTableWrapper').innerHTML =
    '<div class="loading"><div class="spinner"></div></div>';

  try {
    const fetches = [
      fetchTimeseries(['temperature', 'dewpoint', 'rain1h', 'irradiance'], startTime, endTime, 5),
      fetchTimeseries(['windspeed', 'windgust', 'winddirection', 'pressure'], startTime, endTime, 5),
      fetchTimeseries(
        ['temperature', 'dewpoint', 'windspeed', 'windgust', 'winddirection', 'rain1h', 'irradiance'],
        startTime, endTime, 5
      )
    ];

    // Fetch 1-min hi-res data if zoomed to 3hr or 6hr
    if (chartRangeHours <= 6) {
      fetches.push(
        fetchTimeseries(['temperature', 'dewpoint', 'rain1h', 'irradiance'], startTime, endTime, 1),
        fetchTimeseries(['windspeed', 'windgust', 'winddirection', 'pressure'], startTime, endTime, 1)
      );
    }

    const results = await Promise.all(fetches);

    cachedTempData = results[0];
    cachedWindData = results[1];
    cachedTempDataHiRes = results.length > 3 ? results[3] : null;
    cachedWindDataHiRes = results.length > 4 ? results[4] : null;

    // Fetch forecast overlay for today
    forecastData = null;
    if (currentDate === todayAEST()) {
      try {
        forecastData = await fetchForecastForGraphs();
      } catch (e) {
        console.warn('Forecast overlay unavailable:', e);
      }
    }

    renderTempChart();
    renderRainChart();
    renderWindChart();
    renderTable(results[2]);
    initRangeButtons();
  } catch (err) {
    document.getElementById('obsTableWrapper').innerHTML =
      '<div class="error-msg">Failed to load observations. Please try again.</div>';
    console.error(err);
  }
}

function initRangeButtons() {
  // Set initial active state from saved preference
  document.querySelectorAll('.chart-range-buttons button').forEach(btn => {
    const hours = parseInt(btn.dataset.hours);
    btn.classList.toggle('active', hours === chartRangeHours);
  });

  // Wire up click handlers
  document.getElementById('tempRangeButtons').addEventListener('click', (e) => {
    if (e.target.tagName !== 'BUTTON') return;
    setChartRange(parseInt(e.target.dataset.hours));
  });
  document.getElementById('rainRangeButtons').addEventListener('click', (e) => {
    if (e.target.tagName !== 'BUTTON') return;
    setChartRange(parseInt(e.target.dataset.hours));
  });
  document.getElementById('windRangeButtons').addEventListener('click', (e) => {
    if (e.target.tagName !== 'BUTTON') return;
    setChartRange(parseInt(e.target.dataset.hours));
  });
}

async function setChartRange(hours) {
  chartRangeHours = hours;
  localStorage.setItem('obsChartRangeHours', hours);

  // Update all button states
  document.querySelectorAll('.chart-range-buttons button').forEach(btn => {
    btn.classList.toggle('active', parseInt(btn.dataset.hours) === hours);
  });

  // Fetch 1-min hi-res data on demand if needed
  if (hours <= 6 && !cachedTempDataHiRes && cachedStartTime) {
    const [hiTemp, hiWind] = await Promise.all([
      fetchTimeseries(['temperature', 'dewpoint', 'rain1h', 'irradiance'], cachedStartTime, cachedEndTime, 1),
      fetchTimeseries(['windspeed', 'windgust', 'winddirection', 'pressure'], cachedStartTime, cachedEndTime, 1)
    ]);
    cachedTempDataHiRes = hiTemp;
    cachedWindDataHiRes = hiWind;
  }

  if (cachedTempData) renderTempChart();
  if (cachedTempData) renderRainChart();
  if (cachedWindData) renderWindChart();
}

/** Calculate x-axis min based on zoom — pegged to RHS of data, not full day */
function getXMin() {
  if (chartRangeHours >= 24) return cachedStartTime;

  // Find the latest data point timestamp
  let latestTime = cachedEndTime;
  if (cachedTempData) {
    const parsed = parseTimeseries(cachedTempData);
    const tempPts = parsed.temperature || [];
    if (tempPts.length > 0) {
      latestTime = tempPts[tempPts.length - 1].time;
    }
  }
  return latestTime - chartRangeHours * 3600000;
}

/** Get x-axis max — use latest data point when zoomed, full day otherwise */
function getXMax() {
  // If forecast data is available, extend to end of day
  const fcMax = getForecastXMax();
  if (fcMax && chartRangeHours >= 24) return fcMax;
  if (chartRangeHours >= 24) return cachedEndTime;

  let latestTime = cachedEndTime;
  if (cachedTempData) {
    const parsed = parseTimeseries(cachedTempData);
    const tempPts = parsed.temperature || [];
    if (tempPts.length > 0) {
      latestTime = tempPts[tempPts.length - 1].time;
    }
  }
  // If zoomed in but forecast exists, still extend if needed
  if (fcMax && fcMax > latestTime) return fcMax;
  return latestTime;
}

// AEST tick callback — shared across all charts
function aestTickCallback(val) {
  const d = toAEST(val);
  let h = d.getUTCHours();
  const ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}${ampm}`;
}

// Axis label block plugin — YBCS style: coloured bars with white text
// Config: chart.options.plugins.axisLabelBadges = [{ scaleId, text, color, showTicks? }]
// First badge on each side is innermost (closest to chart) and gets tick numbers.
// Subsequent badges on the same side are label-only identification blocks.
const axisLabelBadgePlugin = {
  id: 'axisLabelBadges',
  beforeDraw(chart) {
    const badges = chart.options.plugins.axisLabelBadges;
    if (!badges || !badges.length) return;
    for (const badge of badges) {
      const scale = chart.scales[badge.scaleId];
      if (scale) scale.options.ticks.color = 'transparent';
    }
  },
  afterDraw(chart) {
    const badges = chart.options.plugins.axisLabelBadges;
    if (!badges || !badges.length) return;

    const ctx = chart.ctx;
    ctx.save();

    const labelColWidth = 20;  // width of the label text column
    const tickColWidth = 28;   // width of the tick numbers column (default)
    const tickColWidthWide = 40; // wider tick column for pressure (4-digit numbers)
    const labelOnlyWidth = 22; // outer blocks with label only
    const overflowY = 10;      // extend blocks above/below chart area
    const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';

    // Track positions per side; first badge on each side gets ticks
    const drawn = { left: 0, right: 0 };

    for (let i = 0; i < badges.length; i++) {
      const badge = badges[i];
      const scale = chart.scales[badge.scaleId];
      if (!scale) continue;

      const top = chart.chartArea.top - overflowY;
      const bottom = chart.chartArea.bottom + overflowY;
      const height = bottom - top;
      const isLeft = scale.position === 'left';
      const side = isLeft ? 'left' : 'right';
      const isFirst = drawn[side] === 0; // innermost = shows ticks
      const isWide = badge.wide === true;
      const thisTickW = isWide ? tickColWidthWide : tickColWidth;
      const totalW = isFirst ? (labelColWidth + thisTickW) : labelOnlyWidth;

      let x;
      if (isLeft) {
        x = chart.chartArea.left - drawn[side] - totalW;
      } else {
        x = chart.chartArea.right + drawn[side];
      }
      drawn[side] += totalW;

      if (isFirst) {
        // Inner block: two columns — label on outer side, ticks on chart side
        const labelX = isLeft ? x : x + thisTickW;
        const tickX = isLeft ? x + labelColWidth : x;

        // Label column background
        ctx.fillStyle = badge.color;
        ctx.fillRect(labelX, top, labelColWidth, height);

        // Tick column background (same colour)
        ctx.fillStyle = badge.color;
        ctx.fillRect(tickX, top, thisTickW, height);

        // Rotated label text in label column
        ctx.save();
        ctx.translate(labelX + labelColWidth / 2, top + height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.font = `bold 11px ${font}`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge.text, 0, 0);
        ctx.restore();

        // Tick values in tick column
        ctx.font = `bold 13px ${font}`;
        ctx.fillStyle = '#ffffff';
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'center';

        for (const tick of scale.ticks) {
          const yPos = scale.getPixelForValue(tick.value);
          if (yPos >= chart.chartArea.top - 2 && yPos <= chart.chartArea.bottom + 2) {
            // Format: drop decimals if badge requests it
            const label = badge.integerTicks ? Math.round(tick.value).toString() : tick.label;
            ctx.fillText(label, tickX + thisTickW / 2, yPos);
          }
        }
      } else {
        // Outer block: label only
        ctx.fillStyle = badge.color;
        ctx.fillRect(x, top, totalW, height);

        ctx.save();
        ctx.translate(x + totalW / 2, top + height / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.font = `bold 12px ${font}`;
        ctx.fillStyle = '#ffffff';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badge.text, 0, 0);
        ctx.restore();
      }
    }

    ctx.restore();
  }
};

// Midnight line plugin — draws a bold black vertical line at midnight
const midnightLinePlugin = {
  id: 'midnightLine',
  afterDraw(chart) {
    const xScale = chart.scales.x;
    if (!xScale) return;

    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

    const x = xScale.getPixelForValue(midnight);
    if (x < xScale.left || x > xScale.right) return;

    const ctx = chart.ctx;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x, chart.chartArea.top);
    ctx.lineTo(x, chart.chartArea.bottom);
    ctx.lineWidth = 2;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.stroke();
    ctx.restore();
  }
};

// Wind direction arrow plugin — draws arrows in a strip ABOVE the chart area
const windArrowPlugin = {
  id: 'windArrows',
  afterDraw(chart) {
    const arrows = chart.options.plugins.windArrows;
    if (!arrows || !arrows.data || arrows.data.length === 0) return;

    const ctx = chart.ctx;
    const xScale = chart.scales.x;
    if (!xScale) return;

    const arrowY = chart.chartArea.top - 14; // centre of arrow strip
    const arrowSize = 11;

    ctx.save();
    for (const point of arrows.data) {
      const x = xScale.getPixelForValue(point.time);
      if (x < xScale.left || x > xScale.right) continue;

      const wc = windColor(point.speed);
      // Arrow points in the direction wind is blowing TO (from + 180)
      const angle = ((point.direction + 180) % 360) * Math.PI / 180;

      ctx.save();
      ctx.translate(x, arrowY);
      ctx.rotate(angle);
      ctx.beginPath();
      ctx.moveTo(0, -arrowSize);
      ctx.lineTo(-arrowSize * 0.5, arrowSize * 0.4);
      ctx.lineTo(0, arrowSize * 0.1);
      ctx.lineTo(arrowSize * 0.5, arrowSize * 0.4);
      ctx.closePath();
      ctx.fillStyle = wc.fill;
      ctx.fill();
      ctx.strokeStyle = wc.stroke;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }
};

function cumulativeRain(points) {
  let total = 0;
  let currentDay = -1;
  let prev = null;
  return points.map((p) => {
    const d = new Date(p.time);
    const day = d.getDate();
    if (day !== currentDay) {
      total = 0;
      prev = null;
      currentDay = day;
    }
    if (prev != null) {
      const delta = p.value - prev;
      if (delta > 0) total += delta;
    }
    prev = p.value;
    return { x: p.time, y: Math.round(total * 10) / 10 };
  });
}

/* ── Custom interaction mode for mixed-resolution datasets ── */
// 'xNearest' finds the nearest data point per dataset by actual x-value (timestamp),
// not by array index. This prevents ghost tooltips when obs and forecast datasets
// have different x-positions at the same array index.
Chart.Interaction.modes.xNearest = function(chart, e, options, useFinalPosition) {
  const xPos = e.x;
  if (xPos == null) return [];
  const xScale = chart.scales.x;
  if (!xScale) return [];
  const hoverValue = xScale.getValueForPixel(xPos);
  const maxDist = options.maxDistance || 1800000; // 30 min default

  const items = [];
  chart.data.datasets.forEach((dataset, datasetIndex) => {
    const meta = chart.getDatasetMeta(datasetIndex);
    if (!meta.visible) return;

    let bestIdx = -1;
    let bestDist = Infinity;
    meta.data.forEach((element, index) => {
      const xVal = dataset.data[index]?.x;
      if (xVal == null) return;
      const dist = Math.abs(xVal - hoverValue);
      if (dist < bestDist && dist < maxDist) {
        bestDist = dist;
        bestIdx = index;
      }
    });

    if (bestIdx >= 0) {
      items.push({ element: meta.data[bestIdx], datasetIndex, index: bestIdx });
    }
  });
  return items;
};

/* ── Forecast overlay ─────────────────────────────────────── */

async function fetchForecastForGraphs() {
  const params = [
    'temperature_2m', 'dew_point_2m', 'precipitation',
    'wind_speed_10m', 'wind_direction_10m'
  ].join(',');
  const url = `https://api.open-meteo.com/v1/forecast?latitude=-16.52&longitude=145.47&hourly=${params}&timezone=Australia/Brisbane&forecast_days=1`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo: ${res.status}`);
  const data = await res.json();
  return data.hourly;
}

/**
 * Convert Open-Meteo hourly forecast to chart data points.
 * Starts from the NEXT full hour (no overlap with obs data).
 * Timestamps are converted to UTC ms to match the station data.
 */
function forecastToPoints(field) {
  if (!forecastData || !forecastData[field]) return [];
  // Next full hour in UTC ms
  const now = Date.now();
  const nextHour = Math.ceil(now / 3600000) * 3600000;
  const points = [];
  for (let i = 0; i < forecastData.time.length; i++) {
    const aestStr = forecastData.time[i]; // e.g. "2026-03-28T14:00"
    const utcMs = new Date(aestStr + '+10:00').getTime();
    if (utcMs < nextHour) continue;
    if (forecastData[field][i] == null) continue;
    points.push({ x: utcMs, y: forecastData[field][i] });
  }
  return points;
}

/** Get the end-of-day timestamp for extending the x-axis when forecast is shown */
function getForecastXMax() {
  if (!forecastData || !forecastData.time.length) return null;
  const lastTime = forecastData.time[forecastData.time.length - 1];
  return new Date(lastTime + '+10:00').getTime();
}

function renderTempChart() {
  const useHiRes = chartRangeHours <= 6 && cachedTempDataHiRes;
  const parsed = parseTimeseries(useHiRes ? cachedTempDataHiRes : cachedTempData);
  const ctx = document.getElementById('tempChart').getContext('2d');
  const xMin = getXMin();
  const xMax = getXMax();

  if (tempChart) tempChart.destroy();

  const datasets = [
    {
      label: 'Temperature (°C)',
      data: (parsed.temperature || []).map(p => ({ x: p.time, y: p.value })),
      borderColor: '#d32f2f',
      backgroundColor: 'rgba(211, 47, 47, 0.05)',
      borderWidth: 2.5,
      pointRadius: 0,
      tension: 0.3,
      yAxisID: 'yTemp'
    },
    {
      label: 'Dew Point (°C)',
      data: (parsed.dewpoint || []).map(p => ({ x: p.time, y: p.value })),
      borderColor: '#1565c0',
      backgroundColor: 'rgba(21, 101, 192, 0.05)',
      borderWidth: 2.5,
      pointRadius: 0,
      tension: 0.3,
      yAxisID: 'yTemp'
    },
    {
      label: 'Solar (W/m²)',
      data: (parsed.irradiance || []).map(p => ({ x: p.time, y: p.value })),
      borderColor: '#f9a825',
      backgroundColor: 'rgba(249, 168, 37, 0.12)',
      borderWidth: 1.5,
      pointRadius: 0,
      tension: 0.3,
      fill: true,
      yAxisID: 'ySolar'
    }
  ];

  // Forecast overlay — dashed lines from now to end of day
  if (forecastData) {
    const fcTemp = forecastToPoints('temperature_2m');
    const fcDew = forecastToPoints('dew_point_2m');
    if (fcTemp.length) {
      datasets.push({
        label: 'Temp Forecast (°C)',
        data: fcTemp,
        borderColor: '#d32f2f',
        borderWidth: 2,
        borderDash: [6, 4],
        pointRadius: 0,
        tension: 0.3,
        yAxisID: 'yTemp'
      });
    }
    if (fcDew.length) {
      datasets.push({
        label: 'Dew Pt Forecast (°C)',
        data: fcDew,
        borderColor: '#1565c0',
        borderWidth: 1.5,
        borderDash: [6, 4],
        pointRadius: 0,
        tension: 0.3,
        yAxisID: 'yTemp'
      });
    }
  }

  // Find min/max temperature and their times from obs data only (not forecast)
  const tempPts = (parsed.temperature || []).map(p => ({ x: p.time, y: p.value }));
  let tempMin = null, tempMax = null;
  for (const pt of tempPts) {
    if (pt.y == null) continue;
    if (!tempMin || pt.y < tempMin.y) tempMin = { ...pt };
    if (!tempMax || pt.y > tempMax.y) tempMax = { ...pt };
  }

  const tempSummaryPlugin = {
    id: 'tempSummary',
    afterDraw(chart) {
      if (!tempMin || !tempMax) return;
      const ctx = chart.ctx;
      const area = chart.chartArea;
      const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const y = area.top - 8;

      ctx.save();
      ctx.textBaseline = 'bottom';
      ctx.font = `13px ${font}`;

      // Measure both blocks to centre them with a gap
      const minTime = formatTime(tempMin.x);
      const minLabel = `Min: ${tempMin.y.toFixed(1)}°C`;
      const minAt = `  at ${minTime}`;
      const maxTime = formatTime(tempMax.x);
      const maxLabel = `Max: ${tempMax.y.toFixed(1)}°C`;
      const maxAt = `  at ${maxTime}`;

      ctx.font = `bold 13px ${font}`;
      const minLabelW = ctx.measureText(minLabel).width;
      const maxLabelW = ctx.measureText(maxLabel).width;
      ctx.font = `13px ${font}`;
      const minAtW = ctx.measureText(minAt).width;
      const maxAtW = ctx.measureText(maxAt).width;

      const minTotalW = minLabelW + minAtW;
      const maxTotalW = maxLabelW + maxAtW;
      const gap = 40;
      const totalW = minTotalW + gap + maxTotalW;
      const startX = area.left + (area.right - area.left - totalW) / 2;

      // Min block
      ctx.font = `bold 13px ${font}`;
      ctx.fillStyle = '#1565c0';
      ctx.textAlign = 'left';
      ctx.fillText(minLabel, startX, y);
      ctx.font = `13px ${font}`;
      ctx.fillStyle = '#666';
      ctx.fillText(minAt, startX + minLabelW, y);

      // Max block
      const maxX = startX + minTotalW + gap;
      ctx.font = `bold 13px ${font}`;
      ctx.fillStyle = '#d32f2f';
      ctx.fillText(maxLabel, maxX, y);
      ctx.font = `13px ${font}`;
      ctx.fillStyle = '#666';
      ctx.fillText(maxAt, maxX + maxLabelW, y);

      ctx.restore();
    }
  };

  tempChart = new Chart(ctx, {
    type: 'line',
    plugins: [axisLabelBadgePlugin, tempSummaryPlugin, midnightLinePlugin],
    data: {
      datasets: datasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { left: 72, right: 62, top: 24 } },
      interaction: { mode: 'xNearest', intersect: false, maxDistance: 1800000 },
      plugins: {
        legend: { display: false },
        tooltip: {
          filter: (item) => item.parsed.y != null,
          callbacks: {
            title: (items) => items.length ? formatDayTime(items[0].parsed.x) : '',
            label: (ctx) => {
              const label = ctx.dataset.label || '';
              const v = ctx.parsed.y;
              if (label.includes('Solar')) return `${label}: ${Math.round(v)} W/m²`;
              return `${label}: ${v.toFixed(1)}°C`;
            }
          }
        },
        axisLabelBadges: [
          { scaleId: 'yTemp', text: 'Temperature (°C)', color: '#d32f2f' },
          { scaleId: 'yTemp', text: 'Dew Point (°C)', color: '#1565c0' },
          { scaleId: 'ySolar', text: 'Solar (W/m²)', color: '#f9a825' }
        ]
      },
      scales: {
        x: {
          type: 'time',
          min: xMin,
          max: xMax,
          time: { unit: 'hour' },
          grid: { color: 'rgba(0,0,0,0.05)' },
          ticks: { maxTicksLimit: 12, callback: aestTickCallback }
        },
        yTemp: {
          position: 'left',
          title: { display: false },
          ticks: { color: '#555' },
          grid: { color: 'rgba(0,0,0,0.05)' }
        },
        ySolar: {
          position: 'right',
          title: { display: false },
          ticks: { color: '#b08800' },
          grid: { display: false },
          min: 0
        }
      }
    }
  });
}

function renderRainChart() {
  const useHiRes = chartRangeHours <= 6 && cachedTempDataHiRes;
  const parsed = parseTimeseries(useHiRes ? cachedTempDataHiRes : cachedTempData);
  const ctx = document.getElementById('rainChart').getContext('2d');
  const xMin = getXMin();
  const xMax = getXMax();

  if (rainChart) rainChart.destroy();

  const rainDatasets = [
    {
      label: 'Rain cumulative (mm)',
      data: cumulativeRain(parsed.rain1h || []),
      borderColor: '#64b5f6',
      backgroundColor: 'rgba(100, 181, 246, 0.1)',
      borderWidth: 2,
      pointRadius: 0,
      fill: true,
      stepped: true,
      yAxisID: 'yRain'
    },
    {
      label: 'Rain 1h (mm)',
      data: (parsed.rain1h || []).map(p => ({ x: p.time, y: p.value })),
      borderColor: '#1565c0',
      backgroundColor: 'rgba(21, 101, 192, 0.2)',
      borderWidth: 1.5,
      pointRadius: 0,
      fill: true,
      stepped: true,
      yAxisID: 'yRain'
    }
  ];

  // Forecast rain overlay
  if (forecastData) {
    const fcRain = forecastToPoints('precipitation');
    if (fcRain.length) {
      rainDatasets.push({
        label: 'Rain Forecast (mm)',
        data: fcRain,
        borderColor: '#1565c0',
        backgroundColor: 'rgba(21, 101, 192, 0.08)',
        borderWidth: 2,
        borderDash: [6, 4],
        pointRadius: 0,
        fill: true,
        yAxisID: 'yRain'
      });
    }
  }

  rainChart = new Chart(ctx, {
    type: 'line',
    plugins: [axisLabelBadgePlugin, midnightLinePlugin],
    data: {
      datasets: rainDatasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { left: 50, right: 2 } },
      interaction: { mode: 'xNearest', intersect: false, maxDistance: 1800000 },
      plugins: {
        legend: {
          position: 'top',
          labels: { usePointStyle: true, padding: 16, font: { size: 13 } }
        },
        tooltip: {
          filter: (item) => item.parsed.y != null,
          callbacks: {
            title: (items) => items.length ? formatDayTime(items[0].parsed.x) : '',
            label: (ctx) => {
              const label = ctx.dataset.label || '';
              const v = ctx.parsed.y;
              return `${label}: ${v} mm`;
            }
          }
        },
        axisLabelBadges: [
          { scaleId: 'yRain', text: 'Rainfall (mm)', color: '#1565c0' }
        ]
      },
      scales: {
        x: {
          type: 'time',
          min: xMin,
          max: xMax,
          time: { unit: 'hour' },
          grid: { color: 'rgba(0,0,0,0.05)' },
          ticks: { maxTicksLimit: 12, callback: aestTickCallback }
        },
        yRain: {
          position: 'left',
          title: { display: false },
          ticks: { color: '#1565c0' },
          grid: { color: 'rgba(0,0,0,0.05)' },
          min: 0
        }
      }
    }
  });
}

function renderWindChart() {
  const useHiRes = chartRangeHours <= 6 && cachedWindDataHiRes;
  const parsed = parseTimeseries(useHiRes ? cachedWindDataHiRes : cachedWindData);
  const ctx = document.getElementById('windChart').getContext('2d');
  const xMin = getXMin();
  const xMax = getXMax();

  if (windChart) windChart.destroy();

  // Build wind direction arrow data
  const windSpeedPts = (parsed.windspeed || []).map(p => ({ time: p.time, speed: msToKnots(p.value) }));
  const windDirPts = parsed.winddirection || [];
  const arrowData = [];
  const step = Math.max(1, Math.floor(windDirPts.length / 24));

  for (let i = 0; i < windDirPts.length; i += step) {
    const dirPt = windDirPts[i];
    const speedPt = windSpeedPts.reduce((closest, p) =>
      Math.abs(p.time - dirPt.time) < Math.abs(closest.time - dirPt.time) ? p : closest
    , windSpeedPts[0]);

    if (speedPt) {
      arrowData.push({
        time: dirPt.time,
        direction: dirPt.value,
        speed: speedPt.speed
      });
    }
  }

  const windDatasets = [
    {
      label: 'Wind Gust (kt)',
      data: (parsed.windgust || []).map(p => ({ x: p.time, y: msToKnots(p.value) })),
      borderColor: 'rgba(180, 180, 180, 0.6)',
      backgroundColor: 'rgba(200, 200, 200, 0.25)',
      borderWidth: 1,
      pointRadius: 0,
      tension: 0.3,
      fill: true,
      yAxisID: 'yWind',
      order: 2
    },
    {
      label: 'Wind Speed (kt)',
      data: (parsed.windspeed || []).map(p => ({ x: p.time, y: msToKnots(p.value) })),
      borderColor: '#2e7d32',
      backgroundColor: 'rgba(46, 125, 50, 0.25)',
      borderWidth: 2.5,
      pointRadius: 0,
      tension: 0.3,
      fill: true,
      yAxisID: 'yWind',
      order: 1
    },
    {
      label: 'Pressure (hPa)',
      data: (parsed.pressure || []).map(p => ({ x: p.time, y: p.value })),
      borderColor: '#e91e63',
      borderWidth: 1.5,
      pointRadius: 0,
      tension: 0.3,
      yAxisID: 'yPressure'
    }
  ];

  // Forecast wind overlay — Open-Meteo gives km/h, convert to knots
  if (forecastData) {
    const fcWind = forecastToPoints('wind_speed_10m');
    if (fcWind.length) {
      windDatasets.push({
        label: 'Wind Forecast (kt)',
        data: fcWind.map(p => ({ x: p.x, y: p.y * 0.539957 })),
        borderColor: '#2e7d32',
        borderWidth: 2,
        borderDash: [6, 4],
        pointRadius: 0,
        tension: 0.3,
        yAxisID: 'yWind',
        order: 1
      });
    }
  }

  // Find max wind speed and max gust with times
  const windSpeedPtsAll = (parsed.windspeed || []).map(p => ({ x: p.time, y: msToKnots(p.value) }));
  const windGustPtsAll = (parsed.windgust || []).map(p => ({ x: p.time, y: msToKnots(p.value) }));
  let maxWind = null, maxGust = null;
  for (const pt of windSpeedPtsAll) {
    if (pt.y == null) continue;
    if (!maxWind || pt.y > maxWind.y) maxWind = { ...pt };
  }
  for (const pt of windGustPtsAll) {
    if (pt.y == null) continue;
    if (!maxGust || pt.y > maxGust.y) maxGust = { ...pt };
  }

  const windSummaryPlugin = {
    id: 'windSummary',
    afterDraw(chart) {
      if (!maxWind && !maxGust) return;
      const ctx = chart.ctx;
      const area = chart.chartArea;
      const font = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      const y = area.top - 30;

      ctx.save();
      ctx.textBaseline = 'bottom';

      if (maxWind && maxGust) {
        const windLabel = `Max avg: ${Math.round(maxWind.y)} kt`;
        const windAt = `  at ${formatTime(maxWind.x)}`;
        const gustLabel = `Max gust: ${Math.round(maxGust.y)} kt`;
        const gustAt = `  at ${formatTime(maxGust.x)}`;

        ctx.font = `bold 13px ${font}`;
        const windLabelW = ctx.measureText(windLabel).width;
        const gustLabelW = ctx.measureText(gustLabel).width;
        ctx.font = `13px ${font}`;
        const windAtW = ctx.measureText(windAt).width;
        const gustAtW = ctx.measureText(gustAt).width;

        const windTotalW = windLabelW + windAtW;
        const gustTotalW = gustLabelW + gustAtW;
        const gap = 40;
        const totalW = windTotalW + gap + gustTotalW;
        const startX = area.left + (area.right - area.left - totalW) / 2;

        // Max avg wind
        ctx.font = `bold 13px ${font}`;
        ctx.fillStyle = '#2e7d32';
        ctx.textAlign = 'left';
        ctx.fillText(windLabel, startX, y);
        ctx.font = `13px ${font}`;
        ctx.fillStyle = '#666';
        ctx.fillText(windAt, startX + windLabelW, y);

        // Max gust
        const gustX = startX + windTotalW + gap;
        ctx.font = `bold 13px ${font}`;
        ctx.fillStyle = '#777';
        ctx.fillText(gustLabel, gustX, y);
        ctx.font = `13px ${font}`;
        ctx.fillStyle = '#666';
        ctx.fillText(gustAt, gustX + gustLabelW, y);
      }

      ctx.restore();
    }
  };

  windChart = new Chart(ctx, {
    type: 'line',
    plugins: [axisLabelBadgePlugin, windSummaryPlugin, windArrowPlugin, midnightLinePlugin],
    data: {
      datasets: windDatasets
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      layout: { padding: { left: 72, right: 62, top: 50 } },
      interaction: { mode: 'xNearest', intersect: false, maxDistance: 1800000 },
      plugins: {
        legend: { display: false },
        tooltip: {
          filter: (item) => item.parsed.y != null,
          callbacks: {
            title: (items) => items.length ? formatDayTime(items[0].parsed.x) : '',
            label: (ctx) => {
              const label = ctx.dataset.label || '';
              const v = ctx.parsed.y;
              if (label.includes('Pressure')) return `${label}: ${v.toFixed(1)}`;
              return `${label}: ${Math.round(v)}`;
            }
          }
        },
        windArrows: {
          data: arrowData
        },
        axisLabelBadges: [
          { scaleId: 'yWind', text: 'Wind Speed (kt)', color: '#2e7d32' },
          { scaleId: 'yWind', text: 'Wind Gusts (kt)', color: '#9e9e9e' },
          { scaleId: 'yPressure', text: 'Pressure (hPa)', color: '#e91e63', wide: true, integerTicks: true }
        ]
      },
      scales: {
        x: {
          type: 'time',
          min: xMin,
          max: xMax,
          time: { unit: 'hour' },
          grid: { color: 'rgba(0,0,0,0.05)' },
          ticks: { maxTicksLimit: 12, callback: aestTickCallback }
        },
        yWind: {
          position: 'left',
          title: { display: false },
          ticks: { color: '#2e7d32' },
          grid: { color: 'rgba(0,0,0,0.05)' },
          min: 0
        },
        yPressure: {
          position: 'right',
          title: { display: false },
          ticks: {
            color: '#c2185b',
            stepSize: 1,
            callback: (val) => Number.isInteger(val) && val % 2 === 0 ? val : ''
          },
          grid: { display: false }
        }
      }
    }
  });
}

function renderTable(data) {
  const parsed = parseTimeseries(data);
  const rows = mergeTimeseries(parsed);

  // Calculate rain since midnight for each row
  const rainByDate = {};
  const sortedAsc = [...rows].reverse();
  for (const row of sortedAsc) {
    const aest = toAEST(row.time);
    const dateKey = `${aest.getUTCFullYear()}-${String(aest.getUTCMonth()+1).padStart(2,'0')}-${String(aest.getUTCDate()).padStart(2,'0')}`;
    if (!rainByDate[dateKey]) rainByDate[dateKey] = { prev: null, total: 0 };
    const rd = rainByDate[dateKey];
    if (row.rain1h != null) {
      if (rd.prev != null) {
        const delta = row.rain1h - rd.prev;
        if (delta > 0) rd.total += delta;
      }
      rd.prev = row.rain1h;
    }
    row._rainSinceMidnight = rd.total;
  }

  let html = `
    <table class="obs-table">
      <thead>
        <tr>
          <th>Date & Time</th>
          <th>Temp °C</th>
          <th>Dew Pt °C</th>
          <th>Wind dir</th>
          <th>Wind kt</th>
          <th>Gust kt</th>
          <th>Rain mm</th>
          <th>Solar W/m²</th>
        </tr>
      </thead>
      <tbody>
  `;

  for (const row of rows) {
    const temp = row.temperature != null ? row.temperature.toFixed(1) : '-';
    const dew = row.dewpoint != null ? row.dewpoint.toFixed(1) : '-';
    const wsKts = row.windspeed != null ? msToKnots(row.windspeed) : null;
    const wgKts = row.windgust != null ? msToKnots(row.windgust) : null;
    const ws = wsKts != null ? wsKts.toFixed(0) : '-';
    const wg = wgKts != null ? wgKts.toFixed(0) : '-';
    const wd = row.winddirection != null ? windDirection(row.winddirection) : '-';
    const rain = row._rainSinceMidnight != null ? row._rainSinceMidnight.toFixed(1) : '-';
    const solar = row.irradiance != null ? Math.max(0, Math.round(row.irradiance)) : '-';

    html += `
      <tr>
        <td>${formatDayTime(row.time)} AEST</td>
        <td class="${tempBgClass(row.temperature)}">${temp}</td>
        <td class="${dewBgClass(row.dewpoint)}">${dew}</td>
        <td>${wd}</td>
        <td class="${windBgClass(wsKts)}">${ws}</td>
        <td class="${windBgClass(wgKts)}">${wg}</td>
        <td class="${rainBgClass(row._rainSinceMidnight)}">${rain}</td>
        <td class="${solarBgClass(row.irradiance)}">${solar}</td>
      </tr>
    `;
  }

  html += '</tbody></table>';
  document.getElementById('obsTableWrapper').innerHTML = html;
}

// CSV download helpers
function csvDateStr() {
  return currentDate.replace(/-/g, '');
}

function downloadCSV(filename, header, rows) {
  const csv = [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

function formatCSVTime(ts) {
  const d = toAEST(ts);
  const yyyy = d.getUTCFullYear();
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(d.getUTCDate()).padStart(2, '0');
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

function downloadTempCSV() {
  if (!cachedTempData) return;
  const parsed = parseTimeseries(cachedTempData);
  const tempPts = parsed.temperature || [];
  const dewPts = parsed.dewpoint || [];
  const solarPts = parsed.irradiance || [];

  const timeMap = {};
  tempPts.forEach(p => { timeMap[p.time] = { ...timeMap[p.time], temp: p.value }; });
  dewPts.forEach(p => { timeMap[p.time] = { ...timeMap[p.time], dew: p.value }; });
  solarPts.forEach(p => { timeMap[p.time] = { ...timeMap[p.time], solar: p.value }; });

  const times = Object.keys(timeMap).map(Number).sort((a, b) => a - b);
  const rows = times.map(t => {
    const r = timeMap[t];
    return `${formatCSVTime(t)},${r.temp != null ? r.temp.toFixed(1) : ''},${r.dew != null ? r.dew.toFixed(1) : ''},${r.solar != null ? r.solar.toFixed(0) : ''}`;
  });
  downloadCSV(`temperature_${csvDateStr()}.csv`, 'DateTime AEST,Temperature (C),Dew Point (C),Solar (W/m2)', rows);
}

function downloadRainCSV() {
  if (!cachedTempData) return;
  const parsed = parseTimeseries(cachedTempData);
  const rainPts = parsed.rain1h || [];
  const cumRain = cumulativeRain(rainPts);

  const rows = rainPts.map((p, i) => {
    return `${formatCSVTime(p.time)},${p.value.toFixed(1)},${cumRain[i].y.toFixed(1)}`;
  });
  downloadCSV(`rainfall_${csvDateStr()}.csv`, 'DateTime AEST,Rain 1h (mm),Rain Cumulative (mm)', rows);
}

function downloadWindCSV() {
  if (!cachedWindData) return;
  const parsed = parseTimeseries(cachedWindData);
  const speedPts = parsed.windspeed || [];
  const gustPts = parsed.windgust || [];
  const dirPts = parsed.winddirection || [];
  const presPts = parsed.pressure || [];

  const timeMap = {};
  speedPts.forEach(p => { timeMap[p.time] = { ...timeMap[p.time], speed: msToKnots(p.value) }; });
  gustPts.forEach(p => { timeMap[p.time] = { ...timeMap[p.time], gust: msToKnots(p.value) }; });
  dirPts.forEach(p => { timeMap[p.time] = { ...timeMap[p.time], dir: p.value, dirText: windDirection(p.value) }; });
  presPts.forEach(p => { timeMap[p.time] = { ...timeMap[p.time], pressure: p.value }; });

  const times = Object.keys(timeMap).map(Number).sort((a, b) => a - b);
  const rows = times.map(t => {
    const r = timeMap[t];
    return `${formatCSVTime(t)},${r.dirText || ''},${r.dir != null ? r.dir.toFixed(0) : ''},${r.speed != null ? r.speed.toFixed(0) : ''},${r.gust != null ? r.gust.toFixed(0) : ''},${r.pressure != null ? r.pressure.toFixed(1) : ''}`;
  });
  downloadCSV(`wind_${csvDateStr()}.csv`, 'DateTime AEST,Wind Dir,Wind Dir (deg),Wind Speed (kt),Wind Gust (kt),Pressure (hPa)', rows);
}

function toggleNav() {
  document.getElementById('mainNav').classList.toggle('open');
}

init();
