/*
 * 2026 → 2027 — effet « 6 7 » du Nouvel An
 * ─────────────────────────────────────────
 * « 2026 » en haut de l'écran. Un 6 rempli d'or liquide flotte au-dessus de la
 * main de gauche, un 7 vide au-dessus de celle de droite. Le geste « 6 7 »
 * (deux mains qui montent et descendent en alternance) fait couler l'or du 6
 * vers le 7 en un filet continu ; en haut, le 7 pousse par en dessous et
 * remplace le 6 de 2026 (compteur). Quand le 7 est plein : 2027, BONNE ANNÉE,
 * feux d'artifice. R (ou le bouton) pour recommencer.
 */

import { circle, rand, sans } from "./common.js";

const GOLD = [255, 200, 60];
const GOLD_LIGHT = [255, 240, 170];
const GOLD_DARK = [190, 115, 10];
const FILL_TRAVEL = 34;   // déplacement en opposition (en tailles de main) pour tout transvaser
const CELEBRATE_S = 9;    // durée de la fête avant le rappel « recommencer »
const FESTIVE = [[255, 205, 70], [255, 80, 120], [80, 200, 255], [180, 120, 255], [110, 255, 160], [255, 140, 40]];

const rgba = ([r, g, b], a) => `rgba(${r},${g},${b},${a})`;
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const DIGIT_FONT = (px) => sans(px, "900");
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

function palmCenter(px) {
  const ids = [0, 5, 9, 13, 17];
  let x = 0, y = 0;
  for (const i of ids) { x += px[i].x; y += px[i].y; }
  return { x: x / ids.length, y: y / ids.length };
}
const handSize = (px) => Math.hypot(px[9].x - px[0].x, px[9].y - px[0].y);

function star(ctx, x, y, r) {   // étincelle à 4 branches
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
}

// ── Surface liquide : colonnes reliées par des ressorts (vagues, ballottement) ─
function createLiquid(n = 48) {
  const h = new Float32Array(n), v = new Float32Array(n), tmp = new Float32Array(n);
  return {
    n, h,
    step() {
      for (let i = 0; i < n; i++) { v[i] += -h[i] * 0.025; v[i] *= 0.982; }
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < n; i++) {
          const l = h[Math.max(0, i - 1)], r = h[Math.min(n - 1, i + 1)];
          tmp[i] = (l + r - 2 * h[i]) * 0.12;
        }
        for (let i = 0; i < n; i++) v[i] += tmp[i];
      }
      for (let i = 0; i < n; i++) h[i] = Math.max(-0.12, Math.min(0.12, h[i] + v[i]));
    },
    slosh(amount) { for (let i = 0; i < n; i++) v[i] += amount * (i / (n - 1) - 0.5); },
    poke(fx, amount) {   // fx = position 0..1
      const c = fx * (n - 1);
      for (let i = 0; i < n; i++) v[i] += amount * Math.exp(-((i - c) ** 2) / 6);
    },
  };
}

// ── Chiffre en verre rempli d'or liquide ────────────────────────────────────
function createGlass() {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  const glitter = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.5, 1.4), ph: rand(0, 6) }));
  return function draw(ctx, ch, x, y, size, level, t, liquid, u, glow = 1) {
    const w = Math.ceil(size * 0.9), h = Math.ceil(size * 1.15);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else g.clearRect(0, 0, w, h);
    g.font = DIGIT_FONT(size);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const cx = w / 2, cy = h / 2 + size * 0.04;
    const top = h * 0.1, bottom = h * 0.92;

    let surfY = bottom;
    if (level > 0.002) {
      surfY = bottom - (bottom - top) * level;
      const surface = [];
      for (let i = 0; i < liquid.n; i++) {
        const xx = (i / (liquid.n - 1)) * w;
        surface.push({ x: xx, y: surfY + liquid.h[i] * size + Math.sin(xx / w * 7 + t * 2.4) * size * 0.006 });
      }
      // corps : or profond → or brillant près de la surface
      const grad = g.createLinearGradient(0, surfY - size * 0.05, 0, bottom);
      grad.addColorStop(0, rgba(GOLD_LIGHT, 1));
      grad.addColorStop(0.18, rgba(GOLD, 1));
      grad.addColorStop(0.7, rgba([225, 150, 25], 1));
      grad.addColorStop(1, rgba(GOLD_DARK, 1));
      g.fillStyle = grad;
      g.beginPath();
      g.moveTo(0, h);
      for (const p of surface) g.lineTo(p.x, p.y);
      g.lineTo(w, h);
      g.closePath();
      g.fill();

      // reflets métalliques qui glissent en diagonale
      g.save();
      g.clip();
      for (let k = 0; k < 2; k++) {
        const off = ((t * 0.25 + k * 0.5) % 1) * w * 2 - w * 0.5;
        const sg = g.createLinearGradient(off - w * 0.25, 0, off + w * 0.25, h);
        sg.addColorStop(0, "rgba(255,255,255,0)");
        sg.addColorStop(0.5, `rgba(255,255,240,${k ? 0.22 : 0.38})`);
        sg.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = sg;
        g.fillRect(0, 0, w, h);
      }
      // paillettes qui scintillent dans l'or
      for (const s of glitter) {
        const gy = surfY + (bottom - surfY) * s.y;
        const a = Math.max(0, Math.sin(t * 4 + s.ph * 3));
        if (a < 0.3) continue;
        g.fillStyle = `rgba(255,255,255,${a * 0.9})`;
        star(g, s.x * w, gy, size * 0.018 * s.s * a);
      }
      g.restore();

      // liseré lumineux de la surface
      g.lineWidth = Math.max(1.5, size * 0.012);
      g.strokeStyle = "rgba(255,255,230,0.95)";
      g.beginPath();
      surface.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
      g.stroke();
    }
    // on garde le liquide dans la forme du chiffre, verre teinté derrière
    g.globalCompositeOperation = "destination-in";
    g.fillStyle = "#000";
    g.fillText(ch, cx, cy);
    g.globalCompositeOperation = "destination-over";
    g.fillStyle = "rgba(255,250,235,0.16)";
    g.fillText(ch, cx, cy);
    g.globalCompositeOperation = "source-over";

    // contour doré
    const og = g.createLinearGradient(0, 0, 0, h);
    og.addColorStop(0, "rgba(255,255,255,0.98)");
    og.addColorStop(0.5, rgba(GOLD_LIGHT, 0.95));
    og.addColorStop(1, rgba(GOLD, 0.95));
    g.lineWidth = Math.max(2, size * 0.022);
    g.strokeStyle = og;
    g.strokeText(ch, cx, cy);

    ctx.save();
    ctx.shadowColor = rgba(GOLD, 0.75 * glow);
    ctx.shadowBlur = 24 * u * glow;
    ctx.drawImage(c, x - w / 2, y - h / 2);
    ctx.restore();
    return { x: x - w / 2, y: y - h / 2, w, h, surfY: y - h / 2 + surfY, top: y - h / 2 + top };
  };
}

// ── Filet d'or entre les deux chiffres ──────────────────────────────────────
function drawStream(ctx, a, b, width, t, u, flow) {
  const mx = (a.x + b.x) / 2;
  const lift = Math.abs(b.x - a.x) * 0.35 + 30 * u;
  const my = Math.min(a.y, b.y) - lift;
  const path = () => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y); };
  ctx.save();
  ctx.lineCap = "round";
  ctx.globalAlpha = flow;
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = rgba(GOLD, 0.25); ctx.lineWidth = width * 3; path(); ctx.stroke();
  ctx.globalCompositeOperation = "source-over";
  const grad = ctx.createLinearGradient(a.x, my, a.x, Math.max(a.y, b.y));
  grad.addColorStop(0, rgba(GOLD_LIGHT, 1)); grad.addColorStop(1, rgba([230, 150, 25], 1));
  ctx.strokeStyle = grad; ctx.lineWidth = width; path(); ctx.stroke();
  // reflets qui filent le long du filet
  ctx.setLineDash([width * 0.8, width * 2.2]);
  ctx.lineDashOffset = -t * 260 * u;
  ctx.strokeStyle = "rgba(255,255,235,0.9)"; ctx.lineWidth = width * 0.35; path(); ctx.stroke();
  ctx.setLineDash([]);
  ctx.restore();
  // point sur la courbe (pour les gouttes)
  return (k) => ({
    x: (1 - k) ** 2 * a.x + 2 * (1 - k) * k * mx + k * k * b.x,
    y: (1 - k) ** 2 * a.y + 2 * (1 - k) * k * my + k * k * b.y,
  });
}

// ── Particules : feux d'artifice, confettis, paillettes, éclaboussures, pops ─
function createParticles() {
  const parts = [];
  let nextBurst = 0;
  return {
    parts,
    reset() { parts.length = 0; nextBurst = 0; },
    burst(x, y, u, n = 80) {
      const col = pick(FESTIVE), col2 = pick(FESTIVE);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(-0.05, 0.05), s = rand(2, 6.5) * u;
        parts.push({ kind: "spark", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: rand(0.008, 0.016),
                     col: i % 3 ? col : col2, r: rand(1.5, 3) * u, px: x, py: y });
      }
      parts.push({ kind: "flash", x, y, life: 1, decay: 0.08, r: 60 * u, col });
    },
    rocketFrom(x, y, vx, vy, targetY) {   // fusée tirée depuis une main
      parts.push({ kind: "rocket", x, y, vx, vy, life: 1, decay: 0, col: pick(FESTIVE), targetY });
    },
    rocket(W, H, u) {
      parts.push({ kind: "rocket", x: rand(W * 0.15, W * 0.85), y: H + 5, vx: rand(-0.6, 0.6) * u, vy: -rand(9, 12) * u,
                   life: 1, decay: 0, col: pick(FESTIVE), targetY: rand(H * 0.12, H * 0.45) });
    },
    confetti(W, u, n) {
      for (let i = 0; i < n; i++) {
        parts.push({ kind: "confetti", x: rand(0, W), y: -10 * u, vx: rand(-1, 1) * u, vy: rand(1.5, 3.5) * u, life: 1,
                     decay: 0.003, col: pick(FESTIVE), r: rand(3, 6) * u, rot: rand(0, 6), vr: rand(-0.2, 0.2) });
      }
    },
    glitter(W, H, u) {   // poussière d'or ambiante
      parts.push({ kind: "glitter", x: rand(0, W), y: rand(-20, H * 0.3), vx: rand(-0.2, 0.2) * u, vy: rand(0.3, 0.9) * u,
                   life: 1, decay: rand(0.003, 0.007), r: rand(2, 4.5) * u, ph: rand(0, 6) });
    },
    splash(x, y, u, n) {
      for (let i = 0; i < n; i++) {
        parts.push({ kind: "drop", x, y, vx: rand(-2, 2) * u, vy: -rand(1.5, 4) * u, life: 1, decay: rand(0.03, 0.05), r: rand(1.5, 3.5) * u });
      }
    },
    sparkle(x, y, u, n, spread) {
      for (let i = 0; i < n; i++) {
        parts.push({ kind: "glitter", x: x + rand(-spread, spread), y: y + rand(-spread, spread), vx: rand(-0.5, 0.5) * u,
                     vy: rand(-1, 0) * u, life: 1, decay: rand(0.02, 0.04), r: rand(3, 7) * u, ph: rand(0, 6) });
      }
    },
    pop(text, x, y, u) { parts.push({ kind: "pop", text, x, y, vx: 0, vy: -1.6 * u, life: 1, decay: 0.022, r: 34 * u }); },

    update(ctx, W, H, u, t, celebrate) {
      if (celebrate && t > nextBurst) { this.rocket(W, H, u); nextBurst = t + rand(0.2, 0.55); }
      if (celebrate) this.confetti(W, u, Math.random() < 0.5 ? 2 : 1);
      if (Math.random() < (celebrate ? 0.6 : 0.35)) this.glitter(W, H, u);

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.px = p.x; p.py = p.y;
        p.x += p.vx || 0; p.y += p.vy || 0; p.life -= p.decay;
        if (p.kind === "spark") { p.vy += 0.07 * u; p.vx *= 0.975; p.vy *= 0.975; }
        else if (p.kind === "drop") p.vy += 0.25 * u;
        else if (p.kind === "confetti") { p.rot += p.vr; p.vx += Math.sin(t * 3 + i) * 0.03 * u; }
        else if (p.kind === "rocket") {
          if (p.y <= p.targetY) { this.burst(p.x, p.y, u, 90); p.life = 0; }
          else if (Math.random() < 0.7) parts.push({ kind: "drop", x: p.x, y: p.y, vx: rand(-0.6, 0.6) * u, vy: rand(0, 1) * u,
                                                    life: 0.8, decay: 0.05, r: rand(1, 2.2) * u });
        }
        if (p.life <= 0 || p.y > H + 30 * u) parts.splice(i, 1);
      }

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      for (const p of parts) {
        if (p.kind === "spark") {
          ctx.strokeStyle = rgba(p.col, p.life); ctx.lineWidth = p.r;
          ctx.beginPath(); ctx.moveTo(p.px - p.vx * 2, p.py - p.vy * 2); ctx.lineTo(p.x, p.y); ctx.stroke();
        } else if (p.kind === "flash") {
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * (2 - p.life));
          g.addColorStop(0, rgba([255, 255, 255], p.life * 0.8)); g.addColorStop(1, rgba(p.col, 0));
          ctx.fillStyle = g; circle(ctx, p.x, p.y, p.r * (2 - p.life)); ctx.fill();
        } else if (p.kind === "rocket") {
          ctx.fillStyle = rgba(GOLD_LIGHT, 1); circle(ctx, p.x, p.y, 3.5 * u); ctx.fill();
          ctx.strokeStyle = rgba(GOLD, 0.7); ctx.lineWidth = 3 * u;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 4, p.y - p.vy * 4); ctx.stroke();
        } else if (p.kind === "glitter") {
          const tw = 0.5 + 0.5 * Math.sin(t * 6 + p.ph);
          ctx.fillStyle = rgba(GOLD_LIGHT, Math.min(1, p.life * 1.5) * tw);
          star(ctx, p.x, p.y, p.r * (0.4 + 0.6 * tw));
        } else if (p.kind === "drop") {
          ctx.fillStyle = rgba(GOLD, p.life); circle(ctx, p.x, p.y, p.r); ctx.fill();
        }
      }
      ctx.globalCompositeOperation = "source-over";
      for (const p of parts) {
        if (p.kind === "confetti") {
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
          ctx.scale(1, Math.abs(Math.sin(p.rot * 2)) + 0.2);
          ctx.fillStyle = rgba(p.col, Math.min(1, p.life * 2));
          ctx.fillRect(-p.r, -p.r * 0.4, p.r * 2, p.r * 0.8);
          ctx.restore();
        } else if (p.kind === "pop") {
          const s = 1 + (1 - p.life) * 0.6;
          ctx.font = DIGIT_FONT(p.r * s); ctx.textAlign = "center"; ctx.textBaseline = "middle";
          ctx.lineWidth = 4 * u; ctx.strokeStyle = `rgba(80,30,0,${p.life * 0.7})`;
          ctx.strokeText(p.text, p.x, p.y);
          ctx.fillStyle = rgba(GOLD_LIGHT, p.life); ctx.fillText(p.text, p.x, p.y);
        }
      }
      ctx.restore();
    },
  };
}

// guirlande lumineuse en haut de l'écran
function drawGarland(ctx, W, H, u, t, party) {
  const sag = H * 0.035, step = 46 * u, y0 = 6 * u;
  const yAt = (x) => y0 + sag * Math.sin(Math.PI * x / W);
  ctx.strokeStyle = "rgba(30,40,30,0.9)"; ctx.lineWidth = 2 * u;
  ctx.beginPath();
  for (let x = 0; x <= W; x += 10) x ? ctx.lineTo(x, yAt(x)) : ctx.moveTo(x, yAt(x));
  ctx.stroke();
  ctx.globalCompositeOperation = "lighter";
  let i = 0;
  for (let x = step / 2; x < W; x += step, i++) {
    const col = FESTIVE[i % FESTIVE.length];
    const on = 0.45 + 0.55 * Math.max(0, Math.sin(t * (party ? 9 : 3) + i * 1.7));
    const y = yAt(x) + 7 * u;
    const g = ctx.createRadialGradient(x, y, 0, x, y, 18 * u);
    g.addColorStop(0, rgba(col, 0.7 * on)); g.addColorStop(1, rgba(col, 0));
    ctx.fillStyle = g; circle(ctx, x, y, 18 * u); ctx.fill();
    ctx.fillStyle = rgba(col, 0.6 + 0.4 * on); circle(ctx, x, y, 4.5 * u); ctx.fill();
  }
  ctx.globalCompositeOperation = "source-over";
}

export default {
  id: "new_year_67",
  label: "2026 → 2027",
  help: "Montre tes deux mains, paumes vers le haut : un 6 rempli d'or sur une main, un 7 vide sur l'autre.<br>" +
        "Fais le geste <b>6 7</b> (les mains montent et descendent en alternance) pour verser l'or du 6 dans le 7 " +
        "et passer en 2027 ! Ensuite, lance tes mains vers le haut pour tirer des feux d'artifice. R pour recommencer.",
  needs: { hands: true },

  create() {
    const glassL = createGlass(), glassR = createGlass();
    const liqL = createLiquid(), liqR = createLiquid();
    const fx_ = createParticles();
    const st = {};

    function reset() {
      Object.assign(st, {
        progress: 0, shown: 0, prev: null, pumping: 0, flow: 0, doneAt: 0, dropAcc: 0,
        lastPos: null, handsAlpha: 0, relDir: 0, relAcc: 0,
        launch: [],   // par main (gauche → droite) : { prev, next } pour les tirs de feux d'artifice
      });
      fx_.reset();
    }
    reset();

    const fx = {
      controls: [{ id: "reset", label: "↺ recommencer", title: "Revenir à 2026 (R)" }],
      onControl(id) { if (id === "reset") reset(); },
      onKey(key) { if (key === "r") reset(); },

      frame({ ctx, source, W, H, u, now, hands }) {
        const t = now / 1000;
        ctx.drawImage(source, 0, 0);

        // ambiance de fête : vignette nuit violette
        const vg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.35, W / 2, H / 2, Math.max(W, H) * 0.75);
        vg.addColorStop(0, "rgba(30,0,60,0)"); vg.addColorStop(1, "rgba(25,0,50,0.55)");
        ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);

        // les deux plus grandes mains = la personne au premier plan, gauche → droite
        const list = (hands || []).map((h) => ({ h, c: palmCenter(h.px), size: handSize(h.px) }))
          .sort((a, b) => b.size - a.size).slice(0, 2).sort((a, b) => a.c.x - b.c.x);
        const two = list.length === 2 && Math.abs(list[0].c.x - list[1].c.x) > (list[0].size + list[1].size) * 0.6;
        const done = st.progress >= 1;

        // ── geste 6 7 : mains qui bougent en sens opposé ──
        let pumpNow = 0, dL = 0, dR = 0;
        if (two && !done) {
          const size = (list[0].size + list[1].size) / 2;
          const yL = list[0].c.y, yR = list[1].c.y;
          if (st.prev) {
            dL = (yL - st.prev.yL) / size; dR = (yR - st.prev.yR) / size;
            if (dL * dR < 0) {
              const travel = Math.min(Math.abs(dL), Math.abs(dR), 0.5);
              if (travel > 0.008) pumpNow = travel;
            }
            // à chaque changement de sens : pop « 6 » ou « 7 » sur la main qui monte
            const rel = dL - dR;
            if (Math.abs(rel) > 0.02) {
              const dir = Math.sign(rel);
              if (dir !== st.relDir && st.relAcc > 0.35 && st.lastPos) {
                const d = dir > 0 ? st.lastPos[1] : st.lastPos[0];   // rel > 0 : la gauche descend, la droite monte
                fx_.pop(dir > 0 ? "7" : "6", d.x, d.y - d.size * 0.7, u);
                st.relAcc = 0;
              }
              if (dir !== st.relDir) st.relDir = dir;
              st.relAcc += Math.abs(rel);
            }
          }
          st.prev = { yL, yR };
          if (pumpNow) {
            st.progress = Math.min(1, st.progress + pumpNow / FILL_TRAVEL * 2);
            if (st.progress >= 1) {
              st.doneAt = t;
              for (let i = 0; i < 5; i++) fx_.burst(rand(W * 0.15, W * 0.85), rand(H * 0.15, H * 0.5), u, 100);
            }
          }
        } else st.prev = null;
        st.pumping += (Math.min(1, pumpNow * 12) - st.pumping) * 0.15;
        st.flow += ((pumpNow ? 1 : 0) - st.flow) * (pumpNow ? 0.3 : 0.06);
        st.shown += (st.progress - st.shown) * 0.12;
        if (done) st.shown = Math.min(1, st.shown + 0.02);
        const p = st.shown;

        // les mains secouent le liquide
        liqL.slosh(dL * 0.05); liqR.slosh(dR * 0.05);
        liqL.step(); liqR.step();

        drawGarland(ctx, W, H, u, t, done);

        // ── chiffres au-dessus des mains ──
        st.handsAlpha += ((two && !done ? 1 : 0) - st.handsAlpha) * 0.15;
        if (two) st.lastPos = list.map(({ c, size }) => ({ x: c.x, y: c.y - size * 1.35, size: Math.max(70 * u, size * 1.9) }));
        if (st.lastPos && st.handsAlpha > 0.02) {
          const [a, b] = st.lastPos;
          ctx.globalAlpha = st.handsAlpha;
          const gA = glassL(ctx, "6", a.x, a.y, a.size, 1 - p, t, liqL, u, 0.8 + st.pumping);
          const gB = glassR(ctx, "7", b.x, b.y, b.size, p, t + 1.7, liqR, u, 0.8 + st.pumping);

          // filet d'or : du haut du 6 jusqu'à la surface du 7
          if (st.flow > 0.03 && two) {
            const from = { x: gA.x + gA.w * 0.68, y: gA.top + a.size * 0.02 };
            const to = { x: gB.x + gB.w * 0.42, y: Math.max(gB.top, gB.surfY - b.size * 0.02) };
            const width = Math.max(4 * u, a.size * 0.06) * (0.4 + 0.6 * st.flow);
            const at = drawStream(ctx, from, to, width, t, u, st.flow);
            st.dropAcc += st.flow * 0.6;
            while (st.dropAcc > 1) {
              st.dropAcc -= 1;
              const q = at(rand(0.1, 0.95));
              fx_.parts.push({ kind: "drop", x: q.x + rand(-4, 4) * u, y: q.y, vx: rand(-0.6, 0.6) * u, vy: rand(-0.5, 0.8) * u,
                               life: 1, decay: 0.04, r: rand(1.5, 3) * u });
            }
            if (Math.random() < st.flow) {
              fx_.splash(to.x, to.y, u, 2);
              liqR.poke(0.42, -0.02 * st.flow);
              liqL.poke(0.68, 0.015 * st.flow);
            }
            if (Math.random() < st.flow * 0.5) fx_.sparkle(b.x, b.y, u, 1, b.size * 0.5);
          }
          ctx.globalAlpha = 1;
        }

        // ── 2026 → 2027 : le 7 pousse par en dessous et remplace le 6 ──
        const ys = 0.2 * H, fs = Math.min(W * 0.2, H * 0.22);
        ctx.font = DIGIT_FONT(fs);
        ctx.textBaseline = "middle";
        ctx.textAlign = "left";
        const prefix = "202";
        const wPre = ctx.measureText(prefix).width, wDigit = ctx.measureText("6").width;
        const x0 = (W - wPre - wDigit) / 2;
        const yearFill = () => {
          if (!done) return "#fff";
          const g = ctx.createLinearGradient(0, ys - fs / 2, 0, ys + fs / 2);
          g.addColorStop(0, "#fff6c8"); g.addColorStop(0.5, rgba(GOLD, 1)); g.addColorStop(1, rgba(GOLD_DARK, 1));
          return g;
        };
        ctx.save();
        ctx.lineJoin = "round";
        ctx.lineWidth = 7 * u;
        ctx.strokeStyle = done ? "rgba(110,55,0,0.55)" : "rgba(0,0,0,0.35)";
        if (done) { ctx.shadowColor = rgba(GOLD, 0.9); ctx.shadowBlur = (30 + 10 * Math.sin(t * 5)) * u; }
        ctx.strokeText(prefix, x0, ys);
        ctx.shadowBlur = 0;
        ctx.fillStyle = yearFill();
        ctx.fillText(prefix, x0, ys);
        // fenêtre du dernier chiffre (compteur)
        const cellH = fs * 1.02, dx = x0 + wPre;
        ctx.beginPath();
        ctx.rect(dx - fs * 0.05, ys - cellH / 2, wDigit + fs * 0.1, cellH);
        ctx.clip();
        const ease = p < 1 ? p : 1;
        const bounce = done ? Math.sin(clamp01((t - st.doneAt) / 0.35) * Math.PI) * fs * 0.06 : 0;
        const y6 = ys - ease * cellH - bounce, y7 = ys + (1 - ease) * cellH - bounce;
        ctx.strokeText("6", dx, y6); ctx.strokeText("7", dx, y7);
        ctx.fillStyle = yearFill();
        ctx.fillText("6", dx, y6);
        ctx.fillStyle = done ? yearFill() : rgba(GOLD_LIGHT, 1);
        ctx.fillText("7", dx, y7);
        ctx.restore();

        // barre de progression dorée
        if (!done && p > 0.005) {
          const bw = W * 0.3, bx = (W - bw) / 2, by = ys + fs * 0.62;
          ctx.fillStyle = "rgba(255,255,255,0.2)"; ctx.fillRect(bx, by, bw, 5 * u);
          const pg = ctx.createLinearGradient(bx, 0, bx + bw, 0);
          pg.addColorStop(0, rgba(GOLD_DARK, 1)); pg.addColorStop(1, rgba(GOLD_LIGHT, 1));
          ctx.fillStyle = pg; ctx.fillRect(bx, by, bw * p, 5 * u);
        }

        // ── consignes ──
        const hint = !done && !two ? "Montre tes deux mains, paumes vers le haut 🙌"
          : !done && p < 0.04 && st.pumping < 0.1 ? "Fais le geste 6 7 : monte une main, descends l'autre… et alterne !" : null;
        if (hint) {
          ctx.font = sans(17 * u, "600");
          ctx.textAlign = "center";
          ctx.fillStyle = "rgba(255,255,255,0.92)";
          ctx.shadowColor = "rgba(0,0,0,0.7)"; ctx.shadowBlur = 8 * u;
          ctx.fillText(hint, W / 2, H * 0.92);
          ctx.shadowBlur = 0;
        }

        // ── fête : les mains tirent des feux d'artifice ──
        if (done) {
          list.forEach(({ c, size }, i) => {
            const L = st.launch[i] || (st.launch[i] = { prev: null, next: 0 });
            const vy = L.prev ? (c.y - L.prev.y) / size : 0, vx = L.prev ? (c.x - L.prev.x) / size : 0;
            L.prev = { x: c.x, y: c.y };
            // paume lumineuse
            ctx.save();
            ctx.globalCompositeOperation = "lighter";
            const r = size * (0.9 + 0.1 * Math.sin(t * 8 + i));
            const g = ctx.createRadialGradient(c.x, c.y, 0, c.x, c.y, r);
            g.addColorStop(0, rgba(GOLD_LIGHT, 0.55)); g.addColorStop(1, rgba(GOLD, 0));
            ctx.fillStyle = g; circle(ctx, c.x, c.y, r); ctx.fill();
            ctx.restore();
            if (Math.random() < 0.4) fx_.sparkle(c.x, c.y, u, 1, size * 0.4);
            // lancer vers le haut = tir immédiat ; sinon une fusée de temps en temps
            const flick = vy < -0.06;
            if (t > L.next && (flick || t > L.next + 0.9)) {
              const speed = rand(9, 12) * u * (flick ? 1.2 : 1);
              fx_.rocketFrom(c.x, c.y, Math.max(-4, Math.min(4, vx * 40)) * u + rand(-0.8, 0.8) * u, -speed,
                             Math.max(H * 0.08, c.y - rand(H * 0.3, H * 0.6)));
              fx_.splash(c.x, c.y, u, 6);
              L.next = t + (flick ? 0.25 : rand(0.6, 1.2));
            }
          });
          st.launch.length = list.length;
        }
        fx_.update(ctx, W, H, u, t, done);
        if (done) {
          const k = clamp01((t - st.doneAt) / 0.6);
          const pop = 1 + 0.25 * Math.sin(k * Math.PI) + 0.04 * Math.sin(t * 4);
          ctx.save();
          ctx.translate(W / 2, H * 0.58);
          ctx.rotate(0.03 * Math.sin(t * 2));
          ctx.scale(pop * k, pop * k);
          ctx.font = DIGIT_FONT(Math.min(W * 0.13, H * 0.17));
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          const grad = ctx.createLinearGradient(0, -H * 0.08, 0, H * 0.08);
          grad.addColorStop(0, "#fff6c8"); grad.addColorStop(0.5, rgba(GOLD, 1)); grad.addColorStop(1, rgba(GOLD_DARK, 1));
          ctx.shadowColor = rgba(GOLD, 0.9); ctx.shadowBlur = 30 * u;
          ctx.fillStyle = grad;
          ctx.fillText("BONNE ANNÉE", 0, 0);
          ctx.shadowBlur = 0;
          ctx.lineWidth = 2 * u; ctx.strokeStyle = "rgba(120,60,0,0.6)";
          ctx.strokeText("BONNE ANNÉE", 0, 0);
          ctx.font = sans(Math.min(W * 0.05, H * 0.07), "700");
          ctx.fillStyle = "#fff";
          ctx.fillText("🥂 2027 🥂", 0, Math.min(W * 0.11, H * 0.14));
          ctx.restore();
          if (Math.random() < 0.3) fx_.sparkle(W / 2 + rand(-W * 0.35, W * 0.35), H * 0.58, u, 1, H * 0.06);
          if (t - st.doneAt > CELEBRATE_S) {
            ctx.font = sans(15 * u, "600"); ctx.textAlign = "center";
            ctx.fillStyle = "rgba(255,255,255,0.85)";
            ctx.fillText("R ou ↺ pour recommencer", W / 2, H * 0.94);
          }
        }
      },
    };
    return fx;
  },
};
