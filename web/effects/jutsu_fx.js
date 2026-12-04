/*
 * Animations des jutsus — utilisées par l'effet Ninjutsu
 * ───────────────────────────────────────────────────────
 * createJutsu(name, env) → { needsSeg, needsFace, shake(t), done(t), render(f) }
 *   t = secondes depuis le déclenchement
 *   f = { ctx, W, H, u, t, dt, anchor, hand, hands, face, cutout }
 *       anchor : centre des mains suivies (lissé) ; hand : centre d'une main (Chidori)
 *       hands  : mains suivies ({ px }) ; face : { mouth, nose, w } (Katon) ou null
 *       cutout : { canvas, center, top } silhouette découpée (Kage Bunshin) ou null
 * Ancrées sur les mains de la personne suivie ; secousse, flash et bandeau communs.
 */

import { sans } from "./common.js";

// ── utilitaires ──────────────────────────────────────────────────────────────
const rand = (a, b) => a + Math.random() * (b - a);
const clamp01 = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => 1 - (1 - clamp01(x)) ** 3;                       // easeOutCubic
const easeBack = (x) => { x = clamp01(x); const c = 1.7; return 1 + (c + 1) * (x - 1) ** 3 + c * (x - 1) ** 2; };
// 0 → 1 entre a et b, puis 1 → 0 entre c et d
const window01 = (t, a, b, c, d) => (t < a || t > d ? 0 : t < b ? (t - a) / (b - a) : t <= c ? 1 : 1 - (t - c) / (d - c));

const sprites = new Map();
// disque flou d'une couleur (dégradé radial), mis en cache
function glowSprite(stops, size = 128) {
  const key = JSON.stringify(stops);
  if (sprites.has(key)) return sprites.get(key);
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d").createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  const x = c.getContext("2d");
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  sprites.set(key, c);
  return c;
}
const SMOKE = () => glowSprite([[0, "rgba(235,235,235,.95)"], [0.45, "rgba(200,200,200,.6)"], [1, "rgba(160,160,160,0)"]]);
const FIRE  = () => glowSprite([[0, "rgba(255,255,220,1)"], [0.25, "rgba(255,210,80,.9)"], [0.6, "rgba(255,90,10,.5)"], [1, "rgba(180,20,0,0)"]]);
// flammes du lance-flammes : orange-rouge, dessinées en mode normal pour ne pas virer au blanc
const FLAME = () => glowSprite([[0, "rgba(255,225,120,.95)"], [0.35, "rgba(255,140,30,.8)"], [0.7, "rgba(215,50,10,.4)"], [1, "rgba(120,20,0,0)"]]);
const BLUE  = () => glowSprite([[0, "rgba(255,255,255,1)"], [0.2, "rgba(170,220,255,.9)"], [0.55, "rgba(40,120,255,.35)"], [1, "rgba(0,40,255,0)"]]);

// système de particules : sprite dessiné, taille qui grandit, fondu en fin de vie
class Particles {
  constructor(mode = "source-over") { this.list = []; this.mode = mode; }
  add(p) { this.list.push({ grow: 0, drag: 0, gravity: 0, alpha: 1, rot: 0, ...p, age: 0 }); }
  update(ctx, dt) {
    ctx.save();
    ctx.globalCompositeOperation = this.mode;
    for (const p of this.list) {
      p.age += dt;
      p.vx *= 1 - p.drag * dt; p.vy *= 1 - p.drag * dt;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.size += p.grow * dt;
      const k = 1 - p.age / p.life;
      if (k <= 0) continue;
      ctx.globalAlpha = p.alpha * Math.min(1, k * 2);
      if (p.sprite) {
        ctx.drawImage(p.sprite, p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else {                                                         // éclat rectangulaire (débris)
        ctx.fillStyle = p.color;
        ctx.translate(p.x, p.y); ctx.rotate(p.rot += p.spin * dt);
        ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.7);
        ctx.setTransform(1, 0, 0, 1, 0, 0);
      }
    }
    ctx.restore();
    this.list = this.list.filter((p) => p.age < p.life);
  }
}

function puff(smoke, x, y, u, n = 14, spread = 60, size = 90) {
  for (let i = 0; i < n; i++) {
    const a = rand(0, Math.PI * 2), s = rand(40, 160) * u;
    smoke.add({
      sprite: SMOKE(), x: x + rand(-spread, spread) * u * 0.3, y: y + rand(-spread, spread) * u * 0.3,
      vx: Math.cos(a) * s, vy: Math.sin(a) * s * 0.6 - 30 * u, drag: 2.2,
      size: rand(0.6, 1) * size * u, grow: rand(40, 90) * u, life: rand(0.7, 1.2), alpha: 0.85,
    });
  }
}

function flash(ctx, W, H, color, alpha) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

// éclair irrégulier de (x1,y1) à (x2,y2), avec une branche
function bolt(ctx, x1, y1, x2, y2, u, width = 4) {
  const n = 8, pts = [[x1, y1]];
  const len = Math.hypot(x2 - x1, y2 - y1);
  for (let i = 1; i < n; i++) {
    const t = i / n, j = len * 0.12;
    pts.push([x1 + (x2 - x1) * t + rand(-j, j), y1 + (y2 - y1) * t + rand(-j, j)]);
  }
  pts.push([x2, y2]);
  const path = (p) => { ctx.beginPath(); p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); };
  const b = pts[(n / 2) | 0];
  const branch = [b, [b[0] + (x2 - x1) * 0.3 + rand(-1, 1) * len * 0.2, b[1] + (y2 - y1) * 0.3 + rand(-1, 1) * len * 0.2]];
  for (const p of [pts, branch]) {
    ctx.strokeStyle = "rgba(70,160,255,.55)"; ctx.lineWidth = width * u; path(p); ctx.stroke();
    ctx.strokeStyle = "rgba(235,248,255,.95)"; ctx.lineWidth = width * 0.3 * u; path(p); ctx.stroke();
  }
}

// bandeau du nom : glisse depuis la gauche, reste, s'efface
function banner(ctx, W, H, u, t, duration, title, subtitle, color) {
  const a = window01(t, 0, 0.3, duration - 0.9, duration - 0.4);
  if (a <= 0) return;
  const slide = (1 - ease(t / 0.35)) * -W * 0.4;
  const y = H * 0.1, h = 64 * u;
  ctx.save();
  ctx.globalAlpha = a;
  const g = ctx.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, "rgba(0,0,0,0)"); g.addColorStop(0.2, "rgba(0,0,0,.65)");
  g.addColorStop(0.8, "rgba(0,0,0,.65)"); g.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, y, W, h);
  ctx.fillStyle = color;
  ctx.fillRect(W * 0.15, y + h - 3 * u, W * 0.7, 2 * u);
  ctx.textAlign = "center";
  ctx.fillStyle = "#fff";
  ctx.font = sans(28 * u, "800");
  ctx.fillText(title, W / 2 + slide, y + 32 * u);
  ctx.fillStyle = color;
  ctx.font = sans(14 * u, "600");
  ctx.fillText(subtitle.toUpperCase(), W / 2 + slide, y + 52 * u);
  ctx.restore();
}


// ══════════════════════════════════════════════════════════════════════════════
// Katon : Goukakyuu no Jutsu — lance-flammes depuis la main devant la bouche,
// tant que la main y reste
// ══════════════════════════════════════════════════════════════════════════════
const KATON_ARM_TIMEOUT = 6;     // secondes pour mettre la main devant la bouche
const KATON_MAX_FLAME = 12;      // durée max du jet
const KATON_RELEASE = 0.5;       // main retirée depuis … → fin du jet
const KATON_NEAR = 0.7;          // main « devant la bouche » : à moins de 0,7 largeur de visage

function katon() {
  const fire = new Particles(), smoke = new Particles();
  let flameStart = null, lastNear = null, intensity = 0, endAt = null;
  return {
    title: "Katon : Goukakyuu no Jutsu", subtitle: "Main devant la bouche !", color: "#ff7a1a",
    bannerDuration: 3.2, needsFace: true,
    shake: () => 4 * intensity,
    done: (t) => endAt !== null && t > endAt,
    render({ ctx, W, H, u, t, dt, face, hands }) {
      // main devant la bouche ? (bout du pouce, de l'index ou centre de la paume)
      let near = null;
      if (face && hands?.length) {
        for (const h of hands) {
          for (const p of [h.px[4], h.px[8], centerOf(h.px)]) {
            const d = Math.hypot(p.x - face.mouth.x, p.y - face.mouth.y);
            if (d < face.w * KATON_NEAR && (!near || d < near.d)) near = { d, x: p.x, y: p.y };
          }
        }
      }
      if (near) { lastNear = t; flameStart ??= t; }
      const flaming = flameStart !== null && lastNear !== null && t - lastNear < KATON_RELEASE &&
                      t - flameStart < KATON_MAX_FLAME;
      intensity += ((flaming ? 1 : 0) - intensity) * Math.min(1, dt * 6);

      if (endAt === null) {
        if (flameStart === null && t > KATON_ARM_TIMEOUT) endAt = t + 0.4;          // jamais lancé
        else if (flameStart !== null && !flaming) endAt = t + 1.0;                  // jet terminé
      }

      if (flaming && face) {
        const o = near ?? face.mouth;
        // direction : du nez vers la main ; main pile devant la bouche → vers la caméra
        let dx = o.x - face.nose.x, dy = o.y - face.nose.y;
        const len = Math.hypot(dx, dy), toward = clamp01(1 - len / (face.w * 0.35));
        dx = len ? dx / len : 0; dy = len ? dy / len : 1;
        for (let i = 0; i < 12; i++) {
          const spread = rand(-0.45, 0.45) + rand(-1, 1) * toward * 2.5;
          const c = Math.cos(spread), s2 = Math.sin(spread);
          const vx = dx * c - dy * s2, vy = dx * s2 + dy * c;
          const sp = rand(380, 720) * u * (1 - toward * 0.55);
          fire.add({ sprite: FLAME(), x: o.x, y: o.y, vx: vx * sp, vy: vy * sp, gravity: -260 * u, drag: 0.6,
                     size: rand(14, 26) * u, grow: rand(200, 330) * u * (1 + toward * 0.6), life: rand(0.4, 0.7), alpha: 0.6 });
        }
        if (Math.random() < 0.5) {
          smoke.add({ sprite: SMOKE(), x: o.x + dx * 260 * u, y: o.y + dy * 260 * u, vx: dx * 200 * u, vy: -120 * u,
                      drag: 1, size: 80 * u, grow: 120 * u, life: 1.2, alpha: 0.18 });
        }
        // lueur à la source
        ctx.save(); ctx.globalCompositeOperation = "lighter";
        const r = (45 + rand(-5, 5)) * u;
        ctx.globalAlpha = 0.8;
        ctx.drawImage(FIRE(), o.x - r, o.y - r, r * 2, r * 2);
        ctx.restore();
      }
      smoke.update(ctx, dt);
      fire.update(ctx, dt);
      flash(ctx, W, H, "#ff6a00", 0.15 * intensity);

      // consigne tant que le jet n'a pas commencé
      if (flameStart === null && endAt === null) {
        ctx.save();
        ctx.textAlign = "center";
        ctx.font = sans(20 * u, "700");
        ctx.globalAlpha = 0.6 + 0.4 * Math.sin(t * 6);
        ctx.fillStyle = "#ffb070";
        ctx.fillText(face ? "Main devant la bouche pour cracher le feu" : "Montre ton visage à la caméra", W / 2, H * 0.82);
        ctx.restore();
      }
    },
  };
}

const centerOf = (px) => ({
  x: (px[0].x + px[5].x + px[9].x + px[13].x + px[17].x) / 5,
  y: (px[0].y + px[5].y + px[9].y + px[13].y + px[17].y) / 5,
});


// ══════════════════════════════════════════════════════════════════════════════
// Chidori — éclairs qui crépitent autour d'une main
// ══════════════════════════════════════════════════════════════════════════════
function chidori() {
  const sparks = new Particles("lighter");
  return {
    duration: 4.0, title: "Chidori", subtitle: "Mille oiseaux", color: "#5ab4ff",
    shake: (t) => (t > 0.3 && t < 3.4 ? 2.5 : t >= 3.4 && t < 3.7 ? 10 : 0),
    render({ ctx, W, H, u, t, dt, hand }) {
      const on = window01(t, 0, 0.3, 3.4, 3.8);
      // assombrissement bleuté autour
      const v = ctx.createRadialGradient(hand.x, hand.y, 60 * u, hand.x, hand.y, Math.max(W, H) * 0.8);
      v.addColorStop(0, "rgba(0,10,40,0)"); v.addColorStop(1, "rgba(0,10,40,.6)");
      ctx.save(); ctx.globalAlpha = on; ctx.fillStyle = v; ctx.fillRect(0, 0, W, H); ctx.restore();

      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = on;
      const r = (55 + rand(-8, 8)) * u * (0.5 + 0.5 * ease(t / 0.4));
      ctx.drawImage(BLUE(), hand.x - r * 1.6, hand.y - r * 1.6, r * 3.2, r * 3.2);
      const n = t < 3.4 ? 7 : 14;
      for (let i = 0; i < n; i++) {
        const a = rand(0, Math.PI * 2);
        const len = t < 3.4 ? rand(50, 190) * u : rand(0.5, 1) * Math.max(W, H);   // décharge finale
        bolt(ctx, hand.x, hand.y, hand.x + Math.cos(a) * len, hand.y + Math.sin(a) * len, u, t < 3.4 ? 4 : 6);
      }
      ctx.restore();

      if (t < 3.6) {
        for (let i = 0; i < 4; i++) {
          const a = rand(0, Math.PI * 2), s = rand(150, 420) * u;
          sparks.add({ sprite: BLUE(), x: hand.x, y: hand.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
                       gravity: 600 * u, size: rand(5, 11) * u, life: rand(0.2, 0.5) });
        }
      }
      sparks.update(ctx, dt);
      flash(ctx, W, H, "#d8f0ff", 0.7 * window01(t, 3.4, 3.42, 3.42, 3.75));
    },
  };
}


// ══════════════════════════════════════════════════════════════════════════════
// Kage Bunshin no Jutsu — de vrais clones de la personne, dans un nuage de fumée
// ══════════════════════════════════════════════════════════════════════════════
const CLONES = [
  { dx: -0.26, s: 0.93, at: 0.35 }, { dx: 0.26, s: 0.93, at: 0.55 },
  { dx: -0.5, s: 0.84, at: 0.8 },   { dx: 0.5, s: 0.84, at: 1.0 },
];
function kageBunshin() {
  const smoke = new Particles();
  const popped = new Set(), vanished = new Set();
  const END = 4.0;
  return {
    duration: 4.8, needsSeg: true, title: "Kage Bunshin no Jutsu", subtitle: "Multiclonage", color: "#ffd84a",
    shake: (t) => (t > 0.3 && t < 1.2 ? 3 : 0),
    render({ ctx, W, H, u, t, dt, cutout, anchor }) {
      const c = cutout?.center ?? anchor;
      const cy = cutout ? (cutout.top + H) / 2 : anchor.y;
      // clones derrière la personne (les plus loin d'abord)
      const order = [...CLONES].sort((a, b) => a.s - b.s);
      for (const cl of order) {
        const x = c.x + cl.dx * W;
        const life = t < END ? ease((t - cl.at) / 0.18) : 1 - (t - END) / 0.25;
        if (t >= cl.at && !popped.has(cl)) { popped.add(cl); puff(smoke, x, cy, u, 16, 80, 120); }
        if (t >= END && !vanished.has(cl)) { vanished.add(cl); puff(smoke, x, cy, u, 16, 80, 120); }
        if (!cutout || life <= 0) continue;
        const s = cl.s * (0.75 + 0.25 * clamp01(life));
        ctx.save();
        ctx.globalAlpha = clamp01(life);
        ctx.translate(x, H);                     // pieds alignés en bas de l'image
        ctx.scale(s, s);
        ctx.translate(-c.x, -H);
        ctx.drawImage(cutout.canvas, 0, 0);
        ctx.restore();
      }
      if (cutout && t < END + 0.3) ctx.drawImage(cutout.canvas, 0, 0);   // l'original devant
      if (t < 0.4 && !popped.has("self")) { popped.add("self"); puff(smoke, c.x, cy, u, 10, 60, 100); }
      smoke.update(ctx, dt);
    },
  };
}


// ══════════════════════════════════════════════════════════════════════════════
// Kuchiyose no Jutsu — sceau au sol, explosion de fumée, un crapaud géant invoqué
// ══════════════════════════════════════════════════════════════════════════════
// crapaud dessiné, pattes au sol en (cx, gy), hauteur h ; blink 0..1 = paupières
function drawToad(ctx, cx, gy, h, u, blink) {
  const w = h * 1.35;
  const by = gy - h * 0.42;                       // centre du corps
  ctx.save();
  ctx.lineWidth = Math.max(2, h * 0.012);
  ctx.strokeStyle = "rgba(40,20,10,.9)";
  // pattes avant
  ctx.fillStyle = "#b9642a";
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(cx + s * w * 0.3, gy - h * 0.06, w * 0.13, h * 0.07, 0, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  // corps
  const g = ctx.createRadialGradient(cx, by - h * 0.15, h * 0.05, cx, by, w * 0.6);
  g.addColorStop(0, "#e08a3c"); g.addColorStop(0.7, "#b4552a"); g.addColorStop(1, "#6e2f17");
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.ellipse(cx, by, w * 0.5, h * 0.4, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  // ventre
  ctx.fillStyle = "rgba(250,215,150,.85)";
  ctx.beginPath(); ctx.ellipse(cx, by + h * 0.17, w * 0.3, h * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  // taches
  ctx.fillStyle = "rgba(90,35,15,.45)";
  for (const [dx, dy, r] of [[-0.3, -0.12, 0.05], [0.28, -0.05, 0.06], [-0.18, 0.05, 0.035], [0.36, 0.12, 0.04], [-0.38, 0.1, 0.03]]) {
    ctx.beginPath(); ctx.arc(cx + dx * w, by + dy * h, r * w, 0, Math.PI * 2); ctx.fill();
  }
  // bouche
  ctx.lineWidth = Math.max(2, h * 0.018);
  ctx.beginPath();
  ctx.moveTo(cx - w * 0.36, by - h * 0.02);
  ctx.quadraticCurveTo(cx, by + h * 0.1, cx + w * 0.36, by - h * 0.02);
  ctx.stroke();
  // yeux sur le dessus de la tête
  for (const s of [-1, 1]) {
    const ex = cx + s * w * 0.22, ey = by - h * 0.33, er = h * 0.12;
    ctx.fillStyle = "#c86a30";
    ctx.beginPath(); ctx.arc(ex, ey, er * 1.25, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = "#ffd23c";
    ctx.beginPath(); ctx.arc(ex, ey, er, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = "#111";
    ctx.beginPath(); ctx.ellipse(ex, ey, er * 0.7, er * 0.22, 0, 0, Math.PI * 2); ctx.fill();
    if (blink > 0) {                                // paupière
      ctx.fillStyle = "#b4552a";
      ctx.beginPath(); ctx.rect(ex - er * 1.1, ey - er * 1.1, er * 2.2, er * 2.2 * blink); ctx.fill();
    }
  }
  ctx.restore();
}

function kuchiyose() {
  const smoke = new Particles();
  let burst = false, gone = false;
  const rays = Array.from({ length: 10 }, (_, i) => (i / 10) * Math.PI * 2 + rand(-0.15, 0.15));
  return {
    duration: 4.8, title: "Kuchiyose no Jutsu", subtitle: "Invocation", color: "#c58bff",
    shake: (t) => (t > 0.85 && t < 1.4 ? 10 * (1 - (t - 0.85) / 0.55) : 0),
    render({ ctx, W, H, u, t, dt, anchor }) {
      const gx = Math.min(W * 0.8, Math.max(W * 0.2, anchor.x)), gy = H * 0.9;
      const rx = W * 0.26 * ease(t / 0.7), ry = rx * 0.28;
      const seal = window01(t, 0, 0.2, 3.9, 4.4);
      // sceau : traits d'encre qui rayonnent + cercle
      if (rx > 1 && seal > 0) {
        ctx.save();
        ctx.globalAlpha = seal;
        ctx.shadowColor = "#c58bff"; ctx.shadowBlur = 14 * u;
        ctx.strokeStyle = "rgba(20,10,30,.9)"; ctx.lineWidth = 4 * u; ctx.lineCap = "round";
        ctx.beginPath(); ctx.ellipse(gx, gy, rx, ry, 0, 0, Math.PI * 2); ctx.stroke();
        for (const a of rays) {
          ctx.beginPath();
          ctx.moveTo(gx + Math.cos(a) * rx * 0.15, gy + Math.sin(a) * ry * 0.15);
          ctx.lineTo(gx + Math.cos(a) * rx * 1.5, gy + Math.sin(a) * ry * 1.5);
          ctx.stroke();
        }
        ctx.restore();
      }
      // le crapaud sort du sol
      if (t > 0.95) {
        const k = easeBack((t - 0.95) / 0.6), out = t > 4.0 ? 1 - (t - 4.0) / 0.3 : 1;
        const h = Math.min(H * 0.6, W * 0.45) * k;
        if (h > 1 && out > 0) {
          ctx.save();
          ctx.globalAlpha = clamp01(out);
          ctx.beginPath(); ctx.rect(0, 0, W, gy + ry); ctx.clip();    // pas sous le sceau
          ctx.shadowColor = "#c58bff"; ctx.shadowBlur = 24 * u;
          const blink = window01(t, 2.6, 2.7, 2.75, 2.85);
          drawToad(ctx, gx, gy + ry * 0.5, h, u, blink);
          ctx.restore();
        }
      }
      if (t > 0.85 && !burst) {
        burst = true;
        puff(smoke, gx, gy - 40 * u, u, 40, 220, 170);
      }
      if (t > 4.0 && !gone) { gone = true; puff(smoke, gx, gy - H * 0.25, u, 24, 160, 150); }
      smoke.update(ctx, dt);
      flash(ctx, W, H, "#ffffff", 0.45 * window01(t, 0.85, 0.87, 0.87, 1.1));
    },
  };
}


// ══════════════════════════════════════════════════════════════════════════════
// Doton : Doryuheki — mur de roche qui sort du sol
// ══════════════════════════════════════════════════════════════════════════════
let rockTexture = null;
function rock() {
  if (rockTexture) return rockTexture;
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const x = c.getContext("2d");
  x.fillStyle = "#6b4a2b"; x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 420; i++) {                 // blocs de pierre de teintes variées
    const l = rand(25, 48), r = rand(8, 40);
    x.fillStyle = `hsl(${rand(22, 34)},${rand(25, 40)}%,${l}%)`;
    x.beginPath();
    const cx = rand(0, 512), cy = rand(0, 512);
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2, rr = r * rand(0.6, 1.2);
      x[k ? "lineTo" : "moveTo"](cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
    }
    x.fill();
  }
  x.strokeStyle = "rgba(25,15,5,.6)"; x.lineWidth = 2;   // fissures
  for (let i = 0; i < 40; i++) {
    let px = rand(0, 512), py = rand(0, 512);
    x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 5; k++) { px += rand(-30, 30); py += rand(5, 30); x.lineTo(px, py); }
    x.stroke();
  }
  const g = x.createLinearGradient(0, 0, 0, 512);           // haut éclairé, bas sombre
  g.addColorStop(0, "rgba(255,230,190,.25)"); g.addColorStop(1, "rgba(0,0,0,.45)");
  x.fillStyle = g; x.fillRect(0, 0, 512, 512);
  return (rockTexture = c);
}

function doton() {
  const debris = new Particles(), dust = new Particles();
  const top = Array.from({ length: 13 }, () => rand(0, 0.12));   // bord supérieur irrégulier
  let dusted = false;
  return {
    duration: 4.4, title: "Doton : Doryuheki", subtitle: "Mur de terre", color: "#d39a5a",
    shake: (t) => (t > 0.15 && t < 1.0 ? 11 : t > 3.4 && t < 3.9 ? 5 : 0),
    render({ ctx, W, H, u, t, dt, anchor }) {
      const w = W * 0.78, x0 = Math.min(W - w, Math.max(0, anchor.x - w / 2));
      const rise = t < 3.4 ? easeBack((t - 0.15) / 0.75) : 1 - ease((t - 3.4) / 0.6);
      const h = H * 0.5 * Math.max(0, rise);
      const y0 = H - h;
      if (h > 2) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(x0, H);
        top.forEach((d, i) => ctx.lineTo(x0 + (i / (top.length - 1)) * w, y0 + d * H * 0.5));
        ctx.lineTo(x0 + w, H);
        ctx.closePath();
        ctx.shadowColor = "rgba(0,0,0,.6)"; ctx.shadowBlur = 20 * u;
        ctx.fillStyle = "#4a321c"; ctx.fill();
        ctx.shadowBlur = 0;
        ctx.clip();
        ctx.drawImage(rock(), x0, y0, w, H * 0.5 + 4);
        ctx.restore();
      }
      // débris et poussière pendant la montée
      if (t > 0.15 && t < 0.9) {
        for (let i = 0; i < 4; i++) {
          debris.add({ color: `hsl(${rand(22, 34)},35%,${rand(25, 45)}%)`, x: x0 + rand(0, w), y: y0,
                       vx: rand(-120, 120) * u, vy: rand(-520, -220) * u, gravity: 1400 * u,
                       size: rand(5, 14) * u, life: rand(0.6, 1.1), spin: rand(-8, 8) });
        }
      }
      if (t > 0.15 && !dusted) {
        dusted = true;
        for (let i = 0; i < 26; i++) {
          dust.add({ sprite: SMOKE(), x: x0 + rand(0, w), y: H - rand(0, 30) * u, vx: rand(-80, 80) * u, vy: rand(-90, -20) * u,
                     drag: 1.5, size: rand(60, 120) * u, grow: 60 * u, life: rand(0.9, 1.5), alpha: 0.55 });
        }
      }
      debris.update(ctx, dt);
      dust.update(ctx, dt);
    },
  };
}


// ══════════════════════════════════════════════════════════════════════════════

const FACTORIES = {
  "Katon : Goukakyuu no Jutsu": katon,
  "Kage Bunshin no Jutsu": kageBunshin,
  "Chidori": chidori,
  "Kuchiyose no Jutsu": kuchiyose,
  "Doton : Doryuheki": doton,
};

export function createJutsu(name, env = {}) {
  const make = FACTORIES[name];
  if (!make) return null;
  const fx = make(env);
  const bannerDuration = fx.bannerDuration ?? fx.duration;
  return {
    needsSeg: !!fx.needsSeg,
    needsFace: !!fx.needsFace,
    shake: fx.shake,
    // fin : durée fixe, ou décidée par le jutsu (Katon : tant que la main est devant la bouche)
    done: fx.done ?? ((t) => t > fx.duration),
    render(f) {
      fx.render(f);
      banner(f.ctx, f.W, f.H, f.u, f.t, bannerDuration, fx.title, fx.subtitle, fx.color);
    },
  };
}
