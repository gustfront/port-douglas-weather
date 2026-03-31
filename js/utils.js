// Port Douglas Weather — utility functions

const AEST_OFFSET = 10; // hours

const DAY_NAMES = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
const DAY_SHORT = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const MON_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

/** Full day name from ISO date string */
function fmtDay(iso) {
  const d = new Date(iso);
  return DAY_NAMES[d.getDay()];
}

/** Short day name from ISO date string */
function fmtDayShort(iso) {
  const d = new Date(iso);
  return DAY_SHORT[d.getDay()];
}

/** Date for card display: "28 Mar" */
function fmtDateCard(iso) {
  const d = new Date(iso);
  return `${d.getDate()} ${MON_SHORT[d.getMonth()]}`;
}

/** Format hour: "3pm", "12pm", "6am" */
function fmtHour(iso) {
  const d = new Date(iso);
  let h = d.getHours(), ampm = h >= 12 ? 'pm' : 'am';
  h = h % 12 || 12;
  return `${h}${ampm}`;
}

/** Convert km/h to knots */
function kmhToKnots(kmh) { return kmh * 0.539957; }

/** Convert UTC timestamp (ms) to AEST Date */
function toAEST(tsMs) {
  const d = new Date(tsMs);
  return new Date(d.getTime() + AEST_OFFSET * 3600000);
}

/** Format timestamp as "HH:MM AM/PM" */
function formatTime(tsMs) {
  const d = toAEST(tsMs);
  let h = d.getUTCHours();
  const m = String(d.getUTCMinutes()).padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

/** Format timestamp as "HH:MM" 24h */
function formatTime24(tsMs) {
  const d = toAEST(tsMs);
  return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`;
}

/** Format timestamp as "Tue 10:30" */
function formatDayTime(tsMs) {
  const d = toAEST(tsMs);
  const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const day = days[d.getUTCDay()];
  return `${day} ${formatTime24(tsMs)}`;
}

/** Format timestamp as "DD Mon YYYY" */
function formatDate(tsMs) {
  const d = toAEST(tsMs);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Format as "DD Mon" */
function formatDateShort(tsMs) {
  const d = toAEST(tsMs);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getUTCDate()} ${months[d.getUTCMonth()]}`;
}

/** Format as day name "Monday" etc */
function formatDayName(tsMs) {
  const d = toAEST(tsMs);
  const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  return days[d.getUTCDay()];
}

/** Get AEST date string "YYYY-MM-DD" for today */
function todayAEST() {
  const now = new Date();
  const aest = new Date(now.getTime() + AEST_OFFSET * 3600000);
  return aest.toISOString().split('T')[0];
}

/** Get current month as "YYYY-MM" in AEST */
function currentMonthAEST() {
  const now = new Date();
  const aest = new Date(now.getTime() + AEST_OFFSET * 3600000);
  return `${aest.getUTCFullYear()}-${String(aest.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** Convert "YYYY-MM-DD" to start/end UTC timestamps for that AEST day */
function dayToTimestamps(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  // Start of day in AEST = midnight AEST = 14:00 UTC previous day
  const startAEST = Date.UTC(y, m - 1, d, 0, 0, 0) - AEST_OFFSET * 3600000;
  const endAEST = startAEST + 24 * 3600000;
  return { startTime: startAEST, endTime: endAEST };
}

/** Convert "YYYY-MM" to start/end UTC timestamps for that AEST month */
function monthToTimestamps(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const startAEST = Date.UTC(y, m - 1, 1, 0, 0, 0) - AEST_OFFSET * 3600000;
  // End of month
  const endAEST = Date.UTC(y, m, 1, 0, 0, 0) - AEST_OFFSET * 3600000;
  return { startTime: startAEST, endTime: endAEST };
}

/** Format month string "YYYY-MM" to display like "March 2026" */
function formatMonth(monthStr) {
  const [y, m] = monthStr.split('-').map(Number);
  const months = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  return `${months[m - 1]} ${y}`;
}

/** Navigate month: offset = -1 (prev) or +1 (next) */
function offsetMonth(monthStr, offset) {
  const [y, m] = monthStr.split('-').map(Number);
  const d = new Date(y, m - 1 + offset, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** Navigate day: offset = -1 (prev) or +1 (next) */
function offsetDay(dateStr, offset) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + offset);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

/** Convert wind degrees to compass direction */
function windDirection(deg) {
  if (deg == null) return '-';
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE',
    'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(deg / 22.5) % 16];
}

/** Convert m/s to knots */
function msToKnots(ms) {
  return ms * 1.94384;
}

/** Wind speed colour (knots) — Weatherzone scale. Returns { fill, stroke } */
function windColor(kts) {
  if (kts == null) return { fill: '#999', stroke: '#777' };
  if (kts <= 10) return { fill: '#6482cf', stroke: '#4664b4' };       // calm/light
  if (kts <= 16) return { fill: '#50c864', stroke: '#32a046' };       // moderate
  if (kts <= 21) return { fill: '#d2d23c', stroke: '#b4b41e' };       // fresh
  if (kts <= 33) return { fill: '#ffa500', stroke: '#dc8c00' };       // strong/near gale
  if (kts <= 47) return { fill: '#dc1e1e', stroke: '#b41414' };       // gale/strong gale
  return { fill: '#8c1e8c', stroke: '#641464' };                      // storm/hurricane
}

/** Wind speed CSS class (knots) */
function windClass(kts) {
  if (kts == null) return '';
  if (kts <= 10) return 'wind-0-10';
  if (kts <= 16) return 'wind-10-16';
  if (kts <= 21) return 'wind-16-21';
  if (kts <= 33) return 'wind-21-33';
  if (kts <= 47) return 'wind-33-47';
  return 'wind-47plus';
}

/** Background colour class for wind speed (knots) */
function windBgClass(kts) {
  if (kts == null) return '';
  if (kts <= 10) return 'wind-bg-0-10';
  if (kts <= 16) return 'wind-bg-10-16';
  if (kts <= 21) return 'wind-bg-16-21';
  if (kts <= 33) return 'wind-bg-21-33';
  if (kts <= 47) return 'wind-bg-33-47';
  return 'wind-bg-47plus';
}

/** Colour class for temperature — Weatherzone colour scale */
function tempClass(val) {
  if (val == null) return '';
  if (val > 45)  return 'temp-45plus';
  if (val >= 40) return 'temp-40-45';
  if (val >= 35) return 'temp-35-40';
  if (val >= 30) return 'temp-30-35';
  if (val >= 25) return 'temp-25-30';
  if (val >= 20) return 'temp-20-25';
  if (val >= 15) return 'temp-15-20';
  if (val >= 10) return 'temp-10-15';
  if (val >= 5)  return 'temp-5-10';
  if (val >= 0)  return 'temp-0-5';
  if (val >= -5) return 'temp-n5-0';
  return 'temp-below-n5';
}

/** Colour class for rain — Weatherzone accumulated rainfall scale */
function rainClass(val) {
  if (val == null) return '';
  if (val >= 100) return 'rain-100plus';
  if (val >= 50)  return 'rain-50-100';
  if (val >= 25)  return 'rain-25-50';
  if (val >= 10)  return 'rain-10-25';
  if (val >= 5)   return 'rain-5-10';
  if (val >= 0.2) return 'rain-02-5';
  return '';
}

/** Background colour class for temperature — Weatherzone scale */
function tempBgClass(val) {
  if (val == null) return '';
  if (val > 45)  return 'temp-bg-45plus';
  if (val >= 40) return 'temp-bg-40-45';
  if (val >= 35) return 'temp-bg-35-40';
  if (val >= 30) return 'temp-bg-30-35';
  if (val >= 25) return 'temp-bg-25-30';
  if (val >= 20) return 'temp-bg-20-25';
  if (val >= 15) return 'temp-bg-15-20';
  if (val >= 10) return 'temp-bg-10-15';
  if (val >= 5)  return 'temp-bg-5-10';
  if (val >= 0)  return 'temp-bg-0-5';
  if (val >= -5) return 'temp-bg-n5-0';
  return 'temp-bg-below-n5';
}

/** Background colour class for dewpoint — Weatherzone scale */
function dewBgClass(val) {
  if (val == null) return '';
  if (val >= 26) return 'dew-bg-26plus';
  if (val >= 24) return 'dew-bg-24-26';
  if (val >= 20) return 'dew-bg-20-24';
  if (val >= 15) return 'dew-bg-15-20';
  if (val >= 10) return 'dew-bg-10-15';
  if (val >= 5)  return 'dew-bg-5-10';
  if (val >= 0)  return 'dew-bg-0-5';
  return 'dew-bg-below0';
}

/** Background colour class for solar irradiance (0–1200 W/m²) */
function solarBgClass(val) {
  if (val == null) return '';
  if (val >= 1000) return 'solar-bg-1000';
  if (val >= 650)  return 'solar-bg-650';
  if (val >= 400)  return 'solar-bg-400';
  if (val >= 200)  return 'solar-bg-200';
  return 'solar-bg-0';
}

/** Background colour class for rain — Weatherzone scale */
function rainBgClass(val) {
  if (val == null) return '';
  if (val >= 100) return 'rain-bg-100plus';
  if (val >= 50)  return 'rain-bg-50-100';
  if (val >= 25)  return 'rain-bg-25-50';
  if (val >= 10)  return 'rain-bg-10-25';
  if (val >= 5)   return 'rain-bg-5-10';
  if (val >= 0.2) return 'rain-bg-02-5';
  return '';
}

/** Clear sky solar totals by month (MJ/m²) — Port Douglas.
 *  Dec peak ~28, Jun trough ~15. Used to scale solarDesc thresholds. */
const CLEAR_SKY_MJ = [
  24.5, 26.0, 25.0, 21.5, 17.5, 15.0,  // Jan-Jun
  16.0, 18.5, 22.0, 25.0, 27.0, 28.0   // Jul-Dec
];

/** Sky condition from daily solar total (MJ/m²), scaled by month.
 *  @param {number} mj - daily total in MJ/m²
 *  @param {number|Date} [date] - date (timestamp, Date, or ISO string) for month lookup */
function solarDesc(mj, date) {
  if (mj == null || mj === '-') return '-';
  if (typeof mj === 'string') mj = parseFloat(mj);
  if (isNaN(mj)) return '-';
  const month = date ? new Date(date).getMonth() : new Date().getMonth();
  const clearSky = CLEAR_SKY_MJ[month];
  const pct = mj / clearSky;
  if (pct > 0.80) return 'Sunny';
  if (pct > 0.60) return 'Mostly Sunny';
  if (pct > 0.40) return 'Sun/Cloud';
  if (pct > 0.20) return 'Mostly Cloudy';
  return 'Overcast';
}

/** Background class for sky description */
function skyClass(desc) {
  if (!desc || desc === '-') return '';
  if (desc === 'Sunny')         return 'sky-sunny';
  if (desc === 'Mostly Sunny')  return 'sky-mostly-sunny';
  if (desc === 'Sun/Cloud')     return 'sky-sun-cloud';
  if (desc === 'Mostly Cloudy') return 'sky-mostly-cloudy';
  if (desc === 'Overcast')      return 'sky-overcast';
  return '';
}

/** Map sky description to weather icon (PNG) with tooltip */
function skyIcon(desc, tooltip) {
  if (!desc || desc === '-') return '-';
  const iconMap = {
    'Sunny':         'sunny.png',
    'Mostly Sunny':  'mostly sunny.png',
    'Sun/Cloud':     'increasing sunshine.png',
    'Mostly Cloudy': 'mostly cloudy.png',
    'Overcast':      'overcast.png'
  };
  const file = iconMap[desc] || 'cloudy.png';
  const tip = tooltip || desc;
  return `<img src="wxicons/PNG/${file}" alt="${desc}" title="${tip}" style="width:32px;height:32px;vertical-align:middle;">`;
}

/** Parse timeseries response into an object keyed by series name */
function parseTimeseries(data) {
  const result = {};
  for (const series of data) {
    const name = series.SeriesName.toLowerCase();
    result[name] = series.DataSeries.map(pt => ({
      time: Number(pt.DataName),
      value: pt.DataValue
    }));
  }
  return result;
}

/** Merge multiple timeseries into rows by timestamp */
function mergeTimeseries(parsed) {
  const timeMap = {};
  for (const [name, points] of Object.entries(parsed)) {
    for (const pt of points) {
      if (!timeMap[pt.time]) timeMap[pt.time] = { time: pt.time };
      timeMap[pt.time][name] = pt.value;
    }
  }
  return Object.values(timeMap).sort((a, b) => b.time - a.time);
}
