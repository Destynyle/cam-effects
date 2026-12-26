/*
 * 2026 → 2027 — effet « 6 7 » du Nouvel An
 * ─────────────────────────────────────────
 * « 2026 » en haut de l'écran. Un 6 rempli d'or liquide flotte au-dessus de la
 * main de gauche, un 7 vide au-dessus de celle de droite. Le geste « 6 7 »
 * (deux mains qui montent et descendent en alternance) fait couler l'or du 6
 * vers le 7 en un filet continu ; en haut, le 7 pousse par en dessous et
 * remplace le 6 de 2026 (compteur). Quand le 7 est plein : 2027, BONNE ANNÉE,
 * feux d'artifice, et les mains en tirent aussi. La guirlande du haut s'attrape en
 * pinçant et se pousse du bout des doigts. R (ou le bouton) pour recommencer.
 * Les briques graphiques sont dans new_year_fx.js.
 */

import { rand, sans, rgb, glow, clamp01, approach, palmCenter, handSize } from "./common.js";
import {
  GOLD, GOLD_LIGHT, GOLD_DARK, DIGIT_FONT, goldGradient,
  createLiquid, createGlass, drawStream, createParticles, createGarland,
} from "./new_year_fx.js";

const FILL_TRAVEL = 34;   // déplacement en opposition (en tailles de main) pour tout transvaser
const CELEBRATE_S = 9;    // durée de la fête avant le rappel « recommencer »

// texte centré lisible sur la caméra
function caption(ctx, text, x, y, px, u) {
  ctx.save();
  ctx.font = sans(px, "600");
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.shadowColor = "rgba(0,0,0,0.7)";
  ctx.shadowBlur = 8 * u;
  ctx.fillText(text, x, y);
  ctx.restore();
}

function drawVignette(ctx, W, H) {
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
  g.addColorStop(0, "rgba(30,0,60,0)");
  g.addColorStop(1, "rgba(25,0,50,0.55)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// les deux plus grandes mains (la personne au premier plan), de gauche à droite
function pickHands(hands) {
  const list = (hands || []).map((h) => ({ c: palmCenter(h.px), size: handSize(h.px) }))
    .sort((a, b) => b.size - a.size).slice(0, 2).sort((a, b) => a.c.x - b.c.x);
  const two = list.length === 2 && Math.abs(list[0].c.x - list[1].c.x) > (list[0].size + list[1].size) * 0.6;
  return { list, two };
}

export default {
  id: "new_year_67",
  label: "2026 → 2027",
  help: "Montre tes deux mains, paumes vers le haut : un 6 rempli d'or sur une main, un 7 vide sur l'autre.<br>" +
        "Fais le geste <b>6 7</b> (les mains montent et descendent en alternance) pour verser l'or du 6 dans le 7 " +
        "et passer en 2027 ! Ensuite, lance tes mains vers le haut pour tirer des feux d'artifice. Pince la guirlande pour la tirer ! R pour recommencer.",
  needs: { hands: true },

  create() {
    const glass6 = createGlass(), glass7 = createGlass();
    const liq6 = createLiquid(), liq7 = createLiquid();
    const particles = createParticles();
    const garland = createGarland();
    let st;

    function reset() {
      st = {
        progress: 0,      // 0 = 2026, 1 = 2027 (valeur réelle)
        shown: 0,         // progression lissée pour l'affichage
        prevY: null,      // { yL, yR } image précédente
        pumping: 0,       // intensité du geste (lissée)
        flow: 0,          // débit du filet d'or (lissé)
        dropAcc: 0,
        relDir: 0,        // sens du mouvement relatif des mains (pops 6 / 7)
        relAcc: 0,
        digits: null,     // positions des chiffres au-dessus des mains (gardées si elles sortent)
        digitsAlpha: 0,
        doneAt: 0,
        launchers: [],    // par main : { prev, next } pour les tirs de feux d'artifice
      };
      particles.reset();
    }
    reset();

    // ── geste 6 7 : mains qui bougent en sens opposé → avance du transvasement ──
    function trackGesture(list, u, t, W, H) {
      const size = (list[0].size + list[1].size) / 2;
      const yL = list[0].c.y, yR = list[1].c.y;
      let pump = 0, dL = 0, dR = 0;
      if (st.prevY) {
        dL = (yL - st.prevY.yL) / size;
        dR = (yR - st.prevY.yR) / size;
        if (dL * dR < 0) {
          const travel = Math.min(Math.abs(dL), Math.abs(dR), 0.5);
          if (travel > 0.008) pump = travel;
        }
        popOnReversal(dL - dR, u);
      }
      st.prevY = { yL, yR };
      if (pump) {
        st.progress = Math.min(1, st.progress + pump / FILL_TRAVEL * 2);
        if (st.progress >= 1) {
          st.doneAt = t;
          for (let i = 0; i < 5; i++) particles.burst(rand(W * 0.15, W * 0.85), rand(H * 0.15, H * 0.5), u, 100);
        }
      }
      return { pump, dL, dR };
    }

    // à chaque changement de sens : « 6 » ou « 7 » jaillit de la main qui monte
    function popOnReversal(rel, u) {
      if (Math.abs(rel) <= 0.02) return;
      const dir = Math.sign(rel);   // > 0 : la gauche descend, la droite monte
      if (dir !== st.relDir) {
        if (st.relAcc > 0.35 && st.digits) {
          const d = st.digits[dir > 0 ? 1 : 0];
          particles.pop(dir > 0 ? "7" : "6", d.x, d.y - d.size * 0.7, u);
          st.relAcc = 0;
        }
        st.relDir = dir;
      }
      st.relAcc += Math.abs(rel);
    }

    // ── 6 et 7 en verre au-dessus des mains, filet d'or entre les deux ──
    function drawHandDigits(ctx, two, u, t) {
      const [a, b] = st.digits;
      const p = st.shown, shine = 0.8 + st.pumping;
      ctx.save();
      ctx.globalAlpha = st.digitsAlpha;
      const g6 = glass6(ctx, "6", a.x, a.y, a.size, 1 - p, t, liq6, u, shine);
      const g7 = glass7(ctx, "7", b.x, b.y, b.size, p, t + 1.7, liq7, u, shine);
      if (two && st.flow > 0.03) {
        const from = { x: g6.x + g6.w * 0.68, y: g6.top + a.size * 0.02 };
        const to = { x: g7.x + g7.w * 0.42, y: Math.max(g7.top, g7.surfY - b.size * 0.02) };
        const width = Math.max(4 * u, a.size * 0.06) * (0.4 + 0.6 * st.flow);
        const at = drawStream(ctx, from, to, width, t, u, st.flow);
        for (st.dropAcc += st.flow * 0.6; st.dropAcc > 1; st.dropAcc--) {
          const q = at(rand(0.1, 0.95));
          particles.drop(q.x + rand(-4, 4) * u, q.y, rand(-0.6, 0.6) * u, rand(-0.5, 0.8) * u, u);
        }
        if (Math.random() < st.flow) {
          particles.splash(to.x, to.y, u, 2);
          liq7.poke(0.42, -0.02 * st.flow);
          liq6.poke(0.68, 0.015 * st.flow);
        }
        if (Math.random() < st.flow * 0.5) particles.sparkle(b.x, b.y, u, 1, b.size * 0.5);
      }
      ctx.restore();
    }

    // ── 2026 → 2027 : le 7 pousse par en dessous et remplace le 6 ──
    function drawYear(ctx, W, H, u, t, done) {
      const p = st.shown;
      const ys = 0.2 * H, fs = Math.min(W * 0.2, H * 0.22);
      ctx.save();
      ctx.font = DIGIT_FONT(fs);
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.lineJoin = "round";
      ctx.lineWidth = 7 * u;
      const wPre = ctx.measureText("202").width, wDigit = ctx.measureText("6").width;
      const x0 = (W - wPre - wDigit) / 2;
      const fill = done ? goldGradient(ctx, ys - fs / 2, ys + fs / 2) : "#fff";

      ctx.strokeStyle = done ? "rgba(110,55,0,0.55)" : "rgba(0,0,0,0.35)";
      if (done) { ctx.shadowColor = rgb(GOLD, 0.9); ctx.shadowBlur = (30 + 10 * Math.sin(t * 5)) * u; }
      ctx.strokeText("202", x0, ys);
      ctx.shadowBlur = 0;
      ctx.fillStyle = fill;
      ctx.fillText("202", x0, ys);

      // fenêtre du dernier chiffre (compteur)
      const cellH = fs * 1.02, dx = x0 + wPre;
      ctx.beginPath();
      ctx.rect(dx - fs * 0.05, ys - cellH / 2, wDigit + fs * 0.1, cellH);
      ctx.clip();
      const bounce = done ? Math.sin(clamp01((t - st.doneAt) / 0.35) * Math.PI) * fs * 0.06 : 0;
      const y6 = ys - p * cellH - bounce, y7 = ys + (1 - p) * cellH - bounce;
      ctx.strokeText("6", dx, y6);
      ctx.strokeText("7", dx, y7);
      ctx.fillText("6", dx, y6);
      ctx.fillStyle = done ? fill : rgb(GOLD_LIGHT);
      ctx.fillText("7", dx, y7);
      ctx.restore();

      // barre de progression dorée
      if (!done && p > 0.005) {
        const bw = W * 0.3, bx = (W - bw) / 2, by = ys + fs * 0.62;
        ctx.fillStyle = "rgba(255,255,255,0.2)";
        ctx.fillRect(bx, by, bw, 5 * u);
        const pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
        pg.addColorStop(0, rgb(GOLD_DARK)); pg.addColorStop(1, rgb(GOLD_LIGHT));
        ctx.fillStyle = pg;
        ctx.fillRect(bx, by, bw * p, 5 * u);
      }
    }

    // ── après la fin : paumes lumineuses qui tirent des fusées ──
    function launchFromHands(ctx, list, H, u, t) {
      list.forEach(({ c, size }, i) => {
        const L = st.launchers[i] || (st.launchers[i] = { prev: null, next: 0 });
        const vx = L.prev ? (c.x - L.prev.x) / size : 0, vy = L.prev ? (c.y - L.prev.y) / size : 0;
        L.prev = c;
        ctx.globalCompositeOperation = "lighter";
        glow(ctx, c.x, c.y, size * (0.9 + 0.1 * Math.sin(t * 8 + i)), GOLD_LIGHT, 0.55);
        ctx.globalCompositeOperation = "source-over";
        if (Math.random() < 0.4) particles.sparkle(c.x, c.y, u, 1, size * 0.4);
        // lancer vers le haut = tir immédiat ; sinon une fusée de temps en temps
        const flick = vy < -0.06;
        if (t > L.next && (flick || t > L.next + 0.9)) {
          const speed = rand(9, 12) * u * (flick ? 1.2 : 1);
          const vxr = (Math.max(-4, Math.min(4, vx * 40)) + rand(-0.8, 0.8)) * u;
          particles.rocket(c.x, c.y, vxr, -speed, Math.max(H * 0.08, c.y - rand(H * 0.3, H * 0.6)));
          particles.splash(c.x, c.y, u, 6);
          L.next = t + (flick ? 0.25 : rand(0.6, 1.2));
        }
      });
      st.launchers.length = list.length;
    }

    function drawGreeting(ctx, W, H, u, t) {
      const k = clamp01((t - st.doneAt) / 0.6);
      const pop = 1 + 0.25 * Math.sin(k * Math.PI) + 0.04 * Math.sin(t * 4);
      const big = Math.min(W * 0.13, H * 0.17);
      ctx.save();
      ctx.translate(W / 2, H * 0.58);
      ctx.rotate(0.03 * Math.sin(t * 2));
      ctx.scale(pop * k, pop * k);
      ctx.font = DIGIT_FONT(big);
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.shadowColor = rgb(GOLD, 0.9);
      ctx.shadowBlur = 30 * u;
      ctx.fillStyle = goldGradient(ctx, -big / 2, big / 2);
      ctx.fillText("BONNE ANNÉE", 0, 0);
      ctx.shadowBlur = 0;
      ctx.lineWidth = 2 * u;
      ctx.strokeStyle = "rgba(120,60,0,0.6)";
      ctx.strokeText("BONNE ANNÉE", 0, 0);
      ctx.font = sans(Math.min(W * 0.05, H * 0.07), "700");
      ctx.fillStyle = "#fff";
      ctx.fillText("🥂 2027 🥂", 0, big * 0.85);
      ctx.restore();
      if (Math.random() < 0.3) particles.sparkle(W / 2 + rand(-W * 0.35, W * 0.35), H * 0.58, u, 1, H * 0.06);
      if (t - st.doneAt > CELEBRATE_S) caption(ctx, "R ou ↺ pour recommencer", W / 2, H * 0.94, 15 * u, u);
    }

    const fx = {
      controls: [{ id: "reset", label: "↺ recommencer", title: "Revenir à 2026 (R)" }],
      onControl(id) { if (id === "reset") reset(); },
      onKey(key) { if (key === "r") reset(); },

      frame({ ctx, source, W, H, u, now, hands }) {
        const t = now / 1000;
        const { list, two } = pickHands(hands);
        const done = st.progress >= 1;
        const pouring = two && !done;

        // état
        const g = pouring ? trackGesture(list, u, t, W, H) : { pump: 0, dL: 0, dR: 0 };
        if (!pouring) st.prevY = null;
        st.pumping = approach(st.pumping, Math.min(1, g.pump * 12), 0.15);
        st.flow = approach(st.flow, g.pump ? 1 : 0, g.pump ? 0.3 : 0.06);
        st.shown = done ? Math.min(1, approach(st.shown, 1, 0.12) + 0.02) : approach(st.shown, st.progress, 0.12);
        st.digitsAlpha = approach(st.digitsAlpha, pouring ? 1 : 0, 0.15);
        if (two) st.digits = list.map(({ c, size }) => ({ x: c.x, y: c.y - size * 1.35, size: Math.max(70 * u, size * 1.9) }));
        liq6.slosh(g.dL * 0.05); liq7.slosh(g.dR * 0.05);   // les mains secouent le liquide
        liq6.step(); liq7.step();

        // rendu
        ctx.drawImage(source, 0, 0);
        drawVignette(ctx, W, H);
        garland.update(W, H, u, hands || []);
        garland.draw(ctx, u, t, done);
        if (st.digits && st.digitsAlpha > 0.02) drawHandDigits(ctx, two, u, t);
        drawYear(ctx, W, H, u, t, done);
        if (!done) {
          const hint = !two ? "Montre tes deux mains, paumes vers le haut 🙌"
            : st.shown < 0.04 && st.pumping < 0.1 ? "Fais le geste 6 7 : monte une main, descends l'autre… et alterne !" : null;
          if (hint) caption(ctx, hint, W / 2, H * 0.92, 17 * u, u);
        } else launchFromHands(ctx, list, H, u, t);
        particles.update(ctx, W, H, u, t, done);
        if (done) drawGreeting(ctx, W, H, u, t);
      },
    };
    return fx;
  },
};
