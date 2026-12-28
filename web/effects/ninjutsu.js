/*
 * Ninjutsu — portage de effects/ninjutsu.py
 * ─────────────────────────────────────────
 * Reconnaissance des signes Naruto (réseau de neurones exporté par train_mlp.py)
 * et déclenchement des jutsus sur les vraies séquences (celles du tuto, seules
 * annoncées sur le site).
 *
 * Raccourcis non annoncés (voir SHORTCUT_*) — « échauffement » = au moins 2 signes
 * différents reconnus dans les 8 dernières secondes :
 *   Kage Bunshin : échauffement, puis tenir le Serpent (dernier signe du combo) ~1 s
 *                  (Serpent en 1er signe = début du Katon officiel → ignoré)
 *   Katon        : échauffement, puis une main devant la bouche
 *   Chidori      : échauffement, puis une main qui tient le poignet de l'autre
 *   Kuchiyose    : échauffement, puis une main plaquée vers le bas de l'image
 *   Doton        : échauffement, puis les deux mains plaquées vers le bas
 * (plaquer = descendre vite, mains séparées : les signes se font mains jointes)
 */

import { sans, drawHandSkeleton, createPersonCutout, palmCenter, handSize } from "./common.js";
import { createJutsu } from "./jutsu_fx.js";

const MODEL_URL = new URL("../models/signs_mlp", import.meta.url).href;

// ── Combos (vraies séquences Naruto) ─────────────────────────────────────────
export const JUTSU_COMBOS = [
  [["Snake", "Ram", "Monkey", "Boar", "Horse", "Tiger"], "Katon : Goukakyuu no Jutsu"],
  [["Ram", "Boar", "Ox", "Dog", "Snake"],                "Kage Bunshin no Jutsu"],
  [["Ox", "Hare", "Monkey"],                             "Chidori"],
  [["Boar", "Dog", "Bird", "Monkey", "Ram"],             "Kuchiyose no Jutsu"],
  [["Dog", "Boar", "Ram"],                               "Doton : Doryuheki"],
];

const COLORS = {
  "Katon : Goukakyuu no Jutsu": [255, 60, 0],     // rouge feu
  "Kage Bunshin no Jutsu":      [255, 255, 0],    // jaune
  "Chidori":                    [0, 220, 255],    // bleu électrique
  "Kuchiyose no Jutsu":         [120, 180, 0],    // vert fumée
  "Doton : Doryuheki":          [160, 100, 30],   // marron terre
};

const COMBO_TIMEOUT    = 6.0;
const GESTURE_DEBOUNCE = 0.5;
const VOTE_WINDOW      = 7;     // frames pour le vote temporel
const VOTE_THRESHOLD   = 4;     // confirmations requises
const LOST_MS          = 700;   // mains suivies hors champ depuis … → on suit quelqu'un d'autre
const COMBO_SLACK      = 2;     // signes parasites tolérés dans un combo (transitions mal lues)

// raccourcis (voir l'en-tête)
const SHORTCUT_WINDOW  = 8;     // s : signes récents qui comptent pour l'échauffement
const SHORTCUT_SIGNS   = 2;     // signes différents requis
const SHORTCUT_HOLD    = 0.5;   // s : main devant la bouche tenue avant déclenchement
const GROUND_HOLD      = 0.5;   // s : mains au sol (plus long : on baisse aussi les mains au repos)
const GRIP_HOLD        = 0.6;   // s : poignet tenu (plus long : les mains se croisent entre deux signes)
const SNAKE_HOLD       = 1.0;   // s : Serpent tenu → Kage Bunshin
const MOUTH_NEAR       = 0.7;   // main à moins de 0,7 largeur de visage de la bouche
const GROUND_Y         = 0.78;  // paume sous 78 % de la hauteur = « plaquée au sol »
const SLAM_FROM_Y      = 0.65;  // … en venant d'au-dessus de 65 % …
const SLAM_MS          = 700;   // … il y a moins de 0,7 s
const WRIST_GRIP       = 0.8;   // paume à moins de 0,8 taille de main du poignet de l'autre…
const WRIST_BELOW      = 0.25;  // … et plus près du poignet que de la paume (pas mains jointes)
const HANDS_APART      = 1.3;   // Katon : l'autre main à plus de 1,3 taille de main


// ══════════════════════════════════════════════════════════════════════════════
// Réseau de neurones (MLP)
// ══════════════════════════════════════════════════════════════════════════════

let modelPromise = null;
function loadModel() {
  modelPromise ??= (async () => {
    const meta = await (await fetch(`${MODEL_URL}.json`)).json();
    const buf  = new Float32Array(await (await fetch(`${MODEL_URL}.bin`)).arrayBuffer());
    // binaire : mean, std, puis pour chaque couche W (sortie × entrée) et b
    let off = 0;
    const take = (n) => buf.subarray(off, (off += n));
    const mean = take(meta.dim), std = take(meta.dim);
    let inSize = meta.dim;
    const layers = meta.layers.map((outSize) => {
      const layer = { W: take(outSize * inSize), b: take(outSize), inSize, outSize };
      inSize = outSize;
      return layer;
    });
    if (off !== buf.length) throw new Error("signs_mlp.bin : taille inattendue");
    return { labels: meta.labels, mean, std, layers };
  })().catch((e) => { modelPromise = null; throw e; });   // échec réseau : on pourra réessayer
  return modelPromise;
}

// couches denses + ReLU, softmax en sortie → signe le plus probable
function predict(model, features) {
  const { labels, mean, std, layers } = model;
  let x = Float32Array.from(features, (v, i) => (v - mean[i]) / std[i]);
  layers.forEach(({ W, b, inSize, outSize }, l) => {
    const y = new Float32Array(outSize);
    for (let o = 0; o < outSize; o++) {
      let sum = b[o];
      const row = o * inSize;
      for (let i = 0; i < inSize; i++) sum += W[row + i] * x[i];
      y[o] = l < layers.length - 1 ? Math.max(0, sum) : sum;
    }
    x = y;
  });
  let best = 0;
  for (let i = 1; i < x.length; i++) if (x[i] > x[best]) best = i;
  let total = 0;
  for (const v of x) total += Math.exp(v - x[best]);
  return { sign: labels[best], conf: 1 / total };
}


// ══════════════════════════════════════════════════════════════════════════════
// Normalisation des landmarks (même logique que le dataset)
// ══════════════════════════════════════════════════════════════════════════════

function normalizeHand(lm) {
  const w = lm[0], m = lm[9];
  let dist = Math.hypot(w.x - m.x, w.y - m.y, w.z - m.z);
  if (dist < 0.0001) dist = 1;
  const out = [];
  for (const p of lm) out.push((p.x - w.x) / dist, (p.y - w.y) / dist, (p.z - w.z) / dist);
  return out;
}

// seq lue dans l'ordre à la fin de combo (dernier signe compris), parasites tolérés
function matches(combo, seq) {
  if (combo[combo.length - 1] !== seq[seq.length - 1]) return false;
  const tail = combo.slice(-(seq.length + COMBO_SLACK));
  let i = 0;
  for (const s of tail) if (s === seq[i]) i++;
  return i === seq.length;
}

const palmCenterX = (lm) => [0, 5, 9, 13, 17].reduce((s, i) => s + lm[i].x, 0) / 5;

// vecteur 126D, mains triées gauche → droite, imputation des mains manquantes
function buildFeatures(hands, slots) {
  const det = hands.slice(0, 2).map((h) => ({ coords: normalizeHand(h.lm), cx: palmCenterX(h.lm) }));
  if (det.length === 2 && det[0].cx > det[1].cx) det.reverse();

  const features = [];
  for (let s = 0; s < 2; s++) {
    if (s < det.length) {
      slots[s] = det[s].coords;
      features.push(...det[s].coords);
    } else {
      features.push(...(slots[s] ?? new Array(63).fill(0)));
    }
  }
  return features;
}


// ══════════════════════════════════════════════════════════════════════════════
// Verrouillage : la première personne qui montre ses mains garde le suivi
// ══════════════════════════════════════════════════════════════════════════════
// Le modèle voit jusqu'à 4 mains. On suit d'une image à l'autre les mains de la
// personne verrouillée (plus proche voisin) ; si elles quittent le champ plus de
// LOST_MS, le verrou se libère et les prochaines mains visibles le prennent.

const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const MATCH_R   = 3;     // une main suivie se retrouve à moins de 3 paumes de sa dernière position
const PARTNER_R = 2.5;   // deuxième main acceptée à moins de 2,5 paumes de la première

// lock = [{ c, size, seen }] (1 ou 2 mains) ; renvoie { lock, tracked, fresh }
function lockHands(lock, hands, now, W, H) {
  const info = hands.map((h) => ({ h, c: palmCenter(h.px), size: handSize(h.px) }));
  const used = new Set();
  const take = (m) => { used.add(m); return m; };
  const nearest = (p, r) => {
    let best = null;
    for (const m of info) {
      if (used.has(m) || d2(m.c, p.c) > p.size * r) continue;
      if (!best || d2(m.c, p.c) < d2(best.c, p.c)) best = m;
    }
    return best;
  };

  if (lock) {
    // chaque main suivie retrouve la main la plus proche de sa dernière position
    const slots = lock.map((slot) => {
      const m = nearest(slot, MATCH_R);
      return m ? { slot: { c: m.c, size: m.size, seen: now }, m: take(m) } : { slot, m: null };
    });
    const active = slots.filter((s) => s.m);
    // une main perdue (ou jamais vue) peut être reprise près d'une main suivie
    if (active.length) {
      for (const s of slots) {
        if (s.m) continue;
        const m = nearest({ c: active[0].m.c, size: active[0].m.size }, PARTNER_R);
        if (m) { s.m = take(m); s.slot = { c: m.c, size: m.size, seen: now }; }
      }
      if (slots.length < 2) {
        const m = nearest({ c: active[0].m.c, size: active[0].m.size }, PARTNER_R);
        if (m) slots.push({ slot: { c: m.c, size: m.size, seen: now }, m: take(m) });
      }
    }
    const alive = slots.filter((s) => now - s.slot.seen < LOST_MS);
    if (alive.length) return { lock: alive.map((s) => s.slot), tracked: alive.filter((s) => s.m).map((s) => s.m.h) };
  }

  if (!info.length) return { lock: null, tracked: [] };
  // nouvelle personne : la main la plus au centre + sa voisine proche
  const center = { x: W / 2, y: H / 2 };
  info.sort((a, b) => d2(a.c, center) - d2(b.c, center));
  const first = take(info[0]);
  const partner = nearest(first, PARTNER_R);
  const picked = partner ? [first, take(partner)] : [first];
  return { lock: picked.map((m) => ({ c: m.c, size: m.size, seen: now })), tracked: picked.map((m) => m.h), fresh: true };
}


// visage → { mouth, nose, w } ; gardé 0,5 s si la main le masque
function faceInfo(raw, now, st) {
  if (raw) {
    const p = raw.px;
    st.lastFace = {
      mouth: { x: (p[13].x + p[14].x) / 2, y: (p[13].y + p[14].y) / 2 },
      nose: p[1],
      w: Math.hypot(p[234].x - p[454].x, p[234].y - p[454].y) || 1,
    };
    st.lastFaceTime = now;
  }
  return now - st.lastFaceTime < 500 ? st.lastFace : null;
}


// ══════════════════════════════════════════════════════════════════════════════
// HUD (signe reconnu, combo en cours) — les animations sont dans jutsu_fx.js
// ══════════════════════════════════════════════════════════════════════════════

function drawHud(ctx, sign, conf, combo, w, h, u) {
  if (sign && sign !== "Idle") {
    ctx.font = sans(24 * u, "600");
    ctx.fillStyle = conf > 0.7 ? "rgb(100,255,100)" : "rgb(255,200,100)";
    ctx.fillText(`${sign}  ${Math.round(conf * 100)}%`, 20 * u, 45 * u);
  }
  if (combo.length) {
    ctx.font = sans(17 * u, "600");
    ctx.textAlign = "center";
    ctx.fillStyle = "#b4b4b4";
    ctx.fillText(combo.join(" → "), w / 2, h - 25 * u);
    ctx.textAlign = "left";
  }
}


// ══════════════════════════════════════════════════════════════════════════════
// Effet
// ══════════════════════════════════════════════════════════════════════════════

export default {
  id: "ninjutsu",
  label: "Ninjutsu",
  help: "Enchaîne les signes avec les deux mains (<b>gestes</b> ou G : schéma des signes). " +
        "La première personne qui montre ses mains " +
        "garde le suivi tant qu'elles restent dans le champ.<br>" +
        JUTSU_COMBOS.map(([seq, name], i) => `<b>${name}</b> (${i + 1}) : ${seq.join(" → ")}`).join("<br>") +
        "<br>Touches 1 à 5 : lancer un jutsu sans les signes.",
  // jusqu'à 4 mains (on verrouille une personne) ; silhouette et visage seulement
  // pendant Kage Bunshin / Katon (voir useSeg / useFace)
  needs: { hands: "multi", segmenter: true, face: true },

  create({ W, H, setStatus, toggleSigns }) {
    let model = null;
    setStatus("chargement des signes…");
    const ready = loadModel()
      .then((m) => { model = m; setStatus(""); })
      .catch((e) => { console.error(e); setStatus("modèle des signes indisponible"); });

    const st = {
      combo: [], lastSign: null, lastSignTime: 0,
      active: null, jutsuStart: 0,
      votes: [], slots: [null, null],
      skeleton: true,
      lock: null,
      jfx: null, lastNow: 0, anchor: null, lastFace: null, lastFaceTime: 0,
      recent: [], hold: null, snakeSince: null, palmHist: [],   // raccourcis
    };
    const cutout = createPersonCutout(W, H);
    const NAMES = Object.fromEntries(JUTSU_COMBOS.map(([, name]) => [name.split(/[ :]/)[0], name]));

    function trigger(name, now) {
      st.active = name;
      st.jutsuStart = now;
      st.jfx = createJutsu(name);
      st.recent = [];
      st.hold = null;
      st.snakeSince = null;
    }

    // au moins SHORTCUT_SIGNS signes différents dans la fenêtre (hors Serpent tenu en cours)
    const warm = (t, except = null) => new Set(st.recent
      .filter((r) => t - r.t < SHORTCUT_WINDOW && r.sign !== except).map((r) => r.sign)).size >= SHORTCUT_SIGNS;

    // pose de fin reconnue maintenant (ou null)
    function shortcutPose(tracked, face, t) {
      if (!warm(t) || !tracked.length) return null;
      const P = tracked.map((h) => ({ c: palmCenter(h.px), wrist: h.px[0], size: handSize(h.px) }));
      const apart = P.length < 2 || d2(P[0].c, P[1].c) > P[0].size * HANDS_APART;
      // plaquées : basses maintenant, et une main était encore haute il y a peu
      const slamming = st.hold?.name === NAMES.Doton || st.hold?.name === NAMES.Kuchiyose;   // déjà en cours
      const slam = apart && (slamming || st.palmHist.some((e) => t * 1000 - e.t < SLAM_MS && e.y < H * SLAM_FROM_Y));
      if (slam && P.length === 2 && P.every((p) => p.c.y > H * GROUND_Y)) return NAMES.Doton;
      if (slam && P.some((p) => p.c.y > H * GROUND_Y)) return NAMES.Kuchiyose;
      if (P.length === 2) {
        const [a, b] = P;
        const grip = (x, y) => d2(x.c, y.wrist) < y.size * WRIST_GRIP &&
                               d2(x.c, y.wrist) < d2(x.c, y.c) - y.size * WRIST_BELOW;
        if (grip(a, b) || grip(b, a)) return NAMES.Chidori;
      }
      // une seule main à la bouche, l'autre écartée (pas un signe mains jointes devant le menton)
      if (face && apart && P.some((p) => d2(p.c, face.mouth) < face.w * MOUTH_NEAR)) return NAMES.Katon;
      return null;
    }

    function checkShortcuts(stable, tracked, face, t) {
      // hauteur des paumes (pour détecter un geste plaqué vers le bas)
      for (const h of tracked) st.palmHist.push({ t: t * 1000, y: palmCenter(h.px).y });
      while (st.palmHist.length && t * 1000 - st.palmHist[0].t > SLAM_MS) st.palmHist.shift();

      // Serpent tenu après d'autres signes → Kage Bunshin
      if (stable === "Snake") st.snakeSince ??= t;
      else if (stable) st.snakeSince = null;
      if (st.snakeSince !== null && t - st.snakeSince > SNAKE_HOLD && warm(t, "Snake")) return trigger(NAMES.Kage, t);

      const pose = shortcutPose(tracked, face, t);
      if (!pose) { st.hold = null; return; }
      if (st.hold?.name !== pose) st.hold = { name: pose, since: t };
      else if (t - st.hold.since > (pose === NAMES.Katon ? SHORTCUT_HOLD : pose === NAMES.Chidori ? GRIP_HOLD : GROUND_HOLD)) trigger(pose, t);
    }

    function updateCombo(sign, now) {
      if (now - st.lastSignTime > COMBO_TIMEOUT) { st.combo = []; st.lastSign = null; }
      // mains relâchées après un jutsu : le suivant peut commencer par le même signe
      // (pas en plein combo : un Idle mal lu y doublerait le signe tenu)
      if (sign === "Idle" && !st.combo.length) st.lastSign = null;
      if (!sign || sign === "Idle" || sign === st.lastSign) return;
      if (now - st.lastSignTime < GESTURE_DEBOUNCE) return;

      st.combo.push(sign);
      st.recent.push({ sign, t: now });
      st.lastSign = sign;
      st.lastSignTime = now;

      // les combos les plus longs d'abord ; la séquence doit finir sur le dernier signe
      // et se lire dans l'ordre, avec jusqu'à COMBO_SLACK signes parasites intercalés
      const sorted = [...JUTSU_COMBOS].sort((a, b) => b[0].length - a[0].length);
      for (const [seq, name] of sorted) {
        if (matches(st.combo, seq)) {
          trigger(name, now);
          st.combo = [];
          st.votes = [];
          break;
        }
      }
    }

    return {
      ready,
      controls: [
        ...(toggleSigns ? [{ id: "signs", label: "gestes", title: "Schéma des signes et des combos (G)" }] : []),
        { id: "skeleton", label: "squelette", title: "Tracés de suivi des mains (S)" },
      ],
      onControl(id) {
        if (id === "skeleton") st.skeleton = !st.skeleton;
        if (id === "signs") toggleSigns?.();
      },
      isActive(id) { return id === "skeleton" && st.skeleton; },
      onKey(k) {
        if (k === "s") st.skeleton = !st.skeleton;
        if (k === "g") toggleSigns?.();
        // 1-5 : déclenche un jutsu directement (essayer les animations sans les signes)
        const combo = JUTSU_COMBOS[+k - 1];
        if (combo) trigger(combo[1], st.lastNow);
      },
      get jutsu() { return st.active; },
      get useSeg() { return !!st.jfx?.needsSeg; },     // segmentation seulement pendant Kage Bunshin
      // visage pendant Katon, et après l'échauffement (raccourci main devant la bouche)
      get useFace() { return !!st.jfx?.needsFace || (!st.jfx && warm(st.lastNow)); },
      get combo() { return st.combo; },
      frame({ ctx, source, W, H, u, now, hands, seg, face: rawFace }) {
        const t = now / 1000;
        const dt = Math.min(0.1, Math.max(0, t - st.lastNow));
        st.lastNow = t;

        // secousse de l'écran pendant les jutsus
        const tj = st.jfx ? t - st.jutsuStart : 0;
        const shake = st.jfx ? st.jfx.shake(tj) * u : 0;
        ctx.save();
        if (shake) ctx.translate((Math.random() * 2 - 1) * shake, (Math.random() * 2 - 1) * shake);
        ctx.drawImage(source, 0, 0);

        // verrou sur une personne (nouvelle personne → on repart de zéro)
        let tracked = null;
        if (hands) {
          const r = lockHands(st.lock, hands, now, W, H);
          st.lock = r.lock;
          tracked = r.tracked;
          if (r.fresh) { st.combo = []; st.votes = []; st.slots = [null, null]; st.lastSign = null; st.snakeSince = null; }
        }

        // squelettes : rouge = personne suivie, gris = les autres
        if (st.skeleton) {
          for (const h of hands || []) {
            drawHandSkeleton(ctx, h.px, u, tracked.includes(h) ? "rgb(255,80,80)" : "rgba(150,150,150,.6)");
          }
        }

        const face = faceInfo(rawFace, now, st);

        // prédiction + vote temporel
        let shown = null, conf = 0;
        if (!st.lock) updateCombo(null, t);   // plus de mains : le combo expire quand même
        if (model && tracked && st.lock) {    // brève perte de suivi (< LOST_MS) : dernière position connue
          const pred = predict(model, buildFeatures(tracked, st.slots));
          conf = pred.conf;
          st.votes.push(pred.sign);
          if (st.votes.length > VOTE_WINDOW) st.votes.shift();
          const counts = {};
          for (const v of st.votes) counts[v] = (counts[v] || 0) + 1;
          const best = Object.keys(counts).reduce((a, b) => (counts[b] > counts[a] ? b : a));
          const stable = counts[best] >= VOTE_THRESHOLD ? best : null;
          updateCombo(stable, t);
          if (!st.jfx) checkShortcuts(stable, tracked, face, t);
          shown = stable || pred.sign;
        }

        // animation du jutsu, ancrée sur les mains suivies
        if (st.jfx) {
          const centers = (tracked || []).map((h) => palmCenter(h.px));
          const target = centers.length
            ? { x: centers.reduce((a, c) => a + c.x, 0) / centers.length, y: centers.reduce((a, c) => a + c.y, 0) / centers.length }
            : st.anchor ?? { x: W / 2, y: H * 0.55 };
          st.anchor = st.anchor ? { x: st.anchor.x + (target.x - st.anchor.x) * 0.3, y: st.anchor.y + (target.y - st.anchor.y) * 0.3 } : target;
          st.jfx.render({
            ctx, W, H, u, t: tj, dt,
            anchor: st.anchor,
            hand: centers[centers.length - 1] ?? st.anchor,
            hands: tracked || [],
            face,
            cutout: st.jfx.needsSeg ? cutout.update(source, seg) : null,
          });
          if (st.jfx.done(tj)) { st.jfx = null; st.active = null; }
        }
        ctx.restore();

        drawHud(ctx, shown, conf, st.combo, W, H, u);
      },
    };
  },
};
