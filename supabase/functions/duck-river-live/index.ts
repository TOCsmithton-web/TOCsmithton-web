import { fetchPortalRiver } from "./river.mjs";

const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "https://tocsmithton-web.github.io",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Cache-Control": "no-store",
  "Vary": "Origin"
};
let cached: { updated: string } | null = null;
let pending: Promise<any> | null = null;

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (request.method !== "GET") return new Response(JSON.stringify({ error: "Use GET" }), { status: 405, headers: { ...headers, Allow: "GET, OPTIONS" } });
  try {
    // Coalesce visitors within a minute; the observation's own timestamp is
    // always preserved, so a successful request cannot make old telemetry fresh.
    if (!cached || Date.now() - Date.parse(cached.updated) >= 60000) {
      if (!pending) pending = fetchPortalRiver().finally(() => { pending = null; });
      cached = await pending;
    }
    return new Response(JSON.stringify(cached), { headers });
  } catch (error) {
    console.error("Duck River live refresh:", error instanceof Error ? error.message : String(error));
    return new Response(JSON.stringify({ error: "NRE live river refresh unavailable" }), { status: 503, headers });
  }
});
