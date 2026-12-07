export const STATION = "14214";
export const LIMIT = 5;
export const MAX_AGE_MS = 90 * 60000;
export const PORTAL_EXPORT = "https://portal.wrt.tas.gov.au/Export/BulkExport";

function csvRow(line) {
  const fields = []; let field = "", quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { field += '"'; i++; }
      else quoted = !quoted;
    } else if (c === "," && !quoted) { fields.push(field.trim()); field = ""; }
    else field += c;
  }
  fields.push(field.trim()); return fields;
}

export function parsePortalExport(text, now = Date.now()) {
  const lines = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const start = lines.findIndex(line => /^"?Timestamp \(/.test(line));
  const metadata = lines.slice(0, start).join("\n");
  if (start < 0 || !/(?:^|[,\s"])14214-1(?:[,\s"]|$)/m.test(metadata) || !metadata.includes("Discharge.1")) {
    throw new Error("NRE export is not Scotchtown station 14214 Discharge.1");
  }
  const header = csvRow(lines[start]);
  const offset = header[0].match(/UTC([+-]\d{2}:\d{2})/);
  if (!offset || !/^Value \(m(?:\^3|³)\/s\)$/.test(header[1] || "")) {
    throw new Error("NRE export has unknown timezone or discharge units");
  }
  const points = new Map();
  for (const line of lines.slice(start + 1)) {
    const row = csvRow(line);
    if (!row[0] || !row[1]) continue;
    let stamp = row[0].replace(" ", "T");
    if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(stamp)) continue;
    // AQUARIUS exports use the header's fixed offset (UTC+10), even during
    // Tasmanian daylight saving. Never attach Australia/Hobart to a naive row.
    if (!/(?:Z|[+-]\d{2}:\d{2})$/.test(stamp)) stamp += offset[1];
    const ms = Date.parse(stamp), flow = Number(row[1]);
    if (!Number.isFinite(ms) || ms > now + 5 * 60000 || !Number.isFinite(flow) || flow < 0 || flow >= 100000) continue;
    // Keep the source precision: rounding 4.99969 to 5 changes the alert state.
    points.set(ms, { timestamp: new Date(ms).toISOString(), flow, ml_day: Math.round(flow * 86.4 * 1000) / 1000 });
  }
  const result = [...points.values()].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
  if (!result.length) throw new Error("NRE export contains no valid discharge readings");
  return result;
}

export function buildRiverPayload(points, previous = {}, now = Date.now()) {
  const latest = points.at(-1), before = points.at(-2);
  if (!latest) throw new Error("No NRE readings available");
  const events = new Map();
  for (const event of previous.threshold_events || []) {
    if (["over", "under"].includes(event.type) && Number.isFinite(Date.parse(event.timestamp))) {
      events.set(event.type + ":" + Date.parse(event.timestamp), event);
    }
  }
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    const type = a.flow < LIMIT && b.flow >= LIMIT ? "over" : a.flow >= LIMIT && b.flow < LIMIT ? "under" : null;
    if (type) events.set(type + ":" + Date.parse(b.timestamp), { type, timestamp: b.timestamp, flow: b.flow, limit: LIMIT });
  }
  return {
    station: "Duck River US Scotchtown Road Bridge", station_no: STATION,
    flow: latest.flow, ml_day: latest.ml_day, timestamp: latest.timestamp,
    updated: new Date(now).toISOString(), limit: LIMIT,
    stale: now - Date.parse(latest.timestamp) > MAX_AGE_MS,
    previous_flow: before?.flow ?? null,
    change_pct: before?.flow ? Math.round((latest.flow - before.flow) / before.flow * 1000) / 10 : null,
    threshold_events: [...events.values()].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp)).slice(-100),
    history: points.filter(point => Date.parse(point.timestamp) >= now - 3 * 86400000),
    source: "NRE Tasmania Water Information Portal — station 14214 Discharge.1 export",
    source_url: PORTAL_EXPORT
  };
}

export async function fetchPortalRiver(previous = {}, fetchImpl = fetch) {
  const query = new URLSearchParams({
    Calendar: "CALENDARYEAR", Interval: "PointsAsRecorded", Step: "1", ExportFormat: "csv",
    TimeAligned: "True", RoundData: "False", DateRange: "Days7",
    "Datasets[0].DatasetName": "Discharge.1@14214-1",
    IncludeGradeCodes: "True", IncludeApprovalLevels: "True", IncludeQualifiers: "True", IncludeInterpolationTypes: "True"
  });
  const response = await fetchImpl(PORTAL_EXPORT + "?" + query, {
    headers: { "User-Agent": "TOC-Smithton-River/2.0", Accept: "text/csv,text/plain,*/*" },
    cache: "no-store", signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error("NRE export returned HTTP " + response.status);
  const text = await response.text(), now = Date.now();
  return buildRiverPayload(parsePortalExport(text, now), previous, now);
}
