/*
 * Briques graphiques de l'effet Nouvel An (new_year.js)
 * ─────────────────────────────────────────────────────
 * createLiquid()     surface de liquide à ressorts (vagues, ballottement)
 * createGlass()      chiffre en verre rempli d'or liquide
 * drawStream()       filet d'or en arc entre deux points
 * createParticles()  feux d'artifice, confettis, paillettes, gouttes, pops
 * createGarland()    guirlande lumineuse en haut, qu'on attrape et pousse avec les doigts
 * goldGradient()     dégradé or vertical (textes, liquide)
 */

import { circle, rand, sans, rgb, glow, pick, handSize } from "./common.js";

export const GOLD = [255, 200, 60];
export const GOLD_LIGHT = [255, 240, 170];
export const GOLD_DARK = [190, 115, 10];
const FESTIVE = [[255, 205, 70], [255, 80, 120], [80, 200, 255], [180, 120, 255], [110, 255, 160], [255, 140, 40]];

export const DIGIT_FONT = (px) => sans(px, "900");

export function goldGradient(ctx, y0, y1) {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, rgb(GOLD_LIGHT));
  g.addColorStop(0.5, rgb(GOLD));
  g.addColorStop(1, rgb(GOLD_DARK));
  return g;
}

// étincelle à 4 branches
function star(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y - r); ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.quadraticCurveTo(x, y, x, y + r); ctx.quadraticCurveTo(x, y, x - r, y);
  ctx.quadraticCurveTo(x, y, x, y - r); ctx.fill();
}


// ── Surface liquide : colonnes reliées par des ressorts ──────────────────────
export function createLiquid(n = 48) {
  const h = new Float32Array(n), v = new Float32Array(n), lap = new Float32Array(n);
  return {
    n, h,
    step() {
      for (let i = 0; i < n; i++) { v[i] += -h[i] * 0.025; v[i] *= 0.982; }
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < n; i++) lap[i] = (h[Math.max(0, i - 1)] + h[Math.min(n - 1, i + 1)] - 2 * h[i]) * 0.12;
        for (let i = 0; i < n; i++) v[i] += lap[i];
      }
      for (let i = 0; i < n; i++) h[i] = Math.max(-0.12, Math.min(0.12, h[i] + v[i]));
    },
    // incline toute la surface (mouvement de la main)
    slosh(amount) { for (let i = 0; i < n; i++) v[i] += amount * (i / (n - 1) - 0.5); },
    // perturbation locale autour de fx (0..1)
    poke(fx, amount) {
      const c = fx * (n - 1);
      for (let i = 0; i < n; i++) v[i] += amount * Math.exp(-((i - c) ** 2) / 6);
    },
  };
}


// ── Chiffre en verre rempli d'or liquide ────────────────────────────────────
// draw(...) → boîte du chiffre { x, y, w, h, top, surfY } en coordonnées écran
export function createGlass() {
  const c = document.createElement("canvas");
  const g = c.getContext("2d");
  const glitter = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), s: rand(0.5, 1.4), ph: rand(0, 6) }));

  function drawLiquid(w, h, size, surfY, bottom, t, liquid) {
    const surface = [];
    for (let i = 0; i < liquid.n; i++) {
      const x = (i / (liquid.n - 1)) * w;
      surface.push({ x, y: surfY + liquid.h[i] * size + Math.sin(x / w * 7 + t * 2.4) * size * 0.006 });
    }
    g.fillStyle = goldGradient(g, surfY - size * 0.05, bottom);
    g.beginPath();
    g.moveTo(0, h);
    for (const p of surface) g.lineTo(p.x, p.y);
    g.lineTo(w, h);
    g.closePath();
    g.fill();

    g.save();
    g.clip();
    // reflets métalliques qui glissent en diagonale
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
      const a = Math.sin(t * 4 + s.ph * 3);
      if (a < 0.3) continue;
      g.fillStyle = `rgba(255,255,255,${a * 0.9})`;
      star(g, s.x * w, surfY + (bottom - surfY) * s.y, size * 0.018 * s.s * a);
    }
    g.restore();

    // liseré lumineux de la surface
    g.lineWidth = Math.max(1.5, size * 0.012);
    g.strokeStyle = "rgba(255,255,230,0.95)";
    g.beginPath();
    surface.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)));
    g.stroke();
  }

  return function draw(ctx, ch, x, y, size, level, t, liquid, u, shine = 1) {
    const w = Math.ceil(size * 0.9), h = Math.ceil(size * 1.15);
    if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } else g.clearRect(0, 0, w, h);
    g.font = DIGIT_FONT(size);
    g.textAlign = "center";
    g.textBaseline = "middle";
    const cx = w / 2, cy = h / 2 + size * 0.04;
    const top = h * 0.1, bottom = h * 0.92;
    const surfY = bottom - (bottom - top) * level;

    if (level > 0.002) drawLiquid(w, h, size, surfY, bottom, t, liquid);
    // liquide gardé dans la forme du chiffre, verre teinté derrière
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
    og.addColorStop(0.5, rgb(GOLD_LIGHT, 0.95));
    og.addColorStop(1, rgb(GOLD, 0.95));
    g.lineWidth = Math.max(2, size * 0.022);
    g.strokeStyle = og;
    g.strokeText(ch, cx, cy);

    const ox = x - w / 2, oy = y - h / 2;
    ctx.save();
    ctx.shadowColor = rgb(GOLD, 0.75 * shine);
    ctx.shadowBlur = 24 * u * shine;
    ctx.drawImage(c, ox, oy);
    ctx.restore();
    return { x: ox, y: oy, w, h, top: oy + top, surfY: oy + surfY };
  };
}


// ── Filet d'or en arc de a vers b ───────────────────────────────────────────
// renvoie at(k) : point de la courbe pour k dans 0..1
export function drawStream(ctx, a, b, width, t, u, flow) {
  const mx = (a.x + b.x) / 2;
  const my = Math.min(a.y, b.y) - (Math.abs(b.x - a.x) * 0.35 + 30 * u);
  const path = () => { ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.quadraticCurveTo(mx, my, b.x, b.y); };
  ctx.save();
  ctx.lineCap = "round";
  ctx.globalAlpha *= flow;
  ctx.globalCompositeOperation = "lighter";
  ctx.strokeStyle = rgb(GOLD, 0.25); ctx.lineWidth = width * 3; path(); ctx.stroke();
  ctx.globalCompositeOperation = "source-over";
  ctx.strokeStyle = goldGradient(ctx, my, Math.max(a.y, b.y)); ctx.lineWidth = width; path(); ctx.stroke();
  // reflets qui filent le long du filet
  ctx.setLineDash([width * 0.8, width * 2.2]);
  ctx.lineDashOffset = -t * 260 * u;
  ctx.strokeStyle = "rgba(255,255,235,0.9)"; ctx.lineWidth = width * 0.35; path(); ctx.stroke();
  ctx.restore();
  return (k) => ({
    x: (1 - k) ** 2 * a.x + 2 * (1 - k) * k * mx + k * k * b.x,
    y: (1 - k) ** 2 * a.y + 2 * (1 - k) * k * my + k * k * b.y,
  });
}


// ── Particules ──────────────────────────────────────────────────────────────
export function createParticles() {
  const parts = [];
  let nextRocket = 0;

  const P = {
    reset() { parts.length = 0; nextRocket = 0; },

    drop(x, y, vx, vy, u, decay = 0.04) {
      parts.push({ kind: "drop", x, y, vx, vy, life: 1, decay, r: rand(1.5, 3) * u });
    },
    splash(x, y, u, n) {
      for (let i = 0; i < n; i++) P.drop(x, y, rand(-2, 2) * u, -rand(1.5, 4) * u, u, rand(0.03, 0.05));
    },
    sparkle(x, y, u, n, spread) {
      for (let i = 0; i < n; i++) {
        parts.push({ kind: "glitter", x: x + rand(-spread, spread), y: y + rand(-spread, spread), vx: rand(-0.5, 0.5) * u,
                     vy: rand(-1, 0) * u, life: 1, decay: rand(0.02, 0.04), r: rand(3, 7) * u, ph: rand(0, 6) });
      }
    },
    burst(x, y, u, n = 90) {
      const col = pick(FESTIVE), col2 = pick(FESTIVE);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + rand(-0.05, 0.05), s = rand(2, 6.5) * u;
        parts.push({ kind: "spark", x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, decay: rand(0.008, 0.016),
                     col: i % 3 ? col : col2, r: rand(1.5, 3) * u });
      }
      parts.push({ kind: "flash", x, y, vx: 0, vy: 0, life: 1, decay: 0.08, r: 60 * u, col });
    },
    // fusée qui monte puis explose à la hauteur targetY
    rocket(x, y, vx, vy, targetY) {
      parts.push({ kind: "rocket", x, y, vx, vy, life: 1, decay: 0, targetY });
    },
    pop(text, x, y, u) { parts.push({ kind: "pop", text, x, y, vx: 0, vy: -1.6 * u, life: 1, decay: 0.022, r: 34 * u }); },

    update(ctx, W, H, u, t, celebrate) {
      // émission continue : paillettes d'ambiance ; en fête, fusées du bas + confettis
      if (Math.random() < (celebrate ? 0.6 : 0.35)) {
        parts.push({ kind: "glitter", x: rand(0, W), y: rand(-20, H * 0.3), vx: rand(-0.2, 0.2) * u, vy: rand(0.3, 0.9) * u,
                     life: 1, decay: rand(0.003, 0.007), r: rand(2, 4.5) * u, ph: rand(0, 6) });
      }
      if (celebrate) {
        if (t > nextRocket) {
          P.rocket(rand(W * 0.15, W * 0.85), H + 5, rand(-0.6, 0.6) * u, -rand(9, 12) * u, rand(H * 0.12, H * 0.45));
          nextRocket = t + rand(0.2, 0.55);
        }
        for (let i = Math.random() < 0.5 ? 2 : 1; i > 0; i--) {
          parts.push({ kind: "confetti", x: rand(0, W), y: -10 * u, vx: rand(-1, 1) * u, vy: rand(1.5, 3.5) * u, life: 1,
                       decay: 0.003, col: pick(FESTIVE), r: rand(3, 6) * u, rot: rand(0, 6), vr: rand(-0.2, 0.2) });
        }
      }

      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.x += p.vx; p.y += p.vy; p.life -= p.decay;
        if (p.kind === "spark") { p.vy += 0.07 * u; p.vx *= 0.975; p.vy *= 0.975; }
        else if (p.kind === "drop") p.vy += 0.25 * u;
        else if (p.kind === "confetti") { p.rot += p.vr; p.vx += Math.sin(t * 3 + i) * 0.03 * u; }
        else if (p.kind === "rocket") {
          if (p.y <= p.targetY) { P.burst(p.x, p.y, u); p.life = 0; }
          else if (Math.random() < 0.7) P.drop(p.x, p.y, rand(-0.6, 0.6) * u, rand(0, 1) * u, u, 0.05);   // traînée
        }
        if (p.life <= 0 || p.y > H + 30 * u) parts.splice(i, 1);
      }
      draw(ctx, u, t);
    },
  };

  function draw(ctx, u, t) {
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    for (const p of parts) {
      switch (p.kind) {
        case "spark":
          ctx.strokeStyle = rgb(p.col, p.life); ctx.lineWidth = p.r;
          ctx.beginPath(); ctx.moveTo(p.x - p.vx * 3, p.y - p.vy * 3); ctx.lineTo(p.x, p.y); ctx.stroke();
          break;
        case "flash": {
          const r = p.r * (2 - p.life);
          const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r);
          g.addColorStop(0, `rgba(255,255,255,${p.life * 0.8})`); g.addColorStop(1, rgb(p.col, 0));
          ctx.fillStyle = g; circle(ctx, p.x, p.y, r); ctx.fill();
          break;
        }
        case "rocket":
          ctx.fillStyle = rgb(GOLD_LIGHT); circle(ctx, p.x, p.y, 3.5 * u); ctx.fill();
          ctx.strokeStyle = rgb(GOLD, 0.7); ctx.lineWidth = 3 * u;
          ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - p.vx * 4, p.y - p.vy * 4); ctx.stroke();
          break;
        case "glitter": {
          const tw = 0.5 + 0.5 * Math.sin(t * 6 + p.ph);
          ctx.fillStyle = rgb(GOLD_LIGHT, Math.min(1, p.life * 1.5) * tw);
          star(ctx, p.x, p.y, p.r * (0.4 + 0.6 * tw));
          break;
        }
        case "drop":
          ctx.fillStyle = rgb(GOLD, p.life); circle(ctx, p.x, p.y, p.r); ctx.fill();
          break;
      }
    }
    ctx.globalCompositeOperation = "source-over";
    for (const p of parts) {
      if (p.kind === "confetti") {
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
        ctx.scale(1, Math.abs(Math.sin(p.rot * 2)) + 0.2);
        ctx.fillStyle = rgb(p.col, Math.min(1, p.life * 2));
        ctx.fillRect(-p.r, -p.r * 0.4, p.r * 2, p.r * 0.8);
        ctx.restore();
      } else if (p.kind === "pop") {
        const s = 1 + (1 - p.life) * 0.6;
        ctx.font = DIGIT_FONT(p.r * s); ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.lineWidth = 4 * u; ctx.strokeStyle = `rgba(80,30,0,${p.life * 0.7})`;
        ctx.strokeText(p.text, p.x, p.y);
        ctx.fillStyle = rgb(GOLD_LIGHT, p.life); ctx.fillText(p.text, p.x, p.y);
      }
    }
    ctx.restore();
  }

  return P;
}


// ── Guirlande lumineuse qu'on manipule avec les doigts ──────────────────────
// Corde en intégration de Verlet accrochée aux deux coins du haut :
// pincer (pouce + index) près d'une ampoule l'attrape et la tire, relâcher la
// lance ; le bout des doigts pousse la corde ; les ampoules qui bougent brillent.
export function createGarland() {
  let pts = null, W0 = 0, H0 = 0, seg = 0, y0 = 0;
  const hands = [];   // par main (ordre de détection) : { pinched, grab }

  function init(W, H, u) {
    const n = Math.max(14, Math.round(W / (46 * u))) + 1;
    const sag = H * 0.035;
    y0 = 6 * u;
    pts = [];
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * W, y = y0 + sag * Math.sin(Math.PI * i / (n - 1));
      pts.push({ x, y, px: x, py: y, glow: 0 });
    }
    seg = 0;   // longueur de repos = forme de départ (pas de saut au premier pas)
    for (let i = 1; i < n; i++) seg += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
    seg = (seg / (n - 1)) * 0.995;   // légèrement tendue : elle garde sa forme sous la gravité
    W0 = W; H0 = H;
  }

  function interact(handList, u) {
    const grabbed = new Set();
    handList.forEach((h, k) => {
      const px = h.px, size = handSize(px);
      const S = hands[k] || (hands[k] = { pinched: false, grab: -1 });
      const pinchD = Math.hypot(px[4].x - px[8].x, px[4].y - px[8].y) / size;
      const was = S.pinched;
      S.pinched = was ? pinchD < 0.5 : pinchD < 0.33;
      const mid = { x: (px[4].x + px[8].x) / 2, y: (px[4].y + px[8].y) / 2 };
      if (S.pinched && !was) {   // attrape l'ampoule la plus proche (pas les crochets)
        let best = -1, bd = 45 * u;
        for (let i = 1; i < pts.length - 1; i++) {
          const d = Math.hypot(pts[i].x - mid.x, pts[i].y - mid.y);
          if (d < bd) { bd = d; best = i; }
        }
        S.grab = best;
      }
      if (!S.pinched) S.grab = -1;
      if (S.grab >= 0) {
        const p = pts[S.grab];
        p.x = mid.x; p.y = mid.y;   // la vitesse (x - px) reste : relâcher lance la corde
        grabbed.add(S.grab);
      } else {
        // le bout des doigts pousse la corde
        const r = 16 * u;
        for (const tip of [4, 8, 12, 16, 20]) {
          const f = px[tip];
          for (let i = 1; i < pts.length - 1; i++) {
            const p = pts[i], dx = p.x - f.x, dy = p.y - f.y, d = Math.hypot(dx, dy);
            if (d < r && d > 0.001) { p.x = f.x + (dx / d) * r; p.y = f.y + (dy / d) * r; }
          }
        }
      }
    });
    hands.length = handList.length;
    return grabbed;
  }

  return {
    update(W, H, u, handList) {
      if (!pts || W !== W0 || H !== H0) init(W, H, u);
      const last = pts.length - 1;
      for (let i = 1; i < last; i++) {   // inertie + gravité
        const p = pts[i];
        let vx = (p.x - p.px) * 0.985, vy = (p.y - p.py) * 0.985;
        const sp = Math.hypot(vx, vy), max = 22 * u;   // lancer fort, mais sans quitter l'écran
        if (sp > max) { vx *= max / sp; vy *= max / sp; }
        p.px = p.x; p.py = p.y;
        p.x += vx; p.y += vy + 0.18 * u;
      }
      const grabbed = interact(handList, u);
      for (let it = 0; it < 30; it++) {   // longueur des segments (assez de passes : corde peu élastique)
        for (let i = 0; i < last; i++) {
          const a = pts[i], b = pts[i + 1];
          const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.001;
          const diff = (d - seg) / d;
          const fa = i === 0 || grabbed.has(i) ? 0 : 0.5;
          const fb = i + 1 === last || grabbed.has(i + 1) ? 0 : 0.5;
          const k = fa + fb ? 1 / (fa + fb) : 0;
          a.x += dx * diff * fa * k; a.y += dy * diff * fa * k;
          b.x -= dx * diff * fb * k; b.y -= dy * diff * fb * k;
        }
        pts[0].x = 0; pts[0].y = y0; pts[last].x = W; pts[last].y = y0;   // crochets
      }
      for (const p of pts) p.glow = Math.max(p.glow * 0.92, Math.min(1, Math.hypot(p.x - p.px, p.y - p.py) / (6 * u)));
    },

    draw(ctx, u, t, party) {
      if (!pts) return;
      ctx.strokeStyle = "rgba(30,40,30,0.9)";
      ctx.lineWidth = 2 * u;
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {   // courbe lissée par les milieux
        const mx = (pts[i].x + pts[i + 1].x) / 2, my = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.stroke();
      ctx.globalCompositeOperation = "lighter";
      for (let i = 1; i < pts.length - 1; i++) {
        const p = pts[i], col = FESTIVE[i % FESTIVE.length];
        const blink = 0.45 + 0.55 * Math.max(0, Math.sin(t * (party ? 9 : 3) + i * 1.7));
        const on = Math.min(1, blink + p.glow);
        const y = p.y + 7 * u;
        glow(ctx, p.x, y, (18 + 14 * p.glow) * u, col, 0.7 * on);
        ctx.fillStyle = rgb(col, 0.6 + 0.4 * on);
        circle(ctx, p.x, y, 4.5 * u); ctx.fill();
      }
      ctx.globalCompositeOperation = "source-over";
    },
  };
}
