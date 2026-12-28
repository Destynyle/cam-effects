/*
 * Photobooth — photocards mignonnes pilotées par les gestes
 * ─────────────────────────────────────────────────────────
 * Étapes : choix → photos → revue → stickers → enregistré.
 *   choix     1 à 6 doigts (maintenus) = format de carte, 👍 = c'est parti
 *   photos    compte à rebours 3-2-1 par photo ; AUCUN geste n'est lu pendant
 *             cette étape (on peut faire des signes de peace tranquille)
 *   revue     N doigts = refaire la photo N, 👍 = passer aux stickers
 *   stickers  pincer (pouce + index) pour prendre un sticker ou une couleur de carte,
 *             relâcher sur la carte pour le coller (hors de la carte = supprimé),
 *             tourner la main pour le tourner ; 👍 = enregistrer le PNG
 *   enregistré  QR code pour récupérer la carte sur un téléphone (photobooth_share.js),
 *             👍 = nouvelle carte
 * À plusieurs : chaque visage a son accessoire (pris sur les photos) et le change
 * en maintenant 🤟 ; la première personne qui fait un geste devient cheffe
 * d'orchestre et pilote les étapes, les gestes des autres sont ignorés (les
 * stickers restent ouverts à tout le monde). Voir photobooth_people.js.
 * Clavier : 1-6, espace (= 👍), A accessoires, T thème, D télécharger, Q QR code, Z annuler un sticker, R recommencer.
 * Briques graphiques : photobooth_fx.js.
 */

import { rand, clamp01, approach, extendedFingers } from "./common.js";
import { createPeople } from "./photobooth_people.js";
import { shareCanvas } from "./photobooth_share.js";
import {
  FORMATS, THEMES, ACCESSORIES, STICKERS, photoCount, layoutCard, renderCard, drawAccessory,
  drawEmoji, drawRing, bubble, heart, roundRect, ROUND,
} from "./photobooth_fx.js";

const HOLD_S = 1.1;          // geste à maintenir pour valider
const COUNTDOWN_S = 3;       // compte à rebours par photo
const SHOW_S = 0.9;          // pause pour voir la photo prise
const SHARE_MS = 120000;     // une carte reste partagée 2 min après être passé à la suivante
const PINCH_ON = 0.33, PINCH_OFF = 0.5;   // pouce-index / taille de main (hystérésis)
const GESTURE_MIN = 0.6;     // score minimal du modèle de gestes

// ── Sons (WebAudio, petits bips mignons) ────────────────────────────────────
let audio = null;
function blip(freq, dur = 0.08, type = "sine", vol = 0.08) {
  try {
    audio ||= new AudioContext();
    const o = audio.createOscillator(), g = audio.createGain(), t = audio.currentTime;
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(freq * 1.5, t + dur);
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(audio.destination);
    o.start(t); o.stop(t + dur);
  } catch { /* pas de son, tant pis */ }
}

function download(canvas, name) {
  canvas.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, "image/png");
}

// rectangle de taille (w, h) le plus grand possible dans la zone, centré
function fitRect(w, h, area) {
  const s = Math.min(area.w / w, area.h / h);
  return { x: area.x + (area.w - w * s) / 2, y: area.y + (area.h - h * s) / 2, w: w * s, h: h * s, s };
}
const inside = (p, r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;

// ── Lecture des mains ───────────────────────────────────────────────────────
const isGesture = (h, name) => h.gesture?.name === name && h.gesture.score >= GESTURE_MIN;
const isLove = (h) => isGesture(h, "ILoveYou");

// les deux plus grandes mains, de gauche à droite
const biggest2 = (ms) => [...ms].sort((a, b) => b.size - a.size).slice(0, 2).sort((a, b) => a.c.x - b.c.x);

// geste d'étape de ces mains : "thumb", "n1".."n6" ou null (🤟 est géré par personne)
function stepKey(ms) {
  const list = biggest2(ms);
  if (list.some((m) => isGesture(m.h, "Thumb_Up"))) return "thumb";
  if (list.some((m) => isLove(m.h))) return null;
  const fingers = list.reduce((s, m) => s + extendedFingers(m.h.px).filter(Boolean).length, 0);
  return fingers >= 1 && fingers <= 6 ? `n${fingers}` : null;
}

// geste maintenu : se déclenche une fois après HOLD_S ; il faut changer de geste
// (ou baisser les mains) pour le redéclencher. Tolère les micro-coupures (0,2 s).
function createHold() {
  let cand = null, since = 0, seen = 0, fired = null;
  return {
    update(key, t) {
      if (key === cand) seen = t;
      else if (t - seen > 0.2) {
        cand = key; since = t; seen = t;
        if (fired !== cand) fired = null;
      }
      const progress = cand && fired !== cand ? clamp01((t - since) / HOLD_S) : 0;
      if (progress >= 1) { fired = cand; return { progress: 1, fire: cand }; }
      return { progress, fire: null, cand };
    },
    // le geste en cours ne compte plus (ex. on garde le peace après les photos)
    swallow() { fired = cand; },
  };
}

export default {
  id: "photobooth",
  label: "Photobooth",
  help: "Montre <b>1 à 6 doigts</b> pour choisir la carte, 🤟 pour changer ton accessoire de tête, 👍 pour lancer les photos.<br>" +
        "À plusieurs : chacun son accessoire, et la première personne qui fait un geste pilote les étapes.<br>" +
        "Pendant le compte à rebours, fais les gestes que tu veux. Ensuite : N doigts = refaire la photo N, 👍 = stickers " +
        "(pince 🤏 pour en prendre un, relâche sur la carte), 👍 = enregistrer, puis scanne le QR code avec ton téléphone. Clavier : 1-6, espace, A, T, D, Q, Z, R.",
  needs: { gestures: true, face: true },

  create() {
    const card = document.createElement("canvas");
    const cardCtx = card.getContext("2d");
    const hold = createHold();
    const people = createPeople(ACCESSORIES.length, HOLD_S);
    // fond flouté : le flou est fait sur une petite image (rapide), puis agrandie
    const blur = document.createElement("canvas");
    blur.width = 192; blur.height = 108;
    const blurCtx = blur.getContext("2d");
    blurCtx.filter = "blur(3px)";
    const floaters = [];   // cœurs et étincelles décoratifs
    const caption = `photobooth · ${new Date().toLocaleDateString("fr-FR")}`;
    let st;

    function reset() {
      const keep = st ? { format: st.format, theme: st.theme } : { format: 2, theme: 0 };
      const old = st?.share;
      if (old) setTimeout(() => old.close(), SHARE_MS);   // laisse finir les téléchargements en cours
      people.release();   // nouvelle carte : le prochain geste désigne le chef
      st = {
        ...keep,
        stage: "setup",       // setup | shoot | review | stickers | saved
        photos: [],
        queue: [],            // photos restant à prendre (indices)
        shotAt: 0,            // début du compte à rebours de la photo en cours
        lastTick: 0,
        flash: 0,
        stickers: [],
        grabs: [],            // par main : { pinched, held, cursor, angle }
        stageAt: 0,
        holdInfo: null,
        share: null,          // partage par QR code de la carte enregistrée
      };
    }
    reset();

    const fmt = () => FORMATS[st.format];
    const go = (stage, t) => { st.stage = stage; st.stageAt = t; hold.swallow(); };

    function startShoot(slots, t) {
      st.queue = slots;
      st.shotAt = t + 0.6;
      st.lastTick = 0;
      go("shoot", t);
      blip(660, 0.12);
    }

    // ── actions (gestes maintenus ou clavier) ──
    function act(key, t) {
      const n = key?.startsWith("n") ? +key.slice(1) : 0;
      if (st.stage === "setup") {
        if (n) { st.format = n - 1; blip(520 + n * 60); }
        else if (key === "thumb") {
          st.photos = new Array(photoCount(fmt())).fill(null);
          st.stickers = [];
          startShoot(st.photos.map((_, i) => i), t);
        }
      } else if (st.stage === "review") {
        if (n && n <= st.photos.length) startShoot([n - 1], t);
        else if (key === "thumb") { go("stickers", t); blip(880); }
      } else if (st.stage === "stickers") {
        if (key === "thumb") save(t);
      } else if (st.stage === "saved") {
        if (key === "thumb") { reset(); go("setup", t); blip(660); }
      }
    }

    function downloadCard() {
      renderCard(cardCtx, layoutCard(fmt()), st.photos, st.stickers, THEMES[st.theme], { caption });
      download(card, `photobooth_${Date.now()}.png`);
    }

    function save(t) {
      downloadCard();
      st.share = shareCanvas(card);
      go("saved", t);
      blip(784, 0.1); setTimeout(() => blip(1047, 0.15), 110);
      for (let i = 0; i < 40; i++) floaters.push({ kind: "heart", x: rand(0, 1), y: 1.05, v: rand(0.15, 0.35), s: rand(8, 20), ph: rand(0, 6), life: 1 });
    }

    // ── photos ──
    function drawAccessories(g, t) {
      for (const tr of people.visible(t)) drawAccessory(g, ACCESSORIES[tr.acc], tr.px);
    }

    function capture(source, W, H, t) {
      const c = document.createElement("canvas");
      c.width = W; c.height = H;
      const g = c.getContext("2d");
      g.drawImage(source, 0, 0);
      drawAccessories(g, t);
      return c;
    }

    function updateShoot(source, W, H, t) {
      const slot = st.queue[0];
      if (slot === undefined) { go("review", t); return; }
      const left = st.shotAt + COUNTDOWN_S - t;
      const tick = Math.ceil(left);
      if (left > 0 && left <= COUNTDOWN_S && tick !== st.lastTick) { st.lastTick = tick; blip(440 + (3 - tick) * 110, 0.09, "triangle"); }
      if (left <= 0 && !st.photos[slot]?.fresh) {
        const photo = capture(source, W, H, t);
        photo.fresh = true;
        st.photos[slot] = photo;
        st.flash = 1;
        blip(1400, 0.05, "square", 0.05); blip(300, 0.12, "sine", 0.06);
      }
      if (left <= -SHOW_S) {
        st.photos[slot].fresh = false;
        st.queue.shift();
        st.shotAt = t;
        st.lastTick = 0;
        if (!st.queue.length) { go("review", t); blip(880); }
      }
    }

    // ── stickers à la main ──
    function stickerLayout(W, H) {
      const L = layoutCard(fmt());
      const portrait = H > W;   // téléphone vertical : carte en haut, palette en dessous
      const cardR = fitRect(L.W, L.H, portrait ? { x: W * 0.05, y: H * 0.05, w: W * 0.9, h: H * 0.56 }
                                               : { x: W * 0.04, y: H * 0.1, w: W * 0.6, h: H * 0.8 });
      const pal = portrait ? { x: W * 0.04, y: H * 0.65, w: W * 0.92, h: H * 0.27 } : { x: W * 0.68, y: H * 0.1, w: W * 0.29, h: H * 0.8 };
      const cols = portrait ? 5 : 3, cell = Math.min(pal.w / cols, pal.h / (Math.ceil(STICKERS.length / cols) + 1.6));
      const items = STICKERS.map((e, i) => ({
        e, x: pal.x + (i % cols + 0.5) * (pal.w / cols), y: pal.y + cell * 0.6 + Math.floor(i / cols) * cell, r: cell * 0.42,
      }));
      const sy = pal.y + cell * 0.6 + Math.ceil(STICKERS.length / cols) * cell + cell * 0.1;
      const swatches = THEMES.map((th, i) => ({ th, i, x: pal.x + (i + 0.5) * (pal.w / THEMES.length), y: sy, r: Math.min(cell * 0.3, pal.w / THEMES.length * 0.4) }));
      return { L, cardR, pal, items, swatches, cell };
    }

    function updateStickers(list, lay) {
      const { cardR, items, swatches, cell } = lay;
      list.forEach(({ h, size }, i) => {
        const G = st.grabs[i] || (st.grabs[i] = { pinched: false, held: null, cursor: null, angle: 0 });
        const tip = { x: (h.px[4].x + h.px[8].x) / 2, y: (h.px[4].y + h.px[8].y) / 2 };
        G.cursor = G.cursor ? { x: approach(G.cursor.x, tip.x, 0.55), y: approach(G.cursor.y, tip.y, 0.55) } : tip;
        const pinchD = Math.hypot(h.px[4].x - h.px[8].x, h.px[4].y - h.px[8].y) / size;
        const angle = Math.atan2(h.px[9].y - h.px[0].y, h.px[9].x - h.px[0].x);
        const was = G.pinched;
        G.pinched = was ? pinchD < PINCH_OFF : pinchD < PINCH_ON;

        if (G.pinched && !was) {   // on attrape, là où les doigts se referment (pas le curseur lissé, en retard)
          G.cursor = tip;
          const near = (o) => Math.hypot(o.x - tip.x, o.y - tip.y);
          const item = items.filter((it) => near(it) < it.r * 1.4).sort((a, b) => near(a) - near(b))[0];
          const sw = swatches.find((o) => near(o) < o.r * 1.4);
          if (item) { G.held = { e: item.e, s: 92, rot: rand(-0.25, 0.25) }; blip(700, 0.06); }
          else if (sw) { st.theme = sw.i; blip(600 + sw.i * 80, 0.06); }
          else if (inside(G.cursor, cardR)) {
            const cx = (G.cursor.x - cardR.x) / cardR.s, cy = (G.cursor.y - cardR.y) / cardR.s;
            for (let k = st.stickers.length - 1; k >= 0; k--) {
              const s = st.stickers[k];
              if (Math.hypot(s.x - cx, s.y - cy) < s.s * 0.55) { G.held = st.stickers.splice(k, 1)[0]; blip(700, 0.06); break; }
            }
          }
          G.angle = angle;
        } else if (G.pinched && G.held) {   // on tourne avec la main
          let da = angle - G.angle;
          if (da > Math.PI) da -= Math.PI * 2;
          if (da < -Math.PI) da += Math.PI * 2;
          G.held.rot += da;
          G.angle = angle;
        } else if (!G.pinched && was && G.held) {   // on relâche
          if (inside(G.cursor, cardR)) {
            st.stickers.push({ ...G.held, x: (G.cursor.x - cardR.x) / cardR.s, y: (G.cursor.y - cardR.y) / cardR.s });
            blip(520, 0.1);
            sparkle(G.cursor.x, G.cursor.y, cell);
          } else blip(220, 0.12);
          G.held = null;
        }
      });
      // une main disparue lâche son sticker (perdu)
      st.grabs.length = list.length;
    }

    function sparkle(x, y, size) {
      for (let i = 0; i < 8; i++) {
        const a = rand(0, Math.PI * 2);
        floaters.push({ kind: "spark", px: x, py: y, vx: Math.cos(a) * size * 0.04, vy: Math.sin(a) * size * 0.04, s: rand(10, 20), life: 1 });
      }
    }

    // ── rendu ──
    function drawFloaters(ctx, W, H, u, t) {
      if (Math.random() < 0.06 && floaters.length < 60) {
        floaters.push({ kind: "heart", x: Math.random() < 0.5 ? rand(0, 0.12) : rand(0.88, 1), y: 1.05, v: rand(0.05, 0.12), s: rand(6, 12), ph: rand(0, 6), life: 1 });
      }
      const colors = ["#ffb3d1", "#ffd1e3", "#d9c8ff", "#ffe08a"];
      for (let i = floaters.length - 1; i >= 0; i--) {
        const f = floaters[i];
        if (f.kind === "heart") {
          f.y -= f.v / 60;
          if (f.y < -0.05) { floaters.splice(i, 1); continue; }
          ctx.globalAlpha = 0.85;
          ctx.fillStyle = colors[i % colors.length];
          heart(ctx, (f.x + Math.sin(t * 1.5 + f.ph) * 0.01) * W, f.y * H, f.s * u);
          ctx.fill();
        } else {
          f.px += f.vx; f.py += f.vy; f.life -= 0.04;
          if (f.life <= 0) { floaters.splice(i, 1); continue; }
          ctx.globalAlpha = f.life;
          drawEmoji(ctx, "✨", f.px, f.py, f.s * u * 0.6);
        }
      }
      ctx.globalAlpha = 1;
    }

    // petite carte en coin : place de chaque photo, prises ou non
    function drawMiniCard(ctx, W, H, u, highlight = -1) {
      const L = layoutCard(fmt());
      renderCard(cardCtx, L, st.photos, [], THEMES[st.theme], { badges: true, caption });
      const r = fitRect(L.W, L.H, { x: W * 0.8, y: H * 0.06, w: W * 0.17, h: H * 0.5 });
      ctx.save();
      ctx.shadowColor = "rgba(120,40,90,0.35)"; ctx.shadowBlur = 14 * u;
      ctx.drawImage(card, r.x, r.y, r.w, r.h);
      ctx.restore();
      if (highlight >= 0) {
        const c = L.cells[highlight];
        ctx.strokeStyle = THEMES[st.theme].accent;
        ctx.lineWidth = 3 * u;
        roundRect(ctx, r.x + (c.x - 7) * r.s, r.y + (c.y - 7) * r.s, (c.w + 14) * r.s, (c.h + 14) * r.s, 8 * u);
        ctx.stroke();
      }
    }

    function drawFormatPicker(ctx, W, H, u, t) {
      const n = FORMATS.length, slotW = Math.min(W * 0.15, 150 * u), y0 = H * 0.62, h = H * 0.28;
      const x0 = (W - n * slotW) / 2;
      FORMATS.forEach((f, i) => {
        const L = layoutCard(f), sel = i === st.format;
        const area = { x: x0 + i * slotW + slotW * 0.12, y: y0 + h * 0.08, w: slotW * 0.76, h: h * 0.66 };
        const r = fitRect(L.W, L.H, area);
        const bob = sel ? Math.sin(t * 4) * 3 * u : 0;
        ctx.save();
        ctx.globalAlpha = sel ? 1 : 0.7;
        ctx.fillStyle = sel ? THEMES[st.theme].bg : "rgba(255,255,255,0.85)";
        ctx.shadowColor = "rgba(120,40,90,0.3)"; ctx.shadowBlur = (sel ? 16 : 6) * u;
        roundRect(ctx, r.x, r.y + bob, r.w, r.h, 6 * u); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.fillStyle = sel ? THEMES[st.theme].accent : "#e9cfe0";
        for (const c of L.cells) { roundRect(ctx, r.x + c.x * r.s, r.y + bob + c.y * r.s, c.w * r.s, c.h * r.s, 3 * u); ctx.fill(); }
        ctx.restore();
        bubble(ctx, String(i + 1), x0 + (i + 0.5) * slotW, y0 + h * 0.86, (sel ? 12 : 10) * u, u,
               sel ? { bg: THEMES[st.theme].accent, color: "#fff" } : {});
      });
      bubble(ctx, `${FORMATS[st.format].name} · ${photoCount(FORMATS[st.format])} photo${photoCount(FORMATS[st.format]) > 1 ? "s" : ""}`,
             W / 2, y0 - 6 * u, 13 * u, u, { bg: THEMES[st.theme].accent, color: "#fff" });
    }

    function drawCountdown(ctx, W, H, u, t) {
      const left = st.shotAt + COUNTDOWN_S - t;
      const slot = st.queue[0];
      if (slot === undefined) return;
      if (left > 0 && left <= COUNTDOWN_S) {
        const n = Math.ceil(left), k = n - left;   // k : 0 → 1 pendant chaque seconde
        const r = Math.min(W, H) * 0.075 * (1 + 0.25 * (1 - Math.min(1, k * 4)));
        const x = W * 0.12, y = H * 0.17;   // dans un coin : le visage reste dégagé pour la photo
        ctx.save();
        ctx.globalAlpha = 0.9;
        ctx.fillStyle = THEMES[st.theme].accent;
        heart(ctx, x, y, r); ctx.fill();
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#fff";
        ctx.font = ROUND(r * 1.1, "900");
        ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText(String(n), x, y - r * 0.05);
        ctx.restore();
        bubble(ctx, n === 1 ? "Cheese ! 📸" : n === 2 ? "Prends la pose ✌️" : "Prêt·e ?", x, y + r * 1.7, 14 * u, u);
      } else if (left > COUNTDOWN_S) {
        bubble(ctx, st.photos.length > 1 ? `Photo ${slot + 1} / ${st.photos.length}` : "Photo !", W * 0.12, H * 0.17, 16 * u, u);
      }
    }

    function drawCardCentered(ctx, area, u, opts) {
      const L = layoutCard(fmt());
      renderCard(cardCtx, L, st.photos, st.stickers, THEMES[st.theme], { caption, ...opts });
      const r = fitRect(L.W, L.H, area);
      ctx.save();
      ctx.shadowColor = "rgba(120,40,90,0.4)"; ctx.shadowBlur = 24 * u; ctx.shadowOffsetY = 6 * u;
      ctx.drawImage(card, r.x, r.y, r.w, r.h);
      ctx.restore();
      return r;
    }

    function drawStickerUI(ctx, lay, u, t) {
      const { pal, items, swatches, cardR } = lay;
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.82)";
      ctx.shadowColor = "rgba(120,40,90,0.3)"; ctx.shadowBlur = 16 * u;
      roundRect(ctx, pal.x, pal.y - 8 * u, pal.w, pal.h, 22 * u); ctx.fill();
      ctx.restore();
      const hover = st.grabs.map((G) => G.cursor).filter(Boolean);
      for (const it of items) {
        const near = hover.some((c) => Math.hypot(c.x - it.x, c.y - it.y) < it.r * 1.2);
        drawEmoji(ctx, it.e, it.x, it.y + (near ? Math.sin(t * 10) * 2 * u : 0), it.r * (near ? 1.5 : 1.25));
      }
      for (const s of swatches) {
        ctx.fillStyle = s.th.bg;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2); ctx.fill();
        ctx.lineWidth = (s.i === st.theme ? 4 : 2) * u;
        ctx.strokeStyle = s.i === st.theme ? s.th.accent : "rgba(0,0,0,0.15)";
        ctx.stroke();
      }
      // stickers tenus + curseurs
      for (const G of st.grabs) {
        if (!G.cursor) continue;
        if (G.held) drawEmoji(ctx, G.held.e, G.cursor.x, G.cursor.y, G.held.s * cardR.s * 1.1, G.held.rot);
        ctx.save();
        ctx.lineWidth = 3 * u;
        ctx.strokeStyle = G.pinched ? THEMES[st.theme].accent : "#fff";
        ctx.fillStyle = G.pinched ? THEMES[st.theme].accent + "55" : "rgba(255,255,255,0.35)";
        ctx.beginPath(); ctx.arc(G.cursor.x, G.cursor.y, (G.pinched ? 9 : 14) * u, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
      }
    }

    function drawHoldRing(ctx, info, anchor, size, u) {
      if (!info.cand || info.progress <= 0.05 || !anchor) return;
      const label = {
        setup: { thumb: "📸 c'est parti !" },
        review: { thumb: "✨ stickers" },
        stickers: { thumb: "💾 enregistrer" },
        saved: { thumb: "nouvelle carte ♡" },
      }[st.stage]?.[info.cand] ?? (info.cand.startsWith("n")
        ? st.stage === "setup" ? FORMATS[+info.cand.slice(1) - 1]?.name
          : st.stage === "review" && +info.cand.slice(1) <= st.photos.length ? `refaire la photo ${info.cand.slice(1)}` : null
        : null);
      if (!label) return;
      const x = anchor.x, y = anchor.y - size * 1.6;
      drawRing(ctx, x, y, 26 * u, info.progress, THEMES[st.theme].accent, u);
      bubble(ctx, label, x, y + 48 * u, 13 * u, u);
    }

    // sous chaque tête : nom de l'accessoire juste après un changement, et
    // badge du chef d'orchestre quand il y a plusieurs personnes
    function drawPeopleLabels(ctx, u, t) {
      const vis = people.visible(t), chef = people.conductor();
      for (const tr of vis) {
        // sous le menton (le haut de l'écran est pris par le titre), sans descendre sur les formats
        const above = { x: tr.px[10].x, y: Math.min(tr.px[10].y + tr.w * 1.45, ctx.canvas.height * 0.54) };
        if (t - tr.changedAt < 1.8) {
          const a = ACCESSORIES[tr.acc];
          bubble(ctx, `${a.icon} ${a.name}`, above.x, above.y, 11 * u, u);
        } else if (vis.length > 1 && tr === chef) {
          bubble(ctx, "🎬 chef·fe", above.x, above.y, 10 * u, u, { bg: THEMES[st.theme].accent, color: "#fff" });
        }
      }
    }

    // QR code dans la zone, avec son état en dessous
    function drawShare(ctx, area, u) {
      const { state, qr, sent } = st.share, size = Math.min(area.w, area.h * 0.8);
      const cx = area.x + area.w / 2, cy = area.y + area.h * 0.42;
      if (state === "ready") {
        const k = Math.max(1, Math.floor(size / qr.width)), s = qr.width * k;   // modules entiers : QR net
        const x = Math.round(cx - s / 2), y = Math.round(cy - s / 2);
        ctx.save();
        ctx.fillStyle = "#fff";
        ctx.shadowColor = "rgba(120,40,90,0.35)"; ctx.shadowBlur = 14 * u;
        roundRect(ctx, x, y, s, s, 8 * u); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(qr, 4, 4, qr.width - 8, qr.height - 8, x + 4 * k, y + 4 * k, s - 8 * k, s - 8 * k);
        ctx.restore();
      }
      const text = state === "loading" ? "QR code…" : state === "error" ? "QR indisponible (connexion ?)"
        : sent ? `Reçue sur ${sent} téléphone${sent > 1 ? "s" : ""} ♡` : "📱 scanne-moi !";
      bubble(ctx, text, cx, state === "ready" ? cy + size / 2 + 14 * u : cy, 11 * u, u);
    }

    function hint(ctx, text, W, H, u) { bubble(ctx, text, W / 2, H * 0.955, 13 * u, u); }

    const fx = {
      controls: [
        { id: "acc", label: "🙂 accessoires", title: "Accessoire suivant pour chaque visage (A)" },
        { id: "theme", label: "🎨 couleur", title: "Couleur de la carte (T)" },
        { id: "go", label: "👍", title: "Étape suivante (espace)" },
        { id: "download", label: "⬇ télécharger", title: "Télécharger la photocard (D)" },
        { id: "qr", label: "📱 QR", title: "Enregistrer la carte et afficher son QR code (Q)" },
        { id: "undo", label: "↶ sticker", title: "Retirer le dernier sticker (Z)" },
        { id: "reset", label: "↺", title: "Recommencer (R)" },
      ],
      onControl(id) { fx.onKey({ acc: "a", theme: "t", go: " ", download: "d", qr: "q", undo: "z", reset: "r" }[id]); },
      onKey(key) {
        const t = performance.now() / 1000;
        if (st.stage === "shoot") return;
        if (key === " ") act("thumb", t);
        else if (/^[1-6]$/.test(key)) act(`n${key}`, t);
        else if (key === "a") people.cycleAll(t);
        else if (key === "q") {   // raccourci vers l'écran de fin
          if (st.stage === "setup") blip(220, 0.12);
          else if (st.stage !== "saved") save(t);
        }
        else if (st.stage === "saved" && (key === "t" || key === "z")) blip(220, 0.12);   // carte figée : c'est elle que le QR partage
        else if (key === "t") st.theme = (st.theme + 1) % THEMES.length;
        else if (key === "d") {
          if (st.stage === "setup") blip(220, 0.12);   // pas encore de photos
          else { downloadCard(); blip(784, 0.1); }
        }
        else if (key === "z") st.stickers.pop();
        else if (key === "r") { reset(); st.stageAt = t; }
      },

      frame({ ctx, source, W, H, u, now, hands, face }) {
        const t = now / 1000;
        people.update(face?.all ?? (face ? [face.px] : null), t);
        const infos = people.assign(hands);
        const ctrl = biggest2(people.controllers(infos, stepKey));   // mains du chef d'orchestre
        const read = { key: stepKey(ctrl), anchor: ctrl[0]?.c, size: ctrl[0]?.size };

        // gestes : jamais pendant les photos ; le pincement remplace les doigts en mode stickers
        let info = { progress: 0 }, love = null;
        if (st.stage !== "shoot") {
          const key = st.stage === "stickers" && read.key?.startsWith("n") ? null : read.key;
          info = hold.update(key, t);
          if (info.fire) act(info.fire, t);
          if (st.stage === "setup" || st.stage === "review") {
            love = people.updateLove(infos, isLove, t);
            if (love?.progress >= 1) blip(990, 0.06);
          }
        } else hold.update(read.key, t);   // suivi seulement, sans effet
        if (st.stage === "shoot") updateShoot(source, W, H, t);

        // caméra + accessoires (étapes en direct) ; caméra floutée derrière la carte sinon
        const live = st.stage === "setup" || st.stage === "shoot";
        if (live) {
          ctx.drawImage(source, 0, 0);
          drawAccessories(ctx, t);
          if (st.stage === "setup") drawPeopleLabels(ctx, u, t);
        } else {
          blurCtx.drawImage(source, -8, -8, blur.width + 16, blur.height + 16);   // marge : bords non assombris
          ctx.drawImage(blur, 0, 0, W, H);
          ctx.fillStyle = THEMES[st.theme].bg + "aa";
          ctx.fillRect(0, 0, W, H);
        }
        drawFloaters(ctx, W, H, u, t);

        if (st.stage === "setup") {
          bubble(ctx, "Photobooth ♡", W / 2, H * 0.08, 22 * u, u, { bg: THEMES[st.theme].accent, color: "#fff" });
          drawFormatPicker(ctx, W, H, u, t);
          hint(ctx, "1 à 6 doigts : format · 🤟 : ton accessoire · 👍 : c'est parti !", W, H, u);
        } else if (st.stage === "shoot") {
          drawMiniCard(ctx, W, H, u, st.queue[0] ?? -1);
          drawCountdown(ctx, W, H, u, t);
        } else if (st.stage === "review") {
          drawCardCentered(ctx, { x: W * 0.05, y: H * 0.06, w: W * 0.9, h: H * 0.8 }, u, { badges: true });
          hint(ctx, `1 à ${st.photos.length} doigts : refaire une photo · 🤟 : ton accessoire · 👍 : stickers`, W, H, u);
        } else if (st.stage === "stickers") {
          const lay = stickerLayout(W, H);
          updateStickers([...infos].sort((a, b) => a.c.x - b.c.x), lay);   // toutes les mains, pas seulement le chef
          drawCardCentered(ctx, lay.cardR, u);
          drawStickerUI(ctx, lay, u, t);
          hint(ctx, "🤏 pince un sticker, relâche-le sur la carte · 👍 : enregistrer", W, H, u);
        } else if (st.stage === "saved") {
          const k = clamp01((t - st.stageAt) / 0.5);
          const portrait = H > W, y = H * 0.15 - (1 - k) * 20 * u;   // QR sous la carte (portrait) ou à côté
          drawCardCentered(ctx, portrait ? { x: W * 0.1, y: H * 0.12 - (1 - k) * 20 * u, w: W * 0.8, h: H * 0.47 } : { x: W * 0.05, y, w: W * 0.5, h: H * 0.7 }, u);
          drawShare(ctx, portrait ? { x: W * 0.1, y: H * 0.61, w: W * 0.8, h: H * 0.3 } : { x: W * 0.58, y: H * 0.17, w: W * 0.36, h: H * 0.7 }, u);
          bubble(ctx, "Enregistrée ♡", W / 2, H * 0.07, 20 * u, u, { bg: THEMES[st.theme].accent, color: "#fff" });
          hint(ctx, "📱 garde cette page ouverte pendant le transfert · 👍 : nouvelle carte", W, H, u);
        }

        drawHoldRing(ctx, info, read.anchor, read.size, u);
        if (love && love.progress > 0.05 && love.progress < 1) {
          const x = love.at.x, y = love.at.y - love.size * 1.6;
          drawRing(ctx, x, y, 26 * u, love.progress, THEMES[st.theme].accent, u);
          bubble(ctx, "ton accessoire", x, y + 48 * u, 13 * u, u);
        }

        if (st.flash > 0) {
          ctx.fillStyle = `rgba(255,255,255,${st.flash})`;
          ctx.fillRect(0, 0, W, H);
          st.flash = Math.max(0, st.flash - 0.08);
        }
      },
    };
    return fx;
  },
};
