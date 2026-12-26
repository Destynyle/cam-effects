/*
 * Briques graphiques du Photobooth (photobooth.js)
 * ────────────────────────────────────────────────
 * FORMATS / layoutCard()   formats de photocards et position des photos
 * THEMES / renderCard()    carte pastel : fond à pois, photos, légende, stickers
 * ACCESSORIES              accessoires qui suivent la tête (oreilles, couronne…)
 * STICKERS / drawEmoji()   stickers posés à la main sur la carte
 * heart(), drawRing(), bubble()   petits éléments d'interface mignons
 */

import { circle, sans } from "./common.js";

// ── Formats ─────────────────────────────────────────────────────────────────
// a = largeur / hauteur d'une photo ; foot = hauteur de la légende (en largeurs de photo)
export const FORMATS = [
  { id: "polaroid", name: "Polaroid", cols: 1, rows: 1, a: 1,     foot: 0.3 },
  { id: "duo",      name: "Duo",      cols: 1, rows: 2, a: 4 / 3, foot: 0.24 },
  { id: "strip3",   name: "Bande 3",  cols: 1, rows: 3, a: 4 / 3, foot: 0.24 },
  { id: "strip4",   name: "Bande 4",  cols: 1, rows: 4, a: 4 / 3, foot: 0.24 },
  { id: "square4",  name: "Carré 4",  cols: 2, rows: 2, a: 1,     foot: 0.2 },
  { id: "grid6",    name: "Bande 6",  cols: 2, rows: 3, a: 4 / 3, foot: 0.2 },
];
export const photoCount = (fmt) => fmt.cols * fmt.rows;

// dimensions de la carte en pixels (aussi la résolution de l'export PNG)
export function layoutCard(fmt) {
  const cw = 420, ch = cw / fmt.a, gap = 22, pad = 34;
  const foot = Math.round(cw * fmt.foot);
  const W = pad * 2 + fmt.cols * cw + (fmt.cols - 1) * gap;
  const H = pad * 2 + fmt.rows * ch + (fmt.rows - 1) * gap + foot - pad * 0.4;
  const cells = [];
  for (let r = 0; r < fmt.rows; r++) {
    for (let c = 0; c < fmt.cols; c++) cells.push({ x: pad + c * (cw + gap), y: pad + r * (ch + gap), w: cw, h: ch });
  }
  return { W: Math.round(W), H: Math.round(H), cells, footY: pad + fmt.rows * ch + (fmt.rows - 1) * gap, foot };
}

// ── Thèmes pastel ───────────────────────────────────────────────────────────
export const THEMES = [
  { id: "rose",    name: "Rose",    bg: "#ffd9e8", dots: "#ffbcd6", accent: "#ff6fa5", ink: "#c2477a" },
  { id: "lavande", name: "Lavande", bg: "#e8e0ff", dots: "#d2c4ff", accent: "#9372ff", ink: "#6a4fd1" },
  { id: "menthe",  name: "Menthe",  bg: "#d7f5e8", dots: "#b5ead3", accent: "#3dbb88", ink: "#24875f" },
  { id: "ciel",    name: "Ciel",    bg: "#d9eeff", dots: "#b9ddff", accent: "#4b9cf0", ink: "#2c6fb8" },
  { id: "creme",   name: "Crème",   bg: "#fff4d9", dots: "#ffe3a8", accent: "#f0a733", ink: "#b97716" },
  { id: "nuit",    name: "Nuit",    bg: "#2e2745", dots: "#41385f", accent: "#ffb3d9", ink: "#ffd6ec" },
];

// ── Petits éléments mignons ─────────────────────────────────────────────────
export const ROUND = (px, w = "800") => sans(px, w);

export function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// cœur centré en (x, y), de largeur ~2r
export function heart(ctx, x, y, r) {
  ctx.beginPath();
  ctx.moveTo(x, y + r * 0.9);
  ctx.bezierCurveTo(x - r * 1.6, y - r * 0.2, x - r * 0.8, y - r * 1.4, x, y - r * 0.5);
  ctx.bezierCurveTo(x + r * 0.8, y - r * 1.4, x + r * 1.6, y - r * 0.2, x, y + r * 0.9);
  ctx.closePath();
}

// anneau de progression (geste maintenu)
export function drawRing(ctx, x, y, r, progress, color, u) {
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineWidth = 7 * u;
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  circle(ctx, x, y, r); ctx.stroke();
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.min(1, progress));
  ctx.stroke();
  ctx.restore();
}

// bulle de texte blanche arrondie, centrée en (x, y)
export function bubble(ctx, text, x, y, px, u, { color = "#5a3d55", bg = "rgba(255,255,255,0.92)" } = {}) {
  ctx.save();
  ctx.font = ROUND(px, "700");
  const maxW = ctx.canvas.width * 0.95;   // rétrécit le texte s'il dépasse l'écran
  if (ctx.measureText(text).width + px * 1.4 > maxW) { px *= maxW / (ctx.measureText(text).width + px * 1.4); ctx.font = ROUND(px, "700"); }
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const w = ctx.measureText(text).width + px * 1.4, h = px * 1.9;
  ctx.shadowColor = "rgba(120,40,90,0.25)";
  ctx.shadowBlur = 10 * u;
  ctx.fillStyle = bg;
  roundRect(ctx, x - w / 2, y - h / 2, w, h, h / 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = color;
  ctx.fillText(text, x, y + px * 0.05);
  ctx.restore();
  return { w, h };
}

export function drawEmoji(ctx, e, x, y, size, rot = 0) {
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.font = `${size}px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(e, 0, size * 0.05);
  ctx.restore();
}

// ── Stickers ────────────────────────────────────────────────────────────────
export const STICKERS = ["💖", "⭐", "🌸", "🎀", "🐱", "✨", "🍓", "🌈", "🦋", "🍰", "🐰", "💫", "🧸", "🍒", "☁️"];

// ── Carte ───────────────────────────────────────────────────────────────────
// photo recadrée pour remplir la case (comme object-fit: cover)
function drawCover(ctx, img, x, y, w, h) {
  const a = w / h, iw = img.width, ih = img.height;
  const sw = Math.min(iw, ih * a), sh = sw / a;
  ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, x, y, w, h);
}

// photos[i] = canvas ou null ; stickers = [{ e, x, y, s, rot }] en pixels de carte
export function renderCard(g, L, photos, stickers, theme, { badges = false, caption = "" } = {}) {
  if (g.canvas.width !== L.W || g.canvas.height !== L.H) { g.canvas.width = L.W; g.canvas.height = L.H; }
  else g.clearRect(0, 0, L.W, L.H);
  g.fillStyle = theme.bg;
  roundRect(g, 0, 0, L.W, L.H, 26);
  g.fill();
  // fond à pois
  g.save();
  g.clip();
  g.fillStyle = theme.dots;
  for (let y = 14, row = 0; y < L.H; y += 30, row++) {
    for (let x = row % 2 ? 29 : 14; x < L.W; x += 30) { circle(g, x, y, 4.5); g.fill(); }
  }
  g.restore();

  L.cells.forEach((c, i) => {
    g.fillStyle = "#fff";
    roundRect(g, c.x - 7, c.y - 7, c.w + 14, c.h + 14, 20);
    g.fill();
    g.save();
    roundRect(g, c.x, c.y, c.w, c.h, 14);
    g.clip();
    if (photos[i]) drawCover(g, photos[i], c.x, c.y, c.w, c.h);
    else {
      g.fillStyle = theme.dots;
      g.fillRect(c.x, c.y, c.w, c.h);
      g.fillStyle = theme.bg;
      heart(g, c.x + c.w / 2, c.y + c.h / 2, c.h * 0.16);
      g.fill();
    }
    g.restore();
    if (badges) {
      const bx = c.x + 30, by = c.y + 30;
      g.fillStyle = theme.accent;
      circle(g, bx, by, 22); g.fill();
      g.strokeStyle = "#fff"; g.lineWidth = 4; g.stroke();
      g.fillStyle = "#fff";
      g.font = ROUND(26);
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(String(i + 1), bx, by + 1);
    }
  });

  // légende
  const fy = L.footY + L.foot / 2 + 4;
  g.fillStyle = theme.ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let fs = Math.min(40, L.foot * 0.36);
  g.font = ROUND(fs);
  const maxW = L.W - 110;   // place pour les deux cœurs
  if (g.measureText(caption).width > maxW) { fs *= maxW / g.measureText(caption).width; g.font = ROUND(fs); }
  g.fillText(caption, L.W / 2, fy);
  g.fillStyle = theme.accent;
  heart(g, L.W / 2 - g.measureText(caption).width / 2 - 26, fy, 9); g.fill();
  heart(g, L.W / 2 + g.measureText(caption).width / 2 + 26, fy, 9); g.fill();

  for (const s of stickers) drawEmoji(g, s.e, s.x, s.y, s.s, s.rot);
}

// ── Accessoires qui suivent la tête ─────────────────────────────────────────
// repère du visage (px = 478 points) : haut du front, axe des yeux, largeur
function facePose(px) {
  let l = px[33], r = px[263];
  if (r.x < l.x) [l, r] = [r, l];   // image en miroir
  const w = Math.hypot(px[234].x - px[454].x, px[234].y - px[454].y);
  return { top: px[10], angle: Math.atan2(r.y - l.y, r.x - l.x), w, eyes: [l, r] };
}

function ear(ctx, x, w, h, tilt, outer, inner) {
  ctx.save();
  ctx.translate(x, 0);
  ctx.rotate(tilt);
  ctx.fillStyle = outer;
  ctx.beginPath();
  ctx.moveTo(-w / 2, 0); ctx.quadraticCurveTo(-w * 0.15, -h * 1.05, 0, -h);
  ctx.quadraticCurveTo(w * 0.15, -h * 1.05, w / 2, 0); ctx.closePath(); ctx.fill();
  ctx.fillStyle = inner;
  ctx.beginPath();
  ctx.moveTo(-w * 0.28, -h * 0.08); ctx.quadraticCurveTo(0, -h * 0.95, w * 0.28, -h * 0.08); ctx.closePath(); ctx.fill();
  ctx.restore();
}

export const ACCESSORIES = [
  { id: "none", name: "Sans accessoire", icon: "🙂", draw() {} },
  {
    id: "cat", name: "Oreilles de chat", icon: "🐱",
    draw(ctx, { w }) {
      ear(ctx, -w * 0.3, w * 0.34, w * 0.36, -0.25, "#fff", "#ffadc9");
      ear(ctx, w * 0.3, w * 0.34, w * 0.36, 0.25, "#fff", "#ffadc9");
    },
  },
  {
    id: "bunny", name: "Oreilles de lapin", icon: "🐰",
    draw(ctx, { w }) {
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * w * 0.18, -w * 0.02);
        ctx.rotate(s * 0.18);
        ctx.fillStyle = "#fff";
        ctx.beginPath(); ctx.ellipse(0, -w * 0.38, w * 0.11, w * 0.4, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#ffb8d0";
        ctx.beginPath(); ctx.ellipse(0, -w * 0.38, w * 0.055, w * 0.3, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }
    },
  },
  { id: "crown", name: "Couronne", icon: "👑", draw(ctx, { w }) { drawEmoji(ctx, "👑", 0, -w * 0.22, w * 0.55); } },
  {
    id: "flowers", name: "Couronne de fleurs", icon: "🌸",
    draw(ctx, { w }) {
      const fl = ["🌸", "🌼", "🌷", "🌸", "🌼", "🌷", "🌸"];
      fl.forEach((f, i) => {
        const a = Math.PI * (1.12 + 0.76 * (i / (fl.length - 1)));
        drawEmoji(ctx, f, Math.cos(a) * w * 0.52, w * 0.32 + Math.sin(a) * w * 0.5, w * 0.2);
      });
    },
  },
  { id: "bow", name: "Nœud", icon: "🎀", draw(ctx, { w }) { drawEmoji(ctx, "🎀", w * 0.28, -w * 0.06, w * 0.38, 0.3); } },
  {
    id: "hearts", name: "Lunettes cœur", icon: "😍", onEyes: true,
    draw(ctx, { w, eyeDx }) {
      ctx.lineWidth = w * 0.025;
      ctx.strokeStyle = "#fff";
      ctx.beginPath(); ctx.moveTo(-eyeDx / 2 + w * 0.12, 0); ctx.lineTo(eyeDx / 2 - w * 0.12, 0); ctx.stroke();
      for (const s of [-1, 1]) {
        heart(ctx, s * eyeDx / 2, 0, w * 0.15);
        ctx.fillStyle = "rgba(255,90,150,0.7)"; ctx.fill(); ctx.stroke();
      }
    },
  },
  {
    id: "blush", name: "Joues roses", icon: "☺️", onEyes: true,
    draw(ctx, { w, eyeDx }) {
      ctx.fillStyle = "rgba(255,120,160,0.45)";
      for (const s of [-1, 1]) { ctx.beginPath(); ctx.ellipse(s * eyeDx * 0.62, w * 0.26, w * 0.12, w * 0.07, 0, 0, Math.PI * 2); ctx.fill(); }
      drawEmoji(ctx, "✨", eyeDx * 0.95, -w * 0.12, w * 0.16);
      drawEmoji(ctx, "✨", -eyeDx * 0.9, w * 0.4, w * 0.12);
    },
  },
];

// dessine l'accessoire sur chaque visage (faces = tableaux de 478 points)
export function drawAccessory(ctx, acc, faces) {
  if (!faces || acc.id === "none") return;
  for (const px of faces) {
    const p = facePose(px);
    const [l, r] = p.eyes;
    const eyeDx = Math.hypot(r.x - l.x, r.y - l.y);
    const o = acc.onEyes ? { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 } : p.top;
    ctx.save();
    ctx.translate(o.x, o.y);
    ctx.rotate(p.angle);
    acc.draw(ctx, { w: p.w, eyeDx });
    ctx.restore();
  }
}
