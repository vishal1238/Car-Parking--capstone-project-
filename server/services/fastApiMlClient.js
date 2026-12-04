const ML_API_URL = process.env.ML_API_URL || "http://127.0.0.1:8000";
const DEFAULT_TIMEOUT_MS = 5000;

async function fetchJson(path, options = {}) {
  const url = `${ML_API_URL}${path}`;
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(data?.detail || `ML service error (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function getMlHealth() {
  return fetchJson("/health");
}

export function predictWithFastApi(payload) {
  return fetchJson("/predict", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getFastApiHeatmap() {
  return fetchJson("/heatmap");
}

export function getFastApiPeakHours() {
  return fetchJson("/peak-hours");
}

export function getFastApiModelInfo() {
  return fetchJson("/model-info");
}

export function predictFutureWithFastApi(payload) {
  return fetchJson("/predict-future", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}

export function getFastApiPredictedWeekHeatmap(payload) {
  return fetchJson("/predict-heatmap-week", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
