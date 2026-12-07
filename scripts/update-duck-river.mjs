import { readFile, writeFile } from "node:fs/promises";
import { fetchPortalRiver } from "../supabase/functions/duck-river-live/river.mjs";

let previous = {};
try { previous = JSON.parse(await readFile("river.json", "utf8")); } catch {}
const data = await fetchPortalRiver(previous);
await writeFile("river.json", JSON.stringify(data) + "\n");
await writeFile("river-data.js", "window.TOC_RIVER_DATA=" + JSON.stringify(data) + ";\n");
console.log("Verified Scotchtown reading:", data.flow, "m³/s at", data.timestamp, "with", data.history.length, "recorded points");
