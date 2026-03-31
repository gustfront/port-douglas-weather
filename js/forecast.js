/* Forecast page — 7-day daily cards + Weatherzone-style hourly strip */
/* Shared helpers (fmtDay, fmtHour, kmhToKnots etc) are in utils.js */
/* fixDailyWeatherCodes() is in forecast-api.js */

let hourlyData = null;
let dailyData = null;
let forecastTexts = null;  // generated text forecasts
let selectedDayIdx = 0;

/* ── main ────────────────────────────────────────────────── */

async function loadForecast() {
    try {
        const [daily, hourly] = await Promise.all([fetchDailyForecast(), fetchHourlyForecast()]);
        dailyData = daily.daily;
        hourlyData = hourly.hourly;
        fixDailyWeatherCodes(dailyData, hourlyData);
        forecastTexts = generateForecasts(dailyData, hourlyData);
        renderDailyCards(dailyData);
        selectDay(0);
    } catch (e) {
        console.error('Forecast load error:', e);
        document.getElementById('dailyCards').innerHTML =
            `<p style="color:#c00;padding:1rem">Failed to load forecast data. Please try again later.</p>`;
    }
}

/* ── daily cards ─────────────────────────────────────────── */

function renderDailyCards(d) {
    const container = document.getElementById('dailyCards');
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
            const local = new Date(dt.getTime());
            // Convert to AEST manually
            const h = local.getUTCHours() + 10;
            const m = local.getUTCMinutes();
            const hr = h % 24;
            const ampm = hr < 12 ? 'am' : 'pm';
            const h12 = hr === 0 ? 12 : hr > 12 ? hr - 12 : hr;
            return `${h12}:${String(m).padStart(2, '0')}${ampm}`;
        };
        const dawn = sunTimes ? fmtSun(sunTimes.dawn) : '-';
        const sunrise = sunTimes ? fmtSun(sunTimes.sunrise) : '-';
        const sunset = sunTimes ? fmtSun(sunTimes.sunset) : '-';
        const dusk = sunTimes ? fmtSun(sunTimes.dusk) : '-';

        html += `
        <div class="forecast-card ${i === 0 ? 'active' : ''}" data-day="${i}" onclick="selectDay(${i})">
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
        </div>`;
    }
    container.innerHTML = html;
}

/* ── day selection → hourly strip ────────────────────────── */

function selectDay(idx) {
    selectedDayIdx = idx;

    document.querySelectorAll('.forecast-card').forEach((c, i) => {
        c.classList.toggle('active', i === idx);
    });

    const dayISO = dailyData.time[idx];
    const h = hourlyData;
    let startIdx = h.time.findIndex(t => t.startsWith(dayISO));
    const endIdx = startIdx + 24;

    // For today, skip past hours — start from current hour
    if (idx === 0) {
        const nowHour = new Date().getHours();
        startIdx += nowHour;
    }

    const slice = {};
    for (const key of Object.keys(h)) {
        slice[key] = h[key].slice(startIdx, endIdx);
    }

    // Update header — match Weatherzone: "TODAY  24°C  29°C  💧90% / 5-10mm"
    const dayLabel = idx === 0 ? 'TODAY' : fmtDay(dayISO).toUpperCase();
    document.getElementById('hourlyTitle').textContent = dayLabel;

    const minT = dailyData.temperature_2m_min[idx];
    const maxT = dailyData.temperature_2m_max[idx];
    const rainP = dailyData.precipitation_probability_max[idx];
    const rainMM = dailyData.precipitation_sum[idx];
    let summary = `<span class="${tempBgClass(minT)} hs-badge">${Math.round(minT)}\u00B0C</span>`;
    summary += `<span class="${tempBgClass(maxT)} hs-badge">${Math.round(maxT)}\u00B0C</span>`;
    if (rainP > 0) {
        const rainRange = rainMM < 1 ? `<1mm` : `${Math.round(rainMM)}mm`;
        summary += `<span class="hs-rain-summary">\u{1F4A7}${rainP}% / ${rainRange}</span>`;
    }
    document.getElementById('hourlySummary').innerHTML = summary;

    // Show full forecast text
    const textEl = document.getElementById('forecastText');
    if (textEl && forecastTexts && forecastTexts[idx]) {
        textEl.textContent = forecastTexts[idx].text;
    }

    renderHourlyStrip(slice);
}

/* ── hourly strip (Weatherzone-style) ────────────────────── */

function renderHourlyStrip(h) {
    const strip = document.getElementById('hourlyStrip');
    let html = '';

    for (let i = 0; i < h.time.length; i++) {
        const t = h.time[i];
        const temp = h.temperature_2m[i];
        const rh = h.relative_humidity_2m[i];
        const rainP = h.precipitation_probability[i];
        const rain = h.precipitation[i];
        const wCode = h.weather_code[i];
        const wind = h.wind_speed_10m[i];
        const wdir = h.wind_direction_10m[i];
        const windKt = kmhToKnots(wind);  // for colour scale
        const { fill: arrowColor } = windColor(windKt);

        // Wind arrow — points DOWN from the direction wind comes FROM
        const arrowSvg = `<svg width="12" height="12" viewBox="0 0 12 12" style="transform:rotate(${wdir}deg)">
            <polygon points="6,11 3,1 6,4 9,1" fill="${arrowColor}"/>
        </svg>`;

        // Rain probability display — Weatherzone style: "💧 80%" or "💧 -"
        const rainPHtml = rainP > 0
            ? `<span class="hs-rainp-active">\u{1F4A7} ${rainP}%</span>`
            : `<span class="hs-rainp-nil">\u{1F4A7} -</span>`;

        // Precipitation amount — colour-coded badge or "-"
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

/* ── scroll buttons ──────────────────────────────────────── */

function scrollHourly(direction) {
    const strip = document.getElementById('hourlyStrip');
    const colWidth = strip.querySelector('.hs-col')?.offsetWidth || 80;
    strip.scrollBy({ left: direction * colWidth * 4, behavior: 'smooth' });
}

function scrollDaily(direction) {
    const cards = document.getElementById('dailyCards');
    const cardWidth = cards.querySelector('.forecast-card')?.offsetWidth || 130;
    cards.scrollBy({ left: direction * cardWidth * 2, behavior: 'smooth' });
}

/* ── nav toggle ───────────────────────────────────────────── */

function toggleNav() {
    document.getElementById('mainNav').classList.toggle('open');
}

/* ── init ─────────────────────────────────────────────────── */

document.addEventListener('DOMContentLoaded', loadForecast);
