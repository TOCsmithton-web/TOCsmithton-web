import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";
import { parsePortalExport, buildRiverPayload, fetchPortalRiver } from "../supabase/functions/duck-river-live/river.mjs";

const now = Date.parse("2026-12-07T19:15:00Z"); // 06:15 Tasmania, 8 December.
function csv(rows, offset = "+10:00", station = "14214-1", units = "m^3/s") {
  return '#Bulk Export - Points as recorded,,,,\n"Example disclaimer\nwith a newline",,,,\n,' + station + ',,,\n,DUCK RIVER US SCOTCHTOWN ROAD BRIDGE,,,\n,Discharge.1,,,\nTimestamp (UTC' + offset + '),Value (' + units + '),Grade Code,Qualifiers,Interpolation Type\n' + rows.join("\n");
}

test("NRE UTC+10 header is honoured during Tasmania daylight saving", () => {
  const points = parsePortalExport(csv(["2026-12-08 05:00:00,4.999692307692308,1,,1"]), now);
  assert.equal(points[0].timestamp, "2026-12-07T19:00:00.000Z");
  assert.equal(new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Hobart", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(points[0].timestamp)), "06:00");
  assert.ok(points[0].flow < 5);
  assert.equal(points[0].ml_day, 431.973);
});

test("explicit timestamps and the export's winter offset are supported", () => {
  const points = parsePortalExport(csv(["2026-07-08T05:00:00+10:00,1.25,1,,1"], "+10:00"), now);
  assert.equal(points[0].timestamp, "2026-07-07T19:00:00.000Z");
});

test("wrong station, wrong units, HTML and unknown timezone are rejected", () => {
  const rows = ["2026-12-08 05:00:00,5,1,,1"];
  assert.throws(() => parsePortalExport(csv(rows, "+10:00", "14200-1"), now), /station/);
  assert.throws(() => parsePortalExport(csv(rows, "+10:00", "14214-1", "ML\/day"), now), /units/);
  assert.throws(() => parsePortalExport("<html>Portal unavailable</html>", now), /station/);
  assert.throws(() => parsePortalExport(csv(rows).replace("UTC+10:00", "local"), now), /timezone/);
});

test("blank, negative, invalid and future values never become zero readings", () => {
  const points = parsePortalExport(csv([
    "2026-12-08 04:00:00,,1,,1", "2026-12-08 04:15:00,NaN,1,,1",
    "2026-12-08 04:30:00,-1,1,,1", "2026-12-08 04:45:00,Infinity,1,,1",
    "2026-12-09 05:00:00,1,1,,1", "2026-12-08 05:00:00,0,1,,1"
  ]), now);
  assert.equal(points.length, 1); assert.equal(points[0].flow, 0);
});

test("every recorded point is retained, sorted and deduplicated for the three-day graph", () => {
  const points = parsePortalExport(csv([
    "2026-12-08 05:00:00,5.1,1,,1", "2026-12-04 04:30:00,2,1,,1",
    "2026-12-08 04:30:00,4.9,1,,1", "2026-12-08 04:45:00,5.0,1,,1",
    "2026-12-08 05:00:00,5.1,1,,1"
  ]), now);
  const payload = buildRiverPayload(points, {}, now);
  assert.equal(payload.history.length, 3);
  assert.deepEqual(payload.history.map(p => p.flow), [4.9, 5, 5.1]);
  assert.equal(payload.flow, 5.1);
});

test("a reading at exactly 5 triggers, and unrounded readings below 5 clear the limit", () => {
  const points = parsePortalExport(csv([
    "2026-12-08 04:00:00,4.9,1,,1", "2026-12-08 04:15:00,5,1,,1",
    "2026-12-08 04:30:00,5.1,1,,1", "2026-12-08 04:45:00,5,1,,1",
    "2026-12-08 05:00:00,4.999692307692308,1,,1"
  ]), now);
  const payload = buildRiverPayload(points, {}, now);
  assert.deepEqual(payload.threshold_events.map(p => p.type), ["over", "under"]);
  assert.equal(payload.threshold_events[0].timestamp, "2026-12-07T18:15:00.000Z");
  assert.equal(payload.threshold_events[1].timestamp, "2026-12-07T19:00:00.000Z");
  assert.ok(payload.flow < 5);
});

test("historical crossings survive a later export; old telemetry stays stale even when checked now", () => {
  const points = parsePortalExport(csv(["2026-12-08 01:00:00,4,1,,1"]), now);
  const event = { type: "over", timestamp: "2026-10-01T08:00:00+10:00", flow: 5.08, limit: 5 };
  const payload = buildRiverPayload(points, { threshold_events: [event] }, now);
  assert.equal(payload.threshold_events.length, 1);
  assert.equal(payload.stale, true);
  assert.equal(payload.updated, new Date(now).toISOString());
});

test("portal failures are surfaced and never replaced by fabricated observations", async () => {
  await assert.rejects(fetchPortalRiver({}, async () => new Response("error", { status: 503 })), /503/);
  await assert.rejects(fetchPortalRiver({}, async () => new Response("<html>Error</html>")), /station/);
});

const clientSource = await readFile(new URL("../duck-river-live.js", import.meta.url), "utf8");
function client(fetchImpl) {
  const context = { fetch: fetchImpl, setTimeout, clearTimeout, AbortController, Date, console };
  vm.runInNewContext(clientSource, context);
  return context.TOCDuckRiver;
}
function observation(timestamp, flow = 4, updated = timestamp) {
  return { station_no: "14214", timestamp, updated, flow, history: [], threshold_events: [] };
}

test("browser chooses new portal telemetry over an old Pages snapshot and preserves crossings", () => {
  const api = client();
  const old = observation("2026-12-07T13:00:00Z", 4.719);
  old.threshold_events = [{ type: "over", timestamp: "2026-10-01T08:00:00+10:00" }];
  const live = observation("2026-12-07T19:00:00Z", 4.999692307692308);
  const result = api.choose([old, live], now);
  assert.equal(result.timestamp, live.timestamp);
  assert.equal(result.threshold_events.length, 1);
  assert.equal(api.fresh(result, now), true);
  assert.equal(api.fresh(old, now), false);
});

test("null, string, wrong-station and future payloads cannot replace the current reading", () => {
  const api = client(), valid = observation("2026-12-07T19:00:00Z");
  const bad = [null, { ...valid, flow: null }, { ...valid, flow: "9" }, { ...valid, station_no: "14200" }, { ...valid, timestamp: "2026-12-09T19:00:00Z" }];
  assert.equal(api.choose(bad, now), null);
  assert.equal(api.choose(bad.concat(valid), now).flow, 4);
});

test("river exceedance stays closed after falling below the limit until a later official opening", () => {
  const api=client();
  const data=observation("2026-12-07T19:00:00Z",4.999692307692308);
  data.history=[{timestamp:"2026-12-07T16:30:00Z",flow:5.004},{timestamp:"2026-12-07T18:45:00Z",flow:5.013},{timestamp:data.timestamp,flow:data.flow}];
  data.threshold_events=[{type:"over",timestamp:"2026-12-07T16:30:00Z",flow:5.004},{type:"under",timestamp:data.timestamp,flow:data.flow}];
  const oldOpening=Date.parse("2026-12-02T01:15:00Z");
  const result=api.closure(data,oldOpening,now);
  assert.equal(result.blocked,true);
  assert.equal(result.firstBreachAt,Date.parse("2026-12-07T16:30:00Z"));
  assert.equal(result.lastBreachAt,Date.parse("2026-12-07T18:45:00Z"));
  assert.equal(result.clearFrom,Date.parse(data.timestamp));
  assert.equal(api.closure(data,result.lastBreachAt,now).blocked,true);
  assert.equal(api.closure(data,Date.parse("2026-12-07T19:05:00Z"),now).blocked,false);
});

test("persisted over-limit events keep closure after telemetry history has rolled off", () => {
  const api=client(),data=observation("2026-12-07T19:00:00Z",4);
  data.threshold_events=[{type:"over",timestamp:"2026-12-02T05:00:00Z",flow:5.1}];
  assert.equal(api.closure(data,Date.parse("2026-12-01T05:00:00Z"),now).blocked,true);
  assert.equal(api.closure(null,now-1,now).blocked,true);
});

test("exactly 5 closes immediately and a later reading above 5 starts a new closure", () => {
  const api=client(),opening=Date.parse("2026-12-07T18:50:00Z");
  const data=observation("2026-12-07T19:00:00Z",5);
  assert.equal(api.closure(data,opening,now).blocked,true);
  data.flow=4.8;data.threshold_events=[{type:"over",timestamp:"2026-12-07T18:55:00Z",flow:5}];
  assert.equal(api.closure(data,opening,now).blocked,true);
});

test("previous or backdated T48 readings cannot be reused after the closure", () => {
  const api=client(),boundary=Date.parse("2026-12-07T18:45:00Z"),clear=Date.parse("2026-12-07T19:00:00Z");
  const row={created_at:"2026-12-07T19:10:00Z",notes:JSON.stringify({salinityTime:"2026-12-02T01:15:00Z"})};
  assert.equal(api.reopeningRecordCurrent(row,boundary,clear,now),false);
  row.notes=JSON.stringify({salinityTime:"2026-12-07T18:50:00Z"});
  assert.equal(api.reopeningRecordCurrent(row,boundary,clear,now),false);
  row.notes=JSON.stringify({salinityTime:"2026-12-07T19:05:00Z"});
  assert.equal(api.reopeningRecordCurrent(row,boundary,clear,now),true);
  assert.equal(api.reopeningTimeCurrent("2026-12-08T19:05:00Z",boundary,clear,now),false);
});

test("raw feed and previous reading keep working when the live service fails", async () => {
  const timestamp = new Date(Date.now() - 20 * 60000).toISOString();
  const previous = observation(timestamp, 4.8);
  const api = client(async url => {
    if (url.includes("raw.githubusercontent")) return new Response(JSON.stringify(previous));
    throw new Error("unavailable");
  });
  assert.equal((await api.read(null)).flow, 4.8);
  const offline = client(async () => { throw new Error("offline"); });
  assert.equal((await offline.read(previous)).timestamp, timestamp);
  await assert.rejects(offline.read(null), /No verified/);
});

const page = await readFile(new URL("../control-new.html", import.meta.url), "utf8");
function ui(payload) {
  const elements = new Map();
  function el(id) {
    if (!elements.has(id)) elements.set(id, { textContent: "", style: {}, querySelector: () => el(id + "-label") });
    return elements.get(id);
  }
  const context = {
    window: { TOCDuckRiver: { read: async () => payload, fresh: client().fresh } },
    currentBay: { river_flow_limit: 5 }, bayUsesRiver: () => true, el,
    updateBayBanner() {}, render() {}, renderRiverHistory() {}, renderRiverThresholdEvents() {},
    alertNow() {}, bayName: () => "Duck Bay", Date, isFinite, console
  };
  vm.runInNewContext(page.slice(page.indexOf("var lastRiverData="), page.indexOf("function init(){")), context);
  return { context, el };
}

test("stale low flow remains visible but cannot mark environmental controls as passing", async () => {
  const { context, el } = ui(observation(new Date(Date.now() - 6 * 3600000).toISOString(), 4.719));
  await context.riverFlow();
  assert.equal(el("riverFlow").textContent, "4.719");
  assert.equal(el("currentRiverFlowMetric-label").textContent, "Last available flow");
  assert.match(el("riverStatus").textContent, /waiting for an NRE update/);
  assert.equal(Number.isNaN(context.window.riverCurrentFlow), true);
  assert.equal(context.window.riverReadingFresh, false);
});

test("awaiting the first river fetch does not temporarily mark flow as passing", async () => {
  const { context } = ui(null);
  let finish;
  context.window.riverCurrentFlow = 0;
  context.window.TOCDuckRiver.read = () => new Promise(resolve => { finish = resolve; });
  const request = context.riverFlow();
  assert.equal(Number.isNaN(context.window.riverCurrentFlow), true);
  finish(observation(new Date(Date.now() - 5 * 60000).toISOString(), 4.8));
  await request;
  assert.equal(context.window.riverCurrentFlow, 4.8);
});

test("fresh near-limit readings use the measured value and display the correct side of 5", async () => {
  const { context, el } = ui(observation(new Date(Date.now() - 5 * 60000).toISOString(), 4.999692307692308));
  await context.riverFlow();
  assert.equal(el("riverFlow").textContent, "4.99969");
  assert.ok(context.window.riverCurrentFlow < 5);
  assert.match(el("riverStatus").textContent, /Within environmental control/);
});
