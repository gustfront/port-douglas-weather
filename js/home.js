// Port Douglas Weather — Home page (dashboard) logic

let latestObsTime = null; // timestamp of most recent observation (from Now panel)
let prevNowValues = {}; // previous Now panel values for pulse animation
let homeForecastLoaded = false; // only load forecast once (not on 60s refresh)

async function loadHome() {
  // Load Now panel, rain since midnight, and current data together
  let rainLastHour = null;
  let rainSinceMidnight = null;
  try {
    const now = Date.now();
    const recent = now - 15 * 60000; // last 15 minutes

    // Calculate midnight AEST in UTC
    const aestNow = new Date(now + 10 * 3600000);
    const midnightAEST = new Date(Date.UTC(aestNow.getUTCFullYear(), aestNow.getUTCMonth(), aestNow.getUTCDate()));
    const midnightUTC = midnightAEST.getTime() - 10 * 3600000;

    const [nowData, currentData, rainData] = await Promise.all([
      fetchTimeseries(
        ['temperature', 'dewpoint', 'humidity', 'windspeed', 'windgust', 'winddirection', 'pressure', 'irradiance'],
        recent, now, 1
      ),
      fetchCurrent().catch(() => null),
      fetchTimeseries(['rain1h'], midnightUTC, now, 5).catch(() => null)
    ]);

    // Extract rain in past hour from /current endpoint
    if (currentData && currentData.CurrentWeather) {
      rainLastHour = currentData.CurrentWeather.PrecipitationLast1h;
    }

    // Calculate cumulative rain since midnight from timeseries
    if (rainData) {
      const parsedRain = parseTimeseries(rainData);
      const rainPts = parsedRain.rain1h || [];
      let total = 0, prev = null;
      rainPts.forEach((p) => {
        if (prev != null) {
          const delta = p.value - prev;
          if (delta > 0) total += delta;
        }
        prev = p.value;
      });
      rainSinceMidnight = Math.round(total * 10) / 10;
    }

    renderNowPanel(nowData, rainSinceMidnight, rainLastHour);
  } catch (err) {
    document.getElementById('nowPanel').innerHTML =
      `<div class="error-msg">Failed to load current conditions. Please try again later.</div>`;
    console.error('Now panel error:', err);
  }

  // Render "Recently" panel — last 5 days
  try {
    await loadRecently();
  } catch (err) {
    document.getElementById('todaySummary').innerHTML =
      `<div class="error-msg">Recent data unavailable.</div>`;
    console.error('Recently panel error:', err);
  }

  // Load forecast (once only — doesn't need 60s refresh)
  if (!homeForecastLoaded) {
    try {
      await loadHomeForecast();
      homeForecastLoaded = true;
    } catch (err) {
      console.error('Home forecast error:', err);
    }
  }
}

function renderNowPanel(tsData, rainSinceMidnight, rainLastHour) {
  const parsed = parseTimeseries(tsData);

  // Get latest and second-latest points for trends
  function getLatest(series) {
    const pts = parsed[series];
    if (!pts || pts.length === 0) return { value: null, trend: null };
    const latest = pts[pts.length - 1];
    const prev = pts.length > 1 ? pts[pts.length - 2] : null;
    const trend = prev ? (latest.value > prev.value ? true : latest.value < prev.value ? false : null) : null;
    return { value: latest.value, time: latest.time, trend };
  }

  const temp = getLatest('temperature');
  const dew = getLatest('dewpoint');
  const hum = getLatest('humidity');
  const ws = getLatest('windspeed');
  const wg = getLatest('windgust');
  const wd = getLatest('winddirection');
  const pres = getLatest('pressure');
  const solar = getLatest('irradiance');

  const windKts = ws.value != null ? msToKnots(ws.value).toFixed(0) : '-';
  const gustKts = wg.value != null ? msToKnots(wg.value).toFixed(0) : '-';
  const dir = wd.value != null ? windDirection(wd.value) : '-';

  // Wind arrow SVG — coloured by speed, rotated by direction
  function windArrowSVG(dirDeg, speedKts) {
    if (dirDeg == null || speedKts == null) return '';
    const wc = windColor(parseFloat(speedKts));
    // Meteorological: direction is where wind comes FROM; arrow points where it's GOING
    const rotation = (dirDeg + 180) % 360;
    return `<svg class="now-wind-arrow" width="27" height="27" viewBox="0 0 20 20" style="transform:rotate(${rotation}deg)"><path d="M10 2 L6 14 L10 11 L14 14 Z" fill="${wc.fill}" stroke="${wc.fill}" stroke-width="0.5"/></svg>`;
  }
  const arrowHTML = windArrowSVG(wd.value, windKts);
  const humPct = hum.value != null ? Math.round(hum.value * 100) : '-';

  const trendIcon = (trend) => {
    if (trend === true) return '<span class="trend up">&uarr;</span>';
    if (trend === false) return '<span class="trend down">&darr;</span>';
    return '';
  };

  // Rain since midnight — calculated from rain1h timeseries
  let rainToday = rainSinceMidnight != null ? rainSinceMidnight.toFixed(1) : '-';

  latestObsTime = temp.time || Date.now();

  // Build current values map for pulse comparison
  const currentValues = {
    temp: temp.value,
    dew: dew.value,
    hum: hum.value != null ? Math.round(hum.value * 100) : null,
    wind: ws.value != null ? parseFloat(msToKnots(ws.value).toFixed(0)) : null,
    gust: wg.value != null ? parseFloat(msToKnots(wg.value).toFixed(0)) : null,
    solar: solar.value != null ? parseFloat(solar.value.toFixed(0)) : null,
    pres: pres.value,
    rain24: parseFloat(rainToday) || null,
    rainHr: rainLastHour
  };

  // Determine pulse class for each value
  const pulse = (key) => {
    if (prevNowValues[key] == null || currentValues[key] == null) return '';
    if (currentValues[key] > prevNowValues[key]) return 'pulse-up';
    if (currentValues[key] < prevNowValues[key]) return 'pulse-down';
    return '';
  };

  document.getElementById('nowPanel').innerHTML = `
    <div class="now-header">
      <span class="now-label">Now</span>
      <span class="now-updated" id="nowUpdated"></span>
    </div>
    <div class="now-temp ${pulse('temp')}">
      ${temp.value != null ? temp.value.toFixed(1) : '-'}&deg;
      ${trendIcon(temp.trend)}
    </div>
    <div class="now-grid-2col">
      <div class="now-item">
        <div class="now-item-label">Dew Point</div>
        <div class="now-item-value ${pulse('dew')}">${dew.value != null ? dew.value.toFixed(1) : '-'}&deg;C ${trendIcon(dew.trend)}</div>
      </div>
      <div class="now-item">
        <div class="now-item-label">Humidity</div>
        <div class="now-item-value ${pulse('hum')}">${humPct}% ${trendIcon(hum.trend)}</div>
      </div>
      <div class="now-item">
        <div class="now-item-label">Wind</div>
        <div class="now-item-value ${pulse('wind')}">${arrowHTML} ${dir} ${windKts} kt ${trendIcon(ws.trend)}</div>
      </div>
      <div class="now-item">
        <div class="now-item-label">Wind Gust</div>
        <div class="now-item-value ${pulse('gust')}">${gustKts} kt ${trendIcon(wg.trend)}</div>
      </div>
      <div class="now-item">
        <div class="now-item-label">Solar</div>
        <div class="now-item-value ${pulse('solar')}">${solar.value != null ? solar.value.toFixed(0) : '-'} W/m² ${trendIcon(solar.trend)}</div>
      </div>
      <div class="now-item">
        <div class="now-item-label">Pressure</div>
        <div class="now-item-value ${pulse('pres')}">${pres.value != null ? pres.value.toFixed(1) : '-'} hPa ${trendIcon(pres.trend)}</div>
      </div>
      <div class="now-item">
        <div class="now-item-label">Rain Today</div>
        <div class="now-item-value ${rainClass(parseFloat(rainToday))} ${pulse('rain24')}">${rainToday} mm</div>
      </div>
      <div class="now-item">
        <div class="now-item-label">Rain Past Hour</div>
        <div class="now-item-value ${rainClass(rainLastHour)} ${pulse('rainHr')}">${rainLastHour != null ? rainLastHour.toFixed(1) : '-'} mm</div>
        <div class="now-item-detail" id="nowRainTime">to ${formatTime(latestObsTime)}</div>
      </div>
    </div>
    <div class="now-footer-link"><a href="graphs.html" class="view-link">View graphs &rarr;</a></div>
  `;

  // Store current values for next comparison
  prevNowValues = currentValues;

  updateNowTimestamp();
}

/** Update the "Updated X AEST (N min ago)" text in the Now panel header.
 *  Called after renderNowPanel and again after loadCharts sets the definitive latestObsTime. */
function updateNowTimestamp() {
  if (!latestObsTime) return;
  const timeStr = formatTime(latestObsTime);
  const minsAgo = Math.round((Date.now() - latestObsTime) / 60000);
  const agoText = minsAgo <= 0 ? 'just now' : `${minsAgo} min ago`;

  const el = document.getElementById('nowUpdated');
  if (el) el.textContent = `Updated ${timeStr} AEST (${agoText})`;

  const rainEl = document.getElementById('nowRainTime');
  if (rainEl) rainEl.textContent = `to ${timeStr}`;
}

async function loadRecently() {
  const today = todayAEST();
  const fiveDaysAgo = offsetDay(today, -4); // 5 days: today + 4 previous
  const startTs = dayToTimestamps(fiveDaysAgo).startTime;
  const endTs = Date.now();

  // Calculate midnight AEST in UTC for today's rain
  const nowMs = Date.now();
  const aestNow = new Date(nowMs + 10 * 3600000);
  const midnightAEST = new Date(Date.UTC(aestNow.getUTCFullYear(), aestNow.getUTCMonth(), aestNow.getUTCDate()));
  const midnightUTC = midnightAEST.getTime() - 10 * 3600000;

  // Fetch daily summaries + rain timeseries for the full 5-day range + today's rain since midnight
  const [rangeData, todayData, rainTsData, todayRainData] = await Promise.all([
    fetchDailySummary(startTs, endTs).catch(() => null),
    fetchDailySummary().catch(() => null),
    fetchTimeseries(['rain1h'], startTs, endTs, 5).catch(() => null),
    fetchTimeseries(['rain1h'], midnightUTC, nowMs, 5).catch(() => null)
  ]);

  // Build midnight-to-midnight rain totals from timeseries
  const dailyRainMap = {};
  if (rainTsData) {
    const parsedRain = parseTimeseries(rainTsData);
    const rainPts = parsedRain.rain1h || [];
    // Group by AEST date and calculate cumulative rain per day
    const byDay = {};
    for (const p of rainPts) {
      const aestDate = new Date(p.time + 10 * 3600000);
      const dayKey = `${aestDate.getUTCFullYear()}-${String(aestDate.getUTCMonth() + 1).padStart(2, '0')}-${String(aestDate.getUTCDate()).padStart(2, '0')}`;
      if (!byDay[dayKey]) byDay[dayKey] = [];
      byDay[dayKey].push(p.value);
    }
    for (const [dayKey, values] of Object.entries(byDay)) {
      let total = 0, prev = null;
      values.forEach((v) => {
        if (prev != null) {
          const delta = v - prev;
          if (delta > 0) total += delta;
        }
        prev = v;
      });
      dailyRainMap[dayKey] = Math.round(total * 10) / 10;
    }
  }

  // Add today's rain since midnight (separate fetch ensures we always have it)
  if (todayRainData) {
    const parsedToday = parseTimeseries(todayRainData);
    const todayPts = parsedToday.rain1h || [];
    if (todayPts.length > 0) {
      let total = 0, prev = null;
      todayPts.forEach((p) => {
        if (prev != null) {
          const delta = p.value - prev;
          if (delta > 0) total += delta;
        }
        prev = p.value;
      });
      dailyRainMap[today] = Math.round(total * 10) / 10;
    }
  }

  // Merge range + today
  const rangeEntries = rangeData ? (Array.isArray(rangeData) ? rangeData : [rangeData]) : [];
  const todayEntries = todayData ? (Array.isArray(todayData) ? todayData : [todayData]) : [];
  const entries = [...rangeEntries];
  for (const te of todayEntries) {
    const teDate = (te.DailySummaryWeather || te).DailyDate;
    if (!entries.some(e => (e.DailySummaryWeather || e).DailyDate === teDate)) {
      entries.push(te);
    }
  }

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  // First pass: identify dodgy days and build good rows
  const rowData = [];
  const dodgyDays = [];

  for (const entry of entries) {
    const s = entry.DailySummaryWeather || entry;
    if (!s || s.MinTemperature == null) continue;

    const dayDate = new Date(s.DailyDate);
    const aestDate = new Date(dayDate.getTime() + 10 * 3600000);
    const dayName = dayNames[aestDate.getUTCDay()];
    const dodgy = (s.MaxTemperature - s.MinTemperature < 1) || (s.MaxIrradiance < 0);

    // Rain: prefer midnight-to-midnight timeseries calculation, fall back to daily summary for past days
    const dayKey = `${aestDate.getUTCFullYear()}-${String(aestDate.getUTCMonth() + 1).padStart(2, '0')}-${String(aestDate.getUTCDate()).padStart(2, '0')}`;
    const isToday = dayKey === today;
    let rainVal;
    if (dailyRainMap[dayKey] != null) {
      // Have timeseries data for this day — use cumulative calculation
      rainVal = dailyRainMap[dayKey];
    } else if (!isToday && s.Total24hPrecipitation != null) {
      // Past day without timeseries — daily summary's 24h total is close enough for completed days
      rainVal = s.Total24hPrecipitation;
    } else {
      rainVal = null;
    }

    if (dodgy) {
      dodgyDays.push({ dayName, dailyDate: s.DailyDate, rainVal });
    } else {
      const solarMJ = s.Total24hIrradiance != null ? (s.Total24hIrradiance * 60 / 1000000).toFixed(1) : '-';
      rowData.push({
        dayName, dailyDate: s.DailyDate,
        minT: s.MinTemperature.toFixed(1), maxT: s.MaxTemperature.toFixed(1),
        minTTime: s.MinTemperatureTimeUtc, maxTTime: s.MaxTemperatureTimeUtc,
        rain: rainVal != null ? rainVal.toFixed(1) : '-',
        solarMJ,
        minTVal: s.MinTemperature, maxTVal: s.MaxTemperature,
        rainVal: rainVal
      });
    }
  }

  // Second pass: fetch timeseries for each dodgy day individually
  for (const dd of dodgyDays) {
    try {
      const dayStart = dd.dailyDate - 10 * 3600000; // DailyDate is midnight UTC, convert to AEST midnight
      const dayEnd = dayStart + 24 * 3600000;
      const tsData = await fetchTimeseries(['temperature', 'irradiance'], dayStart, dayEnd, 30);
      const parsed = parseTimeseries(tsData);
      const tempPts = parsed.temperature || [];
      const temps = tempPts.map(p => p.value);
      const solar = (parsed.irradiance || []).map(p => p.value);

      if (temps.length > 10) {
        const minT = Math.min(...temps);
        const maxT = Math.max(...temps);
        const minTTime = tempPts.find(p => p.value === minT)?.time;
        const maxTTime = tempPts.find(p => p.value === maxT)?.time;
        const solarMJ = solar.reduce((sum, v) => sum + Math.max(0, v) * 1800 / 1000000, 0);
        rowData.push({
          dayName: dd.dayName, dailyDate: dd.dailyDate,
          minT: minT.toFixed(1), maxT: maxT.toFixed(1),
          minTTime, maxTTime,
          rain: dd.rainVal != null ? dd.rainVal.toFixed(1) : '-',
          solarMJ: solarMJ.toFixed(1),
          minTVal: minT, maxTVal: maxT, rainVal: dd.rainVal
        });
      }
    } catch (e) {
      // Skip this day if timeseries fails
    }
  }

  // Sort by date descending (most recent first)
  rowData.sort((a, b) => b.dailyDate - a.dailyDate);

  if (rowData.length === 0) {
    document.getElementById('todaySummary').innerHTML =
      `<div class="error-msg">Recent data unavailable.</div>`;
    return;
  }

  let rows = '';
  const todayDate = rowData.length > 0 ? rowData[0].dailyDate : null;
  for (const r of rowData) {
    const isToday = r.dailyDate === todayDate;
    const minTime = r.minTTime ? `<div class="temp-time">${formatTime(r.minTTime)}</div>` : '';
    const maxTime = r.maxTTime ? `<div class="temp-time">${formatTime(r.maxTTime)}</div>` : '';
    const dateObj = toAEST(r.dailyDate);
    const isoDate = `${dateObj.getUTCFullYear()}-${String(dateObj.getUTCMonth() + 1).padStart(2, '0')}-${String(dateObj.getUTCDate()).padStart(2, '0')}`;
    rows += `
      <tr>
        <td><a href="graphs.html#${isoDate}" style="font-weight:700;color:var(--navy);text-decoration:none;">${r.dayName}</a></td>
        <td class="${tempClass(r.minTVal)}">${r.minT}&deg;${minTime}</td>
        <td class="${tempClass(r.maxTVal)}">${r.maxT}&deg;${maxTime}</td>
        <td class="${rainClass(r.rainVal)}">${r.rain}</td>
        <td>${isToday ? '-' : skyIcon(solarDesc(r.solarMJ, r.dailyDate))}</td>
      </tr>
    `;
  }

  document.getElementById('todaySummary').innerHTML = `
    <table class="recently-table">
      <thead>
        <tr>
          <th>Day</th>
          <th>Min</th>
          <th>Max</th>
          <th>Rain<br><small>mm</small></th>
          <th>Sky</th>
        </tr>
      </thead>
      <tbody>
        ${rows}
      </tbody>
    </table>
  `;
}

/* ── Home page forecast sections ──────────────────────────── */

async function loadHomeForecast() {
  const [daily, hourly] = await Promise.all([fetchDailyForecast(), fetchHourlyForecast()]);
  const dailyData = daily.daily;
  const hourlyData = hourly.hourly;
  fixDailyWeatherCodes(dailyData, hourlyData);
  const forecastTexts = generateForecasts(dailyData, hourlyData);

  // Today's forecast text + summary badges
  const minT = dailyData.temperature_2m_min[0];
  const maxT = dailyData.temperature_2m_max[0];
  const rainP = dailyData.precipitation_probability_max[0];
  const rainMM = dailyData.precipitation_sum[0];

  document.getElementById('homeHourlyTitle').textContent = 'TODAY';
  let summary = `<span class="${tempBgClass(minT)} hs-badge">${Math.round(minT)}\u00B0C</span>`;
  summary += `<span class="${tempBgClass(maxT)} hs-badge">${Math.round(maxT)}\u00B0C</span>`;
  if (rainP > 0) {
    const rainRange = rainMM < 1 ? '<1mm' : `${Math.round(rainMM)}mm`;
    summary += `<span class="hs-rain-summary">\u{1F4A7}${rainP}% / ${rainRange}</span>`;
  }
  document.getElementById('homeHourlySummary').innerHTML = summary;

  if (forecastTexts && forecastTexts[0]) {
    document.getElementById('homeForecastText').textContent = forecastTexts[0].text;
  }

  // Today's hourly strip — from current hour onwards
  const dayISO = dailyData.time[0];
  let startIdx = hourlyData.time.findIndex(t => t.startsWith(dayISO));
  const nowHour = new Date().getHours();
  startIdx += nowHour;
  const endIdx = startIdx + 24;

  const slice = {};
  for (const key of Object.keys(hourlyData)) {
    slice[key] = hourlyData[key].slice(startIdx, endIdx);
  }
  renderHomeHourlyStrip(slice);

  // 7-day cards
  renderHomeDailyCards(dailyData, forecastTexts);
}

function renderHomeHourlyStrip(h) {
  const strip = document.getElementById('homeHourlyStrip');
  let html = '';

  for (let i = 0; i < h.time.length; i++) {
    const t = h.time[i];
    const temp = h.temperature_2m[i];
    const rainP = h.precipitation_probability[i];
    const rain = h.precipitation[i];
    const wCode = h.weather_code[i];
    const wind = h.wind_speed_10m[i];
    const wdir = h.wind_direction_10m[i];
    const windKt = kmhToKnots(wind);
    const { fill: arrowColor } = windColor(windKt);

    const arrowSvg = `<svg width="12" height="12" viewBox="0 0 12 12" style="transform:rotate(${wdir}deg)">
      <polygon points="6,11 3,1 6,4 9,1" fill="${arrowColor}"/>
    </svg>`;

    const rainPHtml = rainP > 0
      ? `<span class="hs-rainp-active">\u{1F4A7} ${rainP}%</span>`
      : `<span class="hs-rainp-nil">\u{1F4A7} -</span>`;

    let precipHtml;
    if (rain >= 0.1) {
      precipHtml = `<span class="${rainBgClass(rain)} hs-precip-badge">${rain.toFixed(1)}<br>mm</span>`;
    } else if (rainP > 0) {
      precipHtml = `<span class="hs-precip-trace">&lt;0.1<br>mm</span>`;
    } else {
      precipHtml = `<span class="hs-precip-nil">-</span>`;
    }

    html += `<div class="hs-col">
      <div class="hs-cell hs-time">${fmtHour(t)}</div>
      <div class="hs-cell hs-icon">${wmoIcon(wCode)}</div>
      <div class="hs-cell hs-temp"><span class="${tempBgClass(temp)} hs-temp-badge">${Math.round(temp)}\u00B0C</span></div>
      <div class="hs-cell hs-rainp">${rainPHtml}</div>
      <div class="hs-cell hs-precip">${precipHtml}</div>
      <div class="hs-cell hs-wind">${arrowSvg} <span class="${windBgClass(windKt)} hs-wind-val">${Math.round(wind)}</span><br><span class="hs-wind-unit">km/h</span></div>
    </div>`;
  }

  strip.innerHTML = html;
  strip.scrollLeft = 0;
}

function renderHomeDailyCards(d, forecastTexts) {
  const container = document.getElementById('homeDailyCards');
  let html = '';
  for (let i = 0; i < d.time.length; i++) {
    const iso = d.time[i];
    const label = i === 0 ? 'Today' : fmtDay(iso);
    const dateStr = fmtDateCard(iso);
    const wCode = d.weather_code[i];
    const maxT = d.temperature_2m_max[i];
    const minT = d.temperature_2m_min[i];
    const rainP = d.precipitation_probability_max[i];
    const rainMM = d.precipitation_sum[i];
    const windMax = d.wind_speed_10m_max[i];
    const windKt = kmhToKnots(windMax);

    // Sun times from SunCalc
    const sunDate = new Date(iso + 'T12:00:00+10:00');
    const sunTimes = typeof SunCalc !== 'undefined' ? SunCalc.getTimes(sunDate, -16.52, 145.47) : null;
    const fmtSun = (dt) => {
      if (!dt) return '-';
      const h = (dt.getUTCHours() + 10) % 24;
      const m = dt.getUTCMinutes();
      const ampm = h < 12 ? 'am' : 'pm';
      const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
      return `${h12}:${String(m).padStart(2, '0')}${ampm}`;
    };
    const dawn = sunTimes ? fmtSun(sunTimes.dawn) : '-';
    const sunrise = sunTimes ? fmtSun(sunTimes.sunrise) : '-';
    const sunset = sunTimes ? fmtSun(sunTimes.sunset) : '-';
    const dusk = sunTimes ? fmtSun(sunTimes.dusk) : '-';

    html += `
    <a class="forecast-card" href="forecast.html" style="text-decoration:none;color:inherit">
      <div class="fc-day">${label}</div>
      <div class="fc-date">${dateStr}</div>
      <div class="fc-icon">${wmoIcon(wCode, true)}</div>
      <div class="fc-desc">${forecastTexts ? forecastTexts[i].text.split('.')[0] + '.' : wmoDesc(wCode)}</div>
      <div class="fc-temps">
        <span class="fc-min ${tempClass(minT)}">${Math.round(minT)}\u00B0</span>
        <span class="${tempClass(maxT)}">${Math.round(maxT)}\u00B0</span>
      </div>
      <div class="fc-rain">${rainP > 0 ? `<span class="fc-rain-prob">${rainP}%</span> <span class="fc-rain-amt">${rainMM.toFixed(1)}mm</span>` : '<span class="fc-rain-nil">-</span>'}</div>
      <div class="fc-wind">
        <span class="fc-wind-dir">${windDirection(d.wind_direction_10m_dominant[i])}</span>
        <span class="${windClass(windKt)}">${Math.round(windMax)}</span>
        <span class="fc-wind-unit">km/h</span>
      </div>
      <div class="fc-sun">
        <div class="fc-sun-item"><span class="fc-sun-lbl">First light</span><span class="fc-sun-val">${dawn}</span></div>
        <div class="fc-sun-item"><span class="fc-sun-lbl">Last light</span><span class="fc-sun-val">${dusk}</span></div>
        <div class="fc-sun-item"><span class="fc-sun-lbl">&#x2600; Rise</span><span class="fc-sun-val">${sunrise}</span></div>
        <div class="fc-sun-item"><span class="fc-sun-lbl">Set</span><span class="fc-sun-val">${sunset}</span></div>
      </div>
    </a>`;
  }
  container.innerHTML = html;
}

function scrollHomeHourly(direction) {
  const strip = document.getElementById('homeHourlyStrip');
  const colWidth = strip.querySelector('.hs-col')?.offsetWidth || 80;
  strip.scrollBy({ left: direction * colWidth * 4, behavior: 'smooth' });
}

function scrollHomeDailyCards(direction) {
  const cards = document.getElementById('homeDailyCards');
  const cardWidth = cards.querySelector('.forecast-card')?.offsetWidth || 130;
  cards.scrollBy({ left: direction * cardWidth * 2, behavior: 'smooth' });
}

function toggleNav() {
  document.getElementById('mainNav').classList.toggle('open');
}

// Auto-refresh every 60 seconds (Now panel + Recently only — forecast loads once)
loadHome();
setInterval(loadHome, 60 * 1000);
