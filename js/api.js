// Port Douglas Weather — API client for gustfront.ai

const API_BASE = 'https://api.gustfront.ai/weather/v1';
const API_KEY = 'xuxQxbgMfw7fAvmrZTxxO6FG9LsWeckp4S98zPJq';
const LOCATION = 'Port Douglas';
const TZ_OFFSET = 10; // AEST

async function fetchJSON(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

/** Fetch current conditions */
async function fetchCurrent() {
  const params = new URLSearchParams({
    key: API_KEY,
    location: LOCATION,
    tzOffset: TZ_OFFSET,
    units: 'metric'
  });
  return fetchJSON(`${API_BASE}/current?${params}`);
}

/** Fetch today's daily summary (or a date range if startTime/endTime provided) */
async function fetchDailySummary(startTime, endTime) {
  const params = new URLSearchParams({
    key: API_KEY,
    location: LOCATION,
    units: 'metric'
  });
  if (startTime != null) params.set('startTime', startTime);
  if (endTime != null) params.set('endTime', endTime);
  return fetchJSON(`${API_BASE}/current-daily?${params}`);
}

/** Fetch timeseries data for charts/tables */
async function fetchTimeseries(dataTypes, startTime, endTime, resolutionMins = 5) {
  const params = new URLSearchParams({
    key: API_KEY,
    location: LOCATION,
    startTime: startTime,
    endTime: endTime,
    tzOffset: TZ_OFFSET,
    units: 'metric',
    dataType: dataTypes.join(','),
    resolutionMins: resolutionMins,
    adjustForLocalPeriod: 1
  });
  return fetchJSON(`${API_BASE}/timeseries?${params}`);
}
