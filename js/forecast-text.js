/**
 * forecast-text.js — BOM-style text forecast generator
 *
 * Generates prose forecasts from Open-Meteo hourly time series data.
 * Designed to be swappable: replace generateForecasts() with an API call
 * to Claude that returns the same { day, text } structure.
 *
 * Usage:
 *   const texts = generateForecasts(dailyData, hourlyData);
 *   // texts = [ { day: '2026-03-28', label: 'Today', text: 'Mostly sunny. Light winds...' }, ... ]
 */

/* ── wind direction → BOM-style text ─────────────────────── */

const CARDINALS = ['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];

function _cardinal(deg) {
    if (deg == null) return 'N';
    return CARDINALS[Math.round(deg / 22.5) % 16];
}

const DIR_WORDS = {
    'N': 'northerly', 'NNE': 'north to northeasterly', 'NE': 'northeasterly',
    'ENE': 'east to northeasterly', 'E': 'easterly', 'ESE': 'east to southeasterly',
    'SE': 'southeasterly', 'SSE': 'south to southeasterly', 'S': 'southerly',
    'SSW': 'south to southwesterly', 'SW': 'southwesterly', 'WSW': 'west to southwesterly',
    'W': 'westerly', 'WNW': 'west to northwesterly', 'NW': 'northwesterly',
    'NNW': 'north to northwesterly'
};

function _windDirText(deg) {
    return DIR_WORDS[_cardinal(deg)] || 'variable';
}

/* ── helpers ──────────────────────────────────────────────── */

function _avg(arr) { return arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0; }
function _max(arr) { return arr.length ? Math.max(...arr) : 0; }
function _round5(v) { return Math.round(v / 5) * 5; }

function _rainChanceText(pct) {
    if (pct <= 10) return null;
    if (pct <= 30) return 'Slight chance';
    if (pct <= 50) return 'Medium chance';
    if (pct <= 70) return 'High chance';
    return 'Very high chance';
}

function _cloudText(avgCloud) {
    if (avgCloud < 20) return 'Sunny';
    if (avgCloud < 40) return 'Mostly sunny';
    if (avgCloud < 60) return 'Partly cloudy';
    if (avgCloud < 80) return 'Mostly cloudy';
    return 'Cloudy';
}

/* ── main generator ───────────────────────────────────────── */

function generateForecasts(daily, hourly) {
    const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const results = [];

    for (let dayIdx = 0; dayIdx < daily.time.length; dayIdx++) {
        const dayISO = daily.time[dayIdx];
        const start = dayIdx * 24;

        // Hourly slices
        const clouds  = hourly.cloud_cover.slice(start, start + 24);
        const winds   = hourly.wind_speed_10m.slice(start, start + 24);
        const gusts   = hourly.wind_gusts_10m.slice(start, start + 24);
        const wdirs   = hourly.wind_direction_10m.slice(start, start + 24);
        const rainP   = hourly.precipitation_probability.slice(start, start + 24);
        const rainAmt = hourly.precipitation.slice(start, start + 24);
        const wcodes  = hourly.weather_code.slice(start, start + 24);

        const tmax = daily.temperature_2m_max[dayIdx];
        const tmin = daily.temperature_2m_min[dayIdx];

        // Time-of-day slices: morning 6-11, afternoon 12-17, evening 18-23
        const morn  = { s: 6, e: 12 };
        const arvo  = { s: 12, e: 18 };
        const eve   = { s: 18, e: 24 };

        const parts = [];

        // ── Sky condition ──
        const dayCloudAvg = _avg(clouds.slice(morn.s, arvo.e));
        parts.push(_cloudText(dayCloudAvg) + '.');

        // ── Rain ──
        const maxRainProb = _max(rainP);
        const totalRain = rainAmt.reduce((a, b) => a + b, 0);

        if (maxRainProb > 10) {
            const chance = _rainChanceText(maxRainProb);
            const mornMax = _max(rainP.slice(morn.s, morn.e));
            const arvoMax = _max(rainP.slice(arvo.s, arvo.e));
            const eveMax  = _max(rainP.slice(eve.s, eve.e));
            const hasThunder = wcodes.some(c => c >= 95);

            // Timing
            let timing = '';
            if (mornMax > 20 && arvoMax > 20) {
                timing = '';  // all day
            } else if (arvoMax >= mornMax && arvoMax > 20) {
                timing = eveMax > arvoMax ? ' in the afternoon and evening' : ' in the afternoon';
            } else if (mornMax > arvoMax && mornMax > 20) {
                timing = arvoMax > 20 ? ' in the morning and afternoon' : ' in the morning';
            } else if (eveMax > 20 && arvoMax <= 20 && mornMax <= 20) {
                timing = ' in the evening';
            }

            if (totalRain >= 25) {
                parts.push(`${chance} of rain${timing}, ${Math.round(totalRain)}mm possible.`);
            } else if (totalRain >= 10) {
                parts.push(`${chance} of showers${timing}, ${Math.round(totalRain)}mm possible.`);
            } else if (maxRainProb >= 50) {
                parts.push(`${chance} of showers${timing}.`);
            } else {
                parts.push(`${chance} of a shower${timing}.`);
            }

            if (hasThunder) {
                parts.push('The chance of a thunderstorm.');
            }
        }

        // ── Wind ──
        const mornWinds = winds.slice(morn.s, morn.e);
        const arvoWinds = winds.slice(arvo.s, arvo.e);
        const eveWinds  = winds.slice(eve.s, eve.e);

        const avgMorn = _avg(mornWinds);
        const avgArvo = _avg(arvoWinds);
        const avgEve  = _avg(eveWinds);
        const maxDay  = _max(winds.slice(morn.s, arvo.e));

        // Use afternoon direction (when sea breeze is established)
        const avgArvoDir = _avg(wdirs.slice(arvo.s, arvo.e));
        const dirText = _windDirText(avgArvoDir);

        if (maxDay < 5) {
            parts.push('Light winds.');
        } else if (avgMorn < 8 && avgArvo >= 10) {
            // Light becoming X during the day
            let lo = Math.max(10, _round5(avgArvo));
            let hi = _round5(maxDay);
            if (hi <= lo) hi = lo + 5;

            let windSent = `Light winds becoming ${dirText} ${lo} to ${hi} km/h in the middle of the day`;
            if (avgEve < avgArvo * 0.6) {
                windSent += ' then becoming light in the evening.';
            } else {
                windSent += '.';
            }
            parts.push(windSent);
        } else {
            let lo = Math.max(10, _round5(Math.min(avgMorn, avgArvo)));
            let hi = _round5(maxDay);
            if (hi <= lo) hi = lo + 5;
            parts.push(`Winds ${dirText} ${lo} to ${hi} km/h.`);
        }

        // ── UV ──
        const uvMax = daily.uv_index_max[dayIdx];
        if (uvMax >= 11) {
            parts.push(`Sun protection recommended, UV index extreme (${Math.round(uvMax)}).`);
        } else if (uvMax >= 8) {
            parts.push(`Sun protection recommended, UV index very high (${Math.round(uvMax)}).`);
        } else if (uvMax >= 6) {
            parts.push(`UV index high (${Math.round(uvMax)}).`);
        }

        // ── Label ──
        const dt = new Date(dayISO + 'T00:00:00');
        const dayName = dayIdx === 0 ? 'Today' : DAY_NAMES[dt.getDay()];

        results.push({
            day: dayISO,
            label: dayName,
            min: Math.round(tmin),
            max: Math.round(tmax),
            text: parts.join(' ')
        });
    }

    return results;
}
