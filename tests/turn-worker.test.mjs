// Worker du relais TURN : node --test tests/turn-worker.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import worker from "../turn-worker/index.js";

const SITE = "https://destynyle.github.io";
const call = (origin, { allowed = true, status = 201, method = "GET" } = {}) => {
  globalThis.fetch = async () => new Response(JSON.stringify({ iceServers: [{ urls: ["turn:x"] }] }), { status });
  return worker.fetch(new Request("https://w.dev/", { method, headers: origin ? { Origin: origin } : {} }),
    { LIMITER: { limit: async () => ({ success: allowed }) }, TURN_KEY_ID: "id", TURN_KEY_API_TOKEN: "secret-token" });
};

test("le site reçoit des accès, sans la clé", async () => {
  const res = await call(SITE), body = await res.text();
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("Access-Control-Allow-Origin"), SITE);
  assert.deepEqual(JSON.parse(body), { iceServers: [{ urls: ["turn:x"] }] });
  assert.doesNotMatch(body, /secret-token/);
});

test("refus : autre site, sans origine, trop de demandes, mauvaise méthode, panne", async () => {
  console.error = () => {};
  assert.equal((await call("https://evil.example")).status, 403);
  assert.equal((await call(null)).status, 403);
  assert.equal((await call(SITE, { allowed: false })).status, 429);
  assert.equal((await call(SITE, { method: "POST" })).status, 405);
  assert.equal((await call(SITE, { status: 401 })).status, 502);
});
