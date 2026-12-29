/*
 * Connexion directe entre le Photobooth (photobooth_share.js) et le téléphone (photo.html)
 * ─────────────────────────────────────────────────────────────────────────────────────
 * PeerJS met les deux appareils en relation. Si le réseau bloque le direct, le flux
 * (chiffré de bout en bout) passe par le relais Cloudflare, dont les accès temporaires
 * sont donnés par turn-worker/.
 */

const PEER_URL = "https://cdn.jsdelivr.net/npm/peerjs@1.5.5/+esm";
const ICE_URL  = "https://cam-effects-turn.tytyphotobooth.workers.dev";   // turn-worker/
const ICE_MS   = 5000;

async function iceServers() {
  try {
    const res = await fetch(ICE_URL, { signal: AbortSignal.timeout(ICE_MS) });
    if (!res.ok) throw new Error(`relais : HTTP ${res.status}`);
    const { iceServers } = await res.json();
    // le port 53 est bloqué par les navigateurs : il ne ferait que ralentir la connexion
    return iceServers.map((s) => ({ ...s, urls: [s.urls].flat().filter((u) => !/:53(\?|$)/.test(u)) }));
  } catch (e) {
    console.error(e);   // sans relais, le direct marche encore sur la plupart des Wi-Fi
    return [{ urls: "stun:stun.cloudflare.com:3478" }];
  }
}

export async function createPeer(id) {
  const [{ Peer }, servers] = await Promise.all([import(PEER_URL), iceServers()]);
  const options = { config: { iceServers: servers } };
  return id ? new Peer(id, options) : new Peer(options);
}
