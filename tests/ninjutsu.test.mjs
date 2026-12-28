// Combos ninjutsu, avec un faux modèle : node --test tests/ninjutsu.test.mjs
import test from "node:test";
import assert from "node:assert/strict";

const LABELS = ["Idle", "Snake", "Ram", "Boar", "Ox", "Dog"];
const DIM = 126, CODE = 8 * 3;   // le signe est codé dans le x du point 8

// logit_k = 2k·x − k² → maximal quand x = k
const weights = LABELS.flatMap((_, k) => Array.from({ length: DIM }, (_, i) => (i === CODE ? 2 * k : 0)));
const bin = new Float32Array([
  ...Array(DIM).fill(0), ...Array(DIM).fill(1), ...weights, ...LABELS.map((_, k) => -k * k),
]).buffer;

let offline = false;
globalThis.fetch = async () => {
  if (offline) throw new Error("offline");
  return { json: async () => ({ labels: LABELS, dim: DIM, layers: [LABELS.length] }), arrayBuffer: async () => bin };
};

let texts = [];
const stub = () => new Proxy(function () {}, {
  get: (_, k) => (k === "fillText" ? (s) => texts.push(s) : k === Symbol.toPrimitive ? () => 0 : stub()),
  set: () => true,
  apply: () => stub(),
});
globalThis.document = { createElement: stub };

const { default: ninjutsu } = await import("../web/effects/ninjutsu.js");

const hand = (sign) => {
  const lm = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 }));
  lm[9] = { x: 0, y: -1, z: 0 };
  lm[8] = { x: LABELS.indexOf(sign), y: 0, z: 0 };
  const px = lm.map(() => ({ x: 320, y: 240 }));
  px[9] = { x: 320, y: 200 };
  return { lm, px };
};

async function start() {
  const fx = ninjutsu.create({ W: 640, H: 480, setStatus() {} });
  await fx.ready;
  let now = 10000;
  // montre un signe (null = aucune main) pendant `sec` ; renvoie tous les textes affichés, puis ceux de la fin
  return (sign, sec = 0.8) => {
    for (let i = 0; i < sec * 30; i++) {
      now += 1000 / 30;
      texts = [];
      fx.frame({ ctx: stub(), source: {}, W: 640, H: 480, u: 1, now, hands: sign ? [hand(sign)] : [], seg: null, face: null });
    }
    return texts.join(" | ");
  };
}

test("échec de chargement du modèle : la création suivante réessaie", async () => {
  offline = true;
  const error = console.error;
  console.error = () => {};
  await start();
  console.error = error;
  offline = false;
  assert.match((await start())("Ram"), /Ram/);
});

for (const [name, sign, sec] of [["Idle court", "Idle", 2], ["Idle long", "Idle", 10], ["mains hors champ", null, 2]]) {
  test(`après Doton (fini par Ram) puis ${name}, Ram relance un combo`, async () => {
    const show = await start();
    for (const s of ["Dog", "Boar", "Ram"]) show(s);
    show(sign, sec);
    show("Ram");
    assert.match(show("Boar"), /Ram → Boar/);
  });
}

test("un Idle parasite en plein combo ne double pas le signe", async () => {
  const show = await start();
  show("Ram"); show("Idle", 0.3); show("Ram");
  assert.match(show("Boar"), /(^|\| )Ram → Boar/);
});

test("sans mains : plus de signe affiché, le combo expire", async () => {
  const show = await start();
  show("Snake");
  assert.doesNotMatch(show(null, 1), /%/);
  assert.equal(show(null, 7), "");
});
