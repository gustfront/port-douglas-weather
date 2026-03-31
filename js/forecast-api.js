/* Open-Meteo forecast API for Port Douglas */

const FORECAST_LAT = -16.52;
const FORECAST_LON = 145.47;
const FORECAST_TZ = 'Australia/Brisbane';
const OPEN_METEO_BASE = 'https://api.open-meteo.com/v1/forecast';

const DAILY_PARAMS = [
    'temperature_2m_max', 'temperature_2m_min',
    'apparent_temperature_max', 'apparent_temperature_min',
    'precipitation_sum', 'precipitation_probability_max',
    'wind_speed_10m_max', 'wind_gusts_10m_max', 'wind_direction_10m_dominant',
    'weather_code', 'uv_index_max', 'sunrise', 'sunset'
].join(',');

const HOURLY_PARAMS = [
    'temperature_2m', 'apparent_temperature',
    'relative_humidity_2m', 'dew_point_2m',
    'precipitation_probability', 'precipitation',
    'weather_code',
    'wind_speed_10m', 'wind_gusts_10m', 'wind_direction_10m',
    'pressure_msl', 'cloud_cover', 'uv_index'
].join(',');

async function fetchDailyForecast() {
    const url = `${OPEN_METEO_BASE}?latitude=${FORECAST_LAT}&longitude=${FORECAST_LON}&daily=${DAILY_PARAMS}&timezone=${FORECAST_TZ}&forecast_days=7`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo daily: ${res.status}`);
    return res.json();
}

async function fetchHourlyForecast() {
    const url = `${OPEN_METEO_BASE}?latitude=${FORECAST_LAT}&longitude=${FORECAST_LON}&hourly=${HOURLY_PARAMS}&timezone=${FORECAST_TZ}&forecast_days=7`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Open-Meteo hourly: ${res.status}`);
    return res.json();
}

/* WMO Weather interpretation codes — https://open-meteo.com/en/docs
   Icons from wxicons/PNG folder */
const WMO_ICON_BASE = 'wxicons/PNG/';
const WMO_ANIM_BASE = 'wxicons/animated/50pixels/';

const WMO = {
     0: { desc: 'Sunny',                img: 'sunny.png',              anim: 'sunny.gif' },
     1: { desc: 'Mostly sunny',         img: 'mostly sunny.png',       anim: 'mostly_sunny.gif' },
     2: { desc: 'Partly cloudy',        img: 'cloud increasing.png',   anim: 'cloud_increasing.gif' },
     3: { desc: 'Overcast',             img: 'overcast.png',           anim: 'overcast.gif' },
    45: { desc: 'Fog',                  img: 'fog then sunny.png',     anim: 'fog_then_sunny.gif' },
    48: { desc: 'Freezing fog',         img: 'fog then sunny.png',     anim: 'fog_then_sunny.gif' },
    51: { desc: 'Light drizzle',        img: 'drizzle.png',            anim: 'drizzle.gif' },
    53: { desc: 'Drizzle',              img: 'drizzle.png',            anim: 'drizzle.gif' },
    55: { desc: 'Heavy drizzle',        img: 'drizzle.png',            anim: 'drizzle.gif' },
    56: { desc: 'Freezing drizzle',     img: 'rain and snow.png',      anim: 'rain_and_snow.gif' },
    57: { desc: 'Heavy freezing drizzle', img: 'rain and snow.png',    anim: 'rain_and_snow.gif' },
    61: { desc: 'Light rain',           img: 'rain.png',               anim: 'rain.gif' },
    63: { desc: 'Rain',                 img: 'rain.png',               anim: 'rain.gif' },
    65: { desc: 'Heavy rain',           img: 'heavy rain.png',         anim: 'heavy_rain.gif' },
    66: { desc: 'Light freezing rain',  img: 'rain and snow.png',      anim: 'rain_and_snow.gif' },
    67: { desc: 'Heavy freezing rain',  img: 'rain and snow.png',      anim: 'rain_and_snow.gif' },
    71: { desc: 'Light snow',           img: 'snow.png',               anim: 'snow.gif' },
    73: { desc: 'Snow',                 img: 'snow.png',               anim: 'snow.gif' },
    75: { desc: 'Heavy snow',           img: 'snow.png',               anim: 'snow.gif' },
    77: { desc: 'Snow grains',          img: 'snow.png',               anim: 'snow.gif' },
    80: { desc: 'Showers',              img: 'showers.png',            anim: 'showers.gif' },
    81: { desc: 'Moderate showers',     img: 'showers increasing.png', anim: 'showers_increasing.gif' },
    82: { desc: 'Heavy showers',        img: 'heavy showers.png',      anim: 'heavy_showers.gif' },
    85: { desc: 'Snow showers',         img: 'snow showers.png',       anim: 'snow_showers.gif' },
    86: { desc: 'Heavy snow showers',   img: 'snow showers.png',       anim: 'snow_showers.gif' },
    95: { desc: 'Thunderstorms',        img: 'thunderstorms.png',      anim: 'thunderstorms.gif' },
    96: { desc: 'Thunderstorms with hail', img: 'thunderstorms.png',   anim: 'thunderstorms.gif' },
    99: { desc: 'Severe thunderstorms', img: 'thunderstorms.png',      anim: 'thunderstorms.gif' }
};

function wmoDesc(code) { return (WMO[code] || WMO[0]).desc; }
/* Icons that have a large_ version in the folder */
const HAS_LARGE = new Set([
    'sunny.png', 'cloud increasing.png', 'cloudy.png', 'overcast.png',
    'fog then sunny.png', 'frost then sunny.png', 'drizzle.png',
    'rain and snow.png', 'rain.png', 'heavy rain.png', 'heavy showers.png',
    'snow.png', 'snow clearing.png', 'thunderstorms.png',
    'clearing shower.png', 'cloud and wind increasing.png',
    'increasing sunshine.png', 'late thunder.png', 'mostly cloudy.png',
    'wind and rain increasing.png', 'windy with snow.png', 'windy.png'
]);

/**
 * Fix misleading daily WMO codes from Open-Meteo.
 * Uses the most frequent daytime (6am-6pm) hourly code instead of the daily max.
 * Prevents one shower hour dominating an otherwise sunny day,
 * and removes fog codes in the tropics (overnight mist skewing the summary).
 */
function fixDailyWeatherCodes(daily, hourly) {
    for (let i = 0; i < daily.time.length; i++) {
        const dayISO = daily.time[i];
        const dayCodes = [];
        for (let j = 0; j < hourly.time.length; j++) {
            if (!hourly.time[j].startsWith(dayISO)) continue;
            const hr = new Date(hourly.time[j]).getHours();
            if (hr >= 6 && hr <= 18) dayCodes.push(hourly.weather_code[j]);
        }
        if (dayCodes.length === 0) continue;

        const validCodes = dayCodes.filter(c => c !== 45 && c !== 48);
        if (validCodes.length === 0) continue;

        const freq = {};
        for (const c of validCodes) freq[c] = (freq[c] || 0) + 1;

        let bestCode = validCodes[0], bestCount = 0;
        for (const [code, count] of Object.entries(freq)) {
            const c = Number(code);
            if (count > bestCount || (count === bestCount && c > bestCode)) {
                bestCode = c;
                bestCount = count;
            }
        }

        const rainP = daily.precipitation_probability_max[i];
        if (rainP >= 50 && validCodes.some(c => c >= 51)) {
            const rainCodes = validCodes.filter(c => c >= 51);
            const rainFreq = {};
            for (const c of rainCodes) rainFreq[c] = (rainFreq[c] || 0) + 1;
            let bestRain = rainCodes[0], bestRainCount = 0;
            for (const [code, count] of Object.entries(rainFreq)) {
                if (count > bestRainCount) { bestRain = Number(code); bestRainCount = count; }
            }
            bestCode = bestRain;
        }

        daily.weather_code[i] = bestCode;
    }
}

function wmoIcon(code, large, animated) {
    const entry = WMO[code] || WMO[0];
    if (animated && entry.anim) {
        const src = `${WMO_ANIM_BASE}${entry.anim}`;
        return `<img src="${src}" alt="${entry.desc}" class="wx-icon wx-icon-anim">`;
    }
    const useLarge = large && HAS_LARGE.has(entry.img);
    const src = useLarge ? `${WMO_ICON_BASE}large_${entry.img}` : `${WMO_ICON_BASE}${entry.img}`;
    return `<img src="${src}" alt="${entry.desc}" class="wx-icon${large ? ' wx-icon-lg' : ''}">`;
}
