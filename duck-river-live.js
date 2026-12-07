/* Fetch the newest verified NRE observation independently of Pages rebuilds. */
(function (root) {
  "use strict";
  var endpoint = "https://gyzxsugnlobxlvqjevhh.supabase.co/functions/v1/duck-river-live";
  // Browser-safe legacy anon JWT, needed by the Edge gateway's JWT verifier.
  var publicToken = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imd5enhzdWdubG9ieGx2cWpldmhoIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTA4NDk3MzksImV4cCI6MjEwNjQyNTczOX0.2wOxRlxuPBuIFmP3E6CXnlsJkKQd33l0w-4xh91LNSQ";
  function valid(data, now) {
    return !!data && data.station_no === "14214" && typeof data.flow === "number" && Number.isFinite(data.flow) && data.flow >= 0 && data.flow < 100000 && Number.isFinite(Date.parse(data.timestamp)) && Date.parse(data.timestamp) <= now + 5 * 60000;
  }
  function fresh(data, now) {
    return valid(data, now) && now - Date.parse(data.timestamp) <= 90 * 60000;
  }
  function closure(data, openedAt, now, limit) {
    now = now === undefined ? Date.now() : now;
    limit = limit === undefined ? 5 : limit;
    var result = { known: valid(data, now), blocked: true, firstBreachAt: 0, lastBreachAt: 0, clearFrom: 0, flow: null };
    if (!result.known) return result;
    var breaches = [], clear = [];
    function point(timestamp, flow) {
      var at = Date.parse(timestamp);
      if (!Number.isFinite(at) || at > now || typeof flow !== "number" || !Number.isFinite(flow)) return;
      (flow >= limit ? breaches : clear).push({ at: at, flow: flow });
    }
    (data.history || []).forEach(function (reading) { point(reading.timestamp, reading.flow); });
    point(data.timestamp, data.flow);
    (data.threshold_events || []).forEach(function (event) {
      var at = Date.parse(event.timestamp);
      if (!Number.isFinite(at) || at > now) return;
      if (event.type === "over") breaches.push({ at: at, flow: event.flow });
      if (event.type === "under") clear.push({ at: at, flow: event.flow });
    });
    breaches.sort(function (a, b) { return a.at - b.at; });
    if (breaches.length) {
      var latest = breaches[breaches.length - 1];
      result.lastBreachAt = latest.at; result.flow = latest.flow;
      var opening = typeof openedAt === "number" ? openedAt : Date.parse(openedAt);
      var sinceOpening = breaches.filter(function (reading) { return !Number.isFinite(opening) || reading.at >= opening; });
      result.firstBreachAt = (sinceOpening[0] || breaches[0]).at;
      clear.sort(function (a, b) { return a.at - b.at; });
      var recovered = clear.find(function (reading) { return reading.at > latest.at; });
      result.clearFrom = recovered ? recovered.at : 0;
      // A falling flow and a recently fetched OLD opening SMS cannot reopen a
      // closure. Only an official opening effective AFTER the breach clears it.
      result.blocked = data.flow >= limit || !Number.isFinite(opening) || opening <= latest.at;
    } else result.blocked = data.flow >= limit;
    return result;
  }
  function reopeningTimeCurrent(value, boundary, clearFrom, now) {
    var at = Date.parse(value);
    now = now === undefined ? Date.now() : now;
    return Number.isFinite(at) && at <= now && (!boundary || at > boundary) && (!clearFrom || at >= clearFrom);
  }
  function reopeningRecordCurrent(row, boundary, clearFrom, now) {
    if (!row) return false;
    if (!boundary) return true;
    var meta = {};
    try { meta = JSON.parse(row.notes || "{}"); } catch (e) {}
    return Date.parse(row.created_at) > boundary && reopeningTimeCurrent(meta.salinityTime || row.test_date, boundary, clearFrom, now);
  }
  function choose(readings, now) {
    var candidates = readings.filter(function (data) { return valid(data, now); });
    candidates.sort(function (a, b) { return Date.parse(b.timestamp) - Date.parse(a.timestamp) || (Date.parse(b.updated) || 0) - (Date.parse(a.updated) || 0); });
    if (!candidates.length) return null;
    var selected = Object.assign({}, candidates[0]), events = new Map();
    candidates.slice().reverse().forEach(function (data) {
      (data.threshold_events || []).forEach(function (event) {
        if (event && ["over", "under"].includes(event.type) && Number.isFinite(Date.parse(event.timestamp))) events.set(event.type + ":" + Date.parse(event.timestamp), event);
      });
    });
    selected.threshold_events = Array.from(events.values()).sort(function (a, b) { return Date.parse(a.timestamp) - Date.parse(b.timestamp); }).slice(-100);
    return selected;
  }
  async function get(url, live) {
    var controller = new AbortController(), timer = setTimeout(function () { controller.abort(); }, live ? 23000 : 8000);
    try {
      var response = await fetch(url, { cache: "no-store", signal: controller.signal, headers: live ? { Authorization: "Bearer " + publicToken, apikey: publicToken } : {} });
      if (!response.ok) throw new Error("River refresh HTTP " + response.status);
      return await response.json();
    } finally { clearTimeout(timer); }
  }
  async function read(previous) {
    var stamp = Date.now();
    var results = await Promise.allSettled([
      get("./river.json?ts=" + stamp, false),
      get("https://raw.githubusercontent.com/TOCsmithton-web/TOCsmithton-web/main/river.json?ts=" + stamp, false),
      get(endpoint, true)
    ]);
    var selected = choose([previous].concat(results.filter(function (x) { return x.status === "fulfilled"; }).map(function (x) { return x.value; })), Date.now());
    if (!selected) throw new Error("No verified NRE river reading is available");
    return selected;
  }
  root.TOCDuckRiver = { read: read, choose: choose, fresh: fresh, closure: closure, reopeningTimeCurrent: reopeningTimeCurrent, reopeningRecordCurrent: reopeningRecordCurrent };
})(typeof window === "undefined" ? globalThis : window);
