/*
 * Memes chat — expressions du visage + gestes → image de chat
 * ────────────────────────────────────────────────────────────
 * Visage : blendshapes MediaPipe (52 scores 0-1 : jawOpen, mouthSmileLeft…).
 * Mains  : doigts tendus / pliés, position par rapport au visage.
 * Les règles sont testées dans l'ordre de MEMES : la première vraie gagne.
 * Seuls les états qui ont une image dans web/cats/cats.json sont actifs ;
 * aucun état actif → panneau vide.
 */

import { sans, mono, circle, drawHandSkeleton, drawFaceSkeleton } from "./common.js";
import { createCatPanel } from "../cats.js";
import { FACE_CONTOURS } from "../mediapipe.js";

// ── Seuils (à régler en live avec le bouton "debug") ─────────────────────────
const T = {
  scream: 0.55,        // jawOpen
  shockedJaw: 0.25,    // jawOpen + sourcils levés
  browsUp: 0.45,       // browInnerUp / browOuterUp
  browsDown: 0.45,     // browDown
  smile: 0.55,         // mouthSmile (moyenne G/D)
  laughJaw: 0.25,      // sourire + bouche ouverte
  frown: 0.35,         // mouthFrown
  pucker: 0.6,         // mouthPucker (bisou)
  puff: 0.45,          // cheekPuff
  blink: 0.55,         // eyeBlink : œil fermé
  open: 0.3,           // eyeBlink : œil ouvert (clin d'œil)
  sideEye: 0.55,       // eyeLookIn / eyeLookOut
  tiltDeg: 18,         // inclinaison de la tête
  yaw: 0.12,           // tête tournée sur le côté (décalage du nez / écart des yeux)
  sneer: 0.35,         // noseSneer (nez plissé, dégoût)
  upperLip: 0.45,      // mouthUpperUp (lèvre du haut relevée)
  press: 0.45,         // mouthPress / mouthRollLower (lèvres pincées)
  chadBrows: 0.3,      // gigachad : browDown (sourcils froncés)
  closed: 0.2,         // jawOpen max : bouche fermée
  sleepMs: 700,        // yeux fermés depuis …
  gesture: 0.6,        // score minimum du modèle de gestes
  vSpread: 1.6,        // V : écart des bouts index/majeur > 1,6 × écart des jointures → peace (sinon collés → yo)
};
const CALIB_FRAMES = 50;   // ~2 s de visage neutre pour la référence
const CALIB_KEY = "cat_memes.neutral";
const STABLE_FRAMES = 4;   // un état doit gagner N images de suite pour s'afficher
const FACE_MEMORY_MS = 500; // le visage masqué par une main reste connu un instant
const PAIR_MEMORY_MS = 400; // mains jointes : une main peut disparaître derrière l'autre
const LOW_Y = 0.85;         // main dont la paume est sous 85 % de la hauteur → ignorée (bureau, clavier)
const IDLE_MS = 1500;       // main sans geste immobile depuis … → ignorée
const IDLE_MOVE = 0.25;     // « immobile » = bouge de moins de 0,25 paume
const OWN_HAND_X = 2.5;     // main de la personne suivie : à moins de 2,5 largeurs de visage

// plusieurs personnes : chaque main va au visage le plus proche ; on garde les
// 2 mains les plus proches du visage suivi (sans visage : les 2 plus proches du centre)
function ownHands(hands, face, W, H) {
  const ref = face ? { x: face.cx, y: face.mouth.y } : { x: W / 2, y: H / 2 };
  const others = face?.others ?? [];
  const candidates = face
    ? hands.filter((h) => Math.abs(h.center.x - face.cx) < face.w * OWN_HAND_X &&
                          others.every((o) => dist(h.center, ref) < dist(h.center, o)))
    : hands;
  return candidates
    .map((h) => ({ h, d: dist(h.center, ref) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 2)
    .map(({ h }) => h);
}

// ── Géométrie ────────────────────────────────────────────────────────────────
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const avg = (pts) => ({ x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length });

function handInfo({ px, gesture }) {
  const palm = dist(px[0], px[9]) || 1;
  const center = avg([0, 5, 9, 13, 17].map((i) => px[i]));
  // doigt tendu : bout plus loin du poignet que l'articulation du milieu
  const ext = (tip, pip) => dist(px[0], px[tip]) > dist(px[0], px[pip]) * 1.12;
  const thumb = dist(px[4], px[5]) > palm * 0.55 &&
                dist(px[2], px[4]) > 0.8 * (dist(px[2], px[3]) + dist(px[3], px[4]));
  const fingers = [thumb, ext(8, 6), ext(12, 10), ext(16, 14), ext(20, 18)];
  const others = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20].map((i) => px[i].y);
  return {
    px, palm, center, fingers,
    gesture: gesture && gesture.score > T.gesture ? gesture.name : gesture ? "None" : undefined,
    count: fingers.filter(Boolean).length,
    thumbUp:   thumb && px[4].y < Math.min(...others) - palm * 0.15,
    thumbDown: thumb && px[4].y > Math.max(...others) + palm * 0.15,
  };
}

// base = visage neutre calibré { blend, yaw, roll } : les scores deviennent
// relatifs à ta tête au repos (0 = comme au neutre, 1 = au maximum)
function faceInfo(face, base = null) {
  const { px } = face;
  let b = face.blend;
  if (base) {
    b = {};
    for (const [k, v] of Object.entries(face.blend)) {
      const b0 = Math.min(base.blend[k] ?? 0, 0.9);
      b[k] = Math.max(0, (v - b0) / (1 - b0));
    }
  }
  const xs = px.map((p) => p.x), ys = px.map((p) => p.y);
  const box = { x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  const eyeR = px[33], eyeL = px[263];
  return {
    ...face,
    box,
    w: box.x1 - box.x0,
    h: box.y1 - box.y0,
    cx: (box.x0 + box.x1) / 2,
    eyeY: (eyeR.y + eyeL.y) / 2,
    mouth: avg([px[13], px[14]]),
    chin: px[152],
    roll: Math.atan2(eyeL.y - eyeR.y, eyeL.x - eyeR.x) * 180 / Math.PI - (base?.roll ?? 0),
    // 0 = face caméra ; le nez se décale vers le côté où la tête tourne
    yaw: (px[1].x - (eyeR.x + eyeL.x) / 2) / (dist(eyeR, eyeL) || 1) - (base?.yaw ?? 0),
    b: new Proxy(b, { get: (o, k) => o[k] ?? 0 }),
  };
}

const pair = (b, name) => (b[`${name}Left`] + b[`${name}Right`]) / 2;

// geste reconnu par le modèle ; sans modèle (h.gesture undefined) → règle géométrique
const gest = (h, name, fallback) => (h.gesture !== undefined ? h.gesture === name : fallback(h));

// index + majeur levés, annulaire + auriculaire repliés ; spread = doigts écartés
const twoFingers = (h) => gest(h, "Victory", () => false) ||
  (h.fingers[1] && h.fingers[2] && !h.fingers[3] && !h.fingers[4]);
const fingersSpread = (h) => dist(h.px[8], h.px[12]) > dist(h.px[5], h.px[9]) * T.vSpread;

// ── États (ordre = priorité) ─────────────────────────────────────────────────
// test(c) : c = { face, hands, now, eyesClosedSince }
const MEMES = [
  // deux mains jointes, doigts vers le haut
  { id: "pray",       label: "Pitié",             test: ({ hands }) => hands.length === 2 && (() => {
      const [a, b] = hands, palm = (a.palm + b.palm) / 2;
      return dist(a.center, b.center) < palm * 1.8 && dist(a.px[12], b.px[12]) < palm * 1.2 &&
             a.px[12].y < a.px[0].y && b.px[12].y < b.px[0].y;
    })() },

  // mains + visage
  { id: "facepalm",   label: "Facepalm",          test: ({ face, hands }) => face && hands.some((h) =>
      Math.abs(h.center.x - face.cx) < face.w * 0.5 && Math.abs(h.center.y - face.eyeY) < face.h * 0.3) },
  { id: "hands_head", label: "Mains sur la tête", test: ({ face, hands }) => face && hands.length === 2 && hands.every((h) =>
      h.center.y < face.eyeY - face.h * 0.25 && Math.abs(h.center.x - face.cx) < face.w * 1.4) },
  { id: "oops",       label: "Main sur la bouche", test: ({ face, hands }) => face && hands.some((h) =>
      dist(h.center, face.mouth) < face.w * 0.45 || [8, 12].some((i) => dist(h.px[i], face.mouth) < face.w * 0.2)) },
  { id: "thinking",   label: "Réflexion",         test: ({ face, hands }) => face && hands.some((h) =>
      [4, 8].some((i) => dist(h.px[i], face.chin) < face.w * 0.3) && h.center.y > face.mouth.y) },
  { id: "hands_up",   label: "Youpi",             test: ({ face, hands }) => face && hands.length === 2 && hands.every((h) =>
      h.center.y < face.box.y0 && h.count >= 4) },

  // gestes seuls
  // 🤙 pouce + auriculaire (avant pouce levé / love : le modèle peut les confondre)
  { id: "phone",       label: "Appelle-moi", test: ({ hands }) => hands.some((h) =>
      h.fingers[0] && h.fingers[4] && !h.fingers[1] && !h.fingers[2] && !h.fingers[3]) },
  { id: "thumbs_up",   label: "Pouce levé",  test: ({ hands }) => hands.some((h) =>
      gest(h, "Thumb_Up", (h) => h.thumbUp && h.count === 1)) },
  { id: "thumbs_down", label: "Pouce baissé", test: ({ hands }) => hands.some((h) =>
      gest(h, "Thumb_Down", (h) => h.thumbDown && h.count === 1)) },
  // majeur seul levé (le modèle de gestes n'a pas cette classe → géométrie)
  { id: "middle_finger", label: "Doigt",     test: ({ hands }) => hands.some((h) =>
      h.fingers[2] && !h.fingers[1] && !h.fingers[3] && !h.fingers[4]) },
  { id: "pointing",    label: "Akshually",   test: ({ hands }) => hands.some((h) =>
      gest(h, "Pointing_Up", (h) => h.fingers[1] && !h.fingers[2] && !h.fingers[3] && !h.fingers[4] && h.px[8].y < h.px[5].y - h.palm * 0.5)) },
  { id: "peace",       label: "Peace",       test: ({ hands }) => hands.some((h) => twoFingers(h) && fingersSpread(h)) },
  { id: "yo",          label: "Yo man",      test: ({ hands }) => hands.some((h) => twoFingers(h) && !fingersSpread(h)) },
  { id: "love",        label: "Love",        test: ({ hands }) => hands.some((h) => h.gesture === "ILoveYou") },
  { id: "fist",        label: "Poing",       test: ({ hands }) => hands.some((h) => h.gesture === "Closed_Fist") },
  { id: "hi",          label: "Coucou",      test: ({ hands }) => hands.some((h) =>
      gest(h, "Open_Palm", (h) => h.count === 5)) },

  // ── visage seul (seulement quand aucune main n'est visible) ──
  { id: "scream",   label: "AAAAH",            test: ({ face }) => face && face.b.jawOpen > T.scream },
  { id: "laugh",    label: "MDR",              test: ({ face }) => face && pair(face.b, "mouthSmile") > T.smile && face.b.jawOpen > T.laughJaw },
  { id: "shocked",  label: "Choqué",           test: ({ face }) => face && face.b.jawOpen > T.shockedJaw &&
      (face.b.browInnerUp > T.browsUp || pair(face.b, "browOuterUp") > T.browsUp) },
  // « Chad face » : sourcils froncés, bouche fermée, sans moue boudeuse
  { id: "gigachad", label: "Gigachad",         test: ({ face }) => face && face.b.jawOpen < T.closed &&
      pair(face.b, "browDown") > T.chadBrows && pair(face.b, "mouthFrown") < T.frown },
  { id: "eww",      label: "Beurk",            test: ({ face }) => face &&
      (pair(face.b, "noseSneer") > T.sneer || pair(face.b, "mouthUpperUp") > T.upperLip) },
  { id: "kiss",     label: "Bisou",            test: ({ face }) => face && face.b.mouthPucker > T.pucker },
  { id: "puff",     label: "Joues gonflées",   test: ({ face }) => face && face.b.cheekPuff > T.puff },
  { id: "wink",     label: "Clin d'œil",       test: ({ face }) => face && (
      (face.b.eyeBlinkLeft > T.blink && face.b.eyeBlinkRight < T.open) ||
      (face.b.eyeBlinkRight > T.blink && face.b.eyeBlinkLeft < T.open)) },
  { id: "sleep",    label: "Dodo",             test: ({ face, now, eyesClosedSince }) => face && eyesClosedSince && now - eyesClosedSince > T.sleepMs },
  { id: "side_eye", label: "Side eye",         test: ({ face }) => face && (
      (face.b.eyeLookOutLeft > T.sideEye && face.b.eyeLookInRight > T.sideEye) ||
      (face.b.eyeLookInLeft > T.sideEye && face.b.eyeLookOutRight > T.sideEye)) },
  { id: "angry",    label: "Énervé",           test: ({ face }) => face && pair(face.b, "browDown") > T.browsDown &&
      (face.b.jawOpen >= T.closed || pair(face.b, "mouthFrown") >= T.frown) },
  { id: "hehe",     label: "Hehe",             test: ({ face }) => face && pair(face.b, "mouthSmile") > T.smile && Math.abs(face.yaw) > T.yaw },
  { id: "smile",    label: "Sourire",          test: ({ face }) => face && pair(face.b, "mouthSmile") > T.smile },
  { id: "sad",      label: "Bof",              test: ({ face }) => face && (pair(face.b, "mouthFrown") > T.frown ||
      pair(face.b, "mouthPress") > T.press || face.b.mouthRollLower > T.press) },
  { id: "huh",      label: "Huh ?",            test: ({ face }) => face &&
      (face.b.browInnerUp > T.browsUp || pair(face.b, "browOuterUp") > T.browsUp) },
  { id: "tilt",     label: "Tête penchée",     test: ({ face }) => face && Math.abs(face.roll) > T.tiltDeg },
  { id: "neutral",  label: "Neutre",           test: ({ face }) => !!face },
  { id: "nobody",   label: "Personne ?",       test: () => true },
];

export const MEME_IDS = MEMES.map((m) => m.id);
const FIRST_FACE = MEMES.findIndex((m) => m.id === "scream");
const HAND_MEMES = MEMES.slice(0, FIRST_FACE);
const FACE_MEMES = MEMES.slice(FIRST_FACE);
const LABELS = Object.fromEntries(MEMES.map((m) => [m.id, m.label]));

// blendshapes affichés en debug
const DEBUG_KEYS = [
  "jawOpen", "mouthSmileLeft", "mouthFrownLeft", "mouthPressLeft", "mouthRollLower",
  "noseSneerLeft", "mouthUpperUpLeft", "mouthPucker", "cheekPuff",
  "browInnerUp", "browOuterUpLeft", "browDownLeft", "eyeSquintLeft", "jawForward", "eyeBlinkLeft", "eyeBlinkRight",
  "eyeLookOutLeft", "eyeLookInLeft",
];


// ══════════════════════════════════════════════════════════════════════════════

export default {
  id: "cat_memes",
  label: "Memes chat",
  tab: "memes",
  panel: true,
  help: "Fais des têtes ou des gestes, le chat réagit.<br>" +
        "Visage : bouche ouverte, sourire, sourcils, clin d'œil, yeux fermés, bisou, joues gonflées, tête penchée…<br>" +
        "Mains : mains jointes, pouce, doigt levé, V, main ouverte, main sur la bouche, facepalm, mains sur la tête.<br>" +
        "Seule la personne la plus au centre est suivie.<br>" +
        "Une main visible a la priorité sur le visage (sauf main immobile sans geste, ou en bas de l'image).<br>" +
        "Au départ, garde un visage neutre 2 s (calibrage) ; <b>calibrer</b> pour recommencer.<br>" +
        "<b>squelette</b> (S) montre le suivi du visage et des mains, <b>debug</b> (D) les scores pour régler les seuils.",
  needs: { gestures: true, face: true },

  create() {
    const panel = createCatPanel();
    panel.preload(MEME_IDS);

    const st = {
      debug: false, caption: true, skeleton: false,
      lastFace: null, lastFaceTime: 0, eyesClosedSince: 0,
      candidate: null, streak: 0, shown: null, pair: null, tracks: [],
      base: loadBase(),          // visage neutre (null = pas encore calibré)
      calib: null,               // { n, blend, yaw, roll } pendant le calibrage
    };
    if (!st.base) startCalib();

    function startCalib() { st.calib = { n: 0, blend: {}, yaw: 0, roll: 0 }; }

    // moyenne des scores bruts sur CALIB_FRAMES images avec visage
    function calibrate(rawFace) {
      const c = st.calib, raw = faceInfo(rawFace);
      for (const [k, v] of Object.entries(rawFace.blend)) c.blend[k] = (c.blend[k] ?? 0) + v;
      c.yaw += raw.yaw; c.roll += raw.roll; c.n++;
      if (c.n < CALIB_FRAMES) return;
      const blend = Object.fromEntries(Object.entries(c.blend).map(([k, v]) => [k, v / c.n]));
      st.base = { blend, yaw: c.yaw / c.n, roll: c.roll / c.n };
      st.calib = null;
      saveBase(st.base);
    }

    // premier état vrai parmi ceux qui ont une image ; null = rien à afficher.
    // Les mains ont la priorité : main visible → seules les règles de mains comptent,
    // et si aucune ne marche (geste en cours) on garde l'image actuelle.
    //  Une main immobile sans geste reconnu (posée, au repos) ne bloque pas le visage.
    function classify(face, hands, now) {
      const c = { face, hands, now, eyesClosedSince: st.eyesClosedSince };
      const find = (rules) => rules.find((m) => panel.has(m.id) && m.test(c))?.id;
      if (hands.length) {
        const hit = find(HAND_MEMES);
        if (hit) return hit;
        if (!hands.every((h) => h.idle)) return st.shown;   // geste en cours
      }
      return find(FACE_MEMES) ?? null;
    }

    // suivi des mains d'une image à l'autre (plus proche voisin) → h.idle
    function markIdle(hands, now) {
      const prev = st.tracks;
      st.tracks = hands.map((h) => {
        const t = prev.find((t) => dist(t.anchor, h.center) < h.palm * 1.5);
        if (!t || dist(t.anchor, h.center) > h.palm * IDLE_MOVE) return { anchor: h.center, since: now };
        return t;
      });
      hands.forEach((h, i) => { h.idle = now - st.tracks[i].since > IDLE_MS; });
      return hands;
    }

    // mains jointes : quand une main passe derrière l'autre, on garde la paire
    // tant que la main restante reste au même endroit
    function withPairMemory(hands, now) {
      if (hands.length === 2) { st.pair = { hands, time: now }; return hands; }
      const p = st.pair;
      if (hands.length === 1 && p && now - p.time < PAIR_MEMORY_MS) {
        const mid = avg([p.hands[0].center, p.hands[1].center]);
        if (dist(hands[0].center, mid) < hands[0].palm * 1.5) { p.time = now; return p.hands; }
      }
      return hands;
    }

    return {
      controls: [
        { id: "calib", label: "calibrer", title: "Garde un visage neutre 2 s" },
        { id: "skeleton", label: "squelette", title: "Tracés de suivi du visage et des mains (S)" },
        { id: "caption", label: "légende" },
        { id: "debug", label: "debug" },
      ],
      onControl(id) { if (id === "calib") startCalib(); else st[id] = !st[id]; },
      isActive(id) { return id === "calib" ? !!st.calib : st[id]; },
      onKey(k) {
        if (k === "d") st.debug = !st.debug;
        if (k === "s") st.skeleton = !st.skeleton;
        if (k === "c") startCalib();
      },

      frame({ ctx, source, W, H, u, now, hands: rawHands, face: rawFace, panel: rect }) {
        ctx.drawImage(source, 0, 0);

        // visage : on garde le dernier un instant (une main peut le masquer)
        if (rawFace && st.calib) calibrate(rawFace);
        if (rawFace) { st.lastFace = faceInfo(rawFace, st.base); st.lastFaceTime = now; }
        const face = rawFace ? st.lastFace : (now - st.lastFaceTime < FACE_MEMORY_MS ? st.lastFace : null);
        const all = ownHands((rawHands || []).map(handInfo), face, W, H);
        for (const h of all) h.low = h.center.y > H * LOW_Y;
        const hands = withPairMemory(markIdle(all.filter((h) => !h.low), now), now);

        const closed = rawFace && face.b.eyeBlinkLeft > T.blink && face.b.eyeBlinkRight > T.blink;
        if (!closed) st.eyesClosedSince = 0;
        else if (!st.eyesClosedSince) st.eyesClosedSince = now;

        // lissage : l'état doit gagner plusieurs images de suite
        const id = st.calib ? null : classify(face, hands, now);
        if (id === st.candidate) st.streak++;
        else { st.candidate = id; st.streak = 1; }
        if (st.streak >= STABLE_FRAMES) st.shown = id;
        panel.show(st.shown, now);

        if (st.skeleton) {
          if (rawFace) drawFaceSkeleton(ctx, face.px, FACE_CONTOURS, u);
          // gris = main ignorée (en bas de l'image ou immobile sans geste)
          for (const h of all) drawHandSkeleton(ctx, h.px, u, h.low || h.idle ? "rgba(150,150,150,.7)" : "rgb(80,220,120)");
        }
        if (st.debug) drawDebug(ctx, face, all, st.candidate, u, !!st.base);

        panel.draw(ctx, rect, now, LABELS);
        if (st.calib) drawCalib(ctx, rect, st.calib.n / CALIB_FRAMES, !!rawFace);
        else if (st.caption && st.shown) drawCaption(ctx, LABELS[st.shown], rect);
      },
    };
  },
};


// ══════════════════════════════════════════════════════════════════════════════

function drawCaption(ctx, text, { x, y, w, h }) {
  const s = Math.min(w, h) / 400;
  ctx.font = sans(30 * s, "800");
  ctx.textAlign = "center";
  ctx.lineJoin = "round";
  ctx.lineWidth = 7 * s;
  ctx.strokeStyle = "#000";
  ctx.fillStyle = "#fff";
  const ty = y + h - 24 * s;
  ctx.strokeText(text.toUpperCase(), x + w / 2, ty);
  ctx.fillText(text.toUpperCase(), x + w / 2, ty);
  ctx.textAlign = "left";
}

function loadBase() {
  try { return JSON.parse(localStorage.getItem(CALIB_KEY)) || null; } catch { return null; }
}
function saveBase(base) {
  try { localStorage.setItem(CALIB_KEY, JSON.stringify(base)); } catch { /* stockage indisponible */ }
}

function drawCalib(ctx, { x, y, w, h }, progress, hasFace) {
  const s = Math.min(w, h) / 400;
  ctx.textAlign = "center";
  ctx.fillStyle = "#e6e6e6";
  ctx.font = sans(22 * s, "700");
  ctx.fillText("Calibrage", x + w / 2, y + h / 2 - 30 * s);
  ctx.font = sans(15 * s);
  ctx.fillStyle = "#aaa";
  ctx.fillText(hasFace ? "garde un visage neutre, face caméra" : "place ton visage face caméra",
               x + w / 2, y + h / 2);
  const bw = w * 0.6, bx = x + (w - bw) / 2, by = y + h / 2 + 22 * s;
  ctx.fillStyle = "#333";
  ctx.fillRect(bx, by, bw, 8 * s);
  ctx.fillStyle = "#50dc78";
  ctx.fillRect(bx, by, bw * progress, 8 * s);
  ctx.textAlign = "left";
}

function drawDebug(ctx, face, hands, candidate, u, calibrated) {
  for (const h of hands) {
    const ignored = h.low || h.idle;
    ctx.font = mono(13 * u);
    ctx.fillStyle = ignored ? "#aaa" : "#50dc78";
    ctx.fillText(h.fingers.map((f) => (f ? "1" : "0")).join("") + (h.gesture ? ` ${h.gesture}` : "") +
                 (h.low ? " (bas)" : h.idle ? " (immobile)" : ""), h.center.x, h.center.y);
  }

  const x = 12 * u, bw = 110 * u;
  let y = 20 * u;
  ctx.font = mono(11 * u);
  ctx.fillStyle = "rgba(0,0,0,.6)";
  ctx.fillRect(x - 6 * u, y - 14 * u, bw + 150 * u, (DEBUG_KEYS.length + 2) * 15 * u + 8 * u);
  ctx.fillStyle = "#50dc78";
  ctx.fillText(`→ ${candidate ?? "rien"}${calibrated ? "" : "  (non calibré)"}`, x, y);
  y += 15 * u;
  if (!face) { ctx.fillStyle = "#aaa"; ctx.fillText("pas de visage", x, y); return; }

  ctx.fillStyle = "#e6e6e6";
  ctx.fillText(`roll ${face.roll.toFixed(0)}°  yaw ${face.yaw.toFixed(2)}`, x, y);
  y += 15 * u;
  for (const k of DEBUG_KEYS) {
    const v = face.b[k];
    ctx.fillStyle = "#333";
    ctx.fillRect(x + 140 * u, y - 9 * u, bw, 9 * u);
    ctx.fillStyle = v > 0.5 ? "#50dc78" : "#888";
    ctx.fillRect(x + 140 * u, y - 9 * u, bw * v, 9 * u);
    ctx.fillStyle = "#e6e6e6";
    ctx.fillText(k, x, y);
    y += 15 * u;
  }
  for (const i of [13, 14, 33, 263, 152]) {
    ctx.fillStyle = "#ff0";
    circle(ctx, face.px[i].x, face.px[i].y, 2.5 * u); ctx.fill();
  }
}
