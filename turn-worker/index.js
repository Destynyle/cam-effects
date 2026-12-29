/*
 * Donne au Photobooth des accès temporaires au relais Cloudflare TURN.
 * La clé (secrets TURN_KEY_ID et TURN_KEY_API_TOKEN) ne quitte jamais ce Worker.
 */

const ORIGINS = ["https://destynyle.github.io", "http://localhost:8000"];
const TTL_S = 7200;   // durée de validité des accès

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!ORIGINS.includes(origin)) return new Response("Forbidden", { status: 403 });
    const headers = { "Access-Control-Allow-Origin": origin, "Vary": "Origin", "Cache-Control": "no-store" };
    if (request.method !== "GET") return new Response("Method not allowed", { status: 405, headers });

    const { success } = await env.LIMITER.limit({ key: request.headers.get("CF-Connecting-IP") ?? "" });
    if (!success) return new Response("Too many requests", { status: 429, headers });

    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${env.TURN_KEY_API_TOKEN}`, "Content-Type": "application/json" },
      body: JSON.stringify({ ttl: TTL_S }),
    });
    if (!res.ok) {
      console.error("TURN", res.status, await res.text());
      return new Response("TURN unavailable", { status: 502, headers });
    }
    const { iceServers } = await res.json();
    return Response.json({ iceServers }, { headers });
  },
};
