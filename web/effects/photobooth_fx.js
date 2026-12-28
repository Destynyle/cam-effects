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

// contours du visage (indices MediaPipe) pour la barbe et les tatouages ; JAW + FOREHEAD = tour complet
const JAW = [93, 132, 58, 172, 136, 150, 149, 176, 148, 152, 377, 400, 378, 379, 365, 397, 288, 361, 323];
const FOREHEAD = [454, 356, 389, 251, 284, 332, 297, 338, 10, 109, 67, 103, 54, 21, 162, 127, 234];
const BEARD_TOP = [411, 426, 391, 164, 165, 206, 187];
const LIPS = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];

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
      const oval = (x, y, rx, ry, rot, color) => { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2); ctx.fill(); };
      // oreille droite
      ctx.save();
      ctx.translate(-w * 0.18, -w * 0.02);
      ctx.rotate(-0.18);
      oval(0, -w * 0.38, w * 0.11, w * 0.4, 0, "#fff");
      oval(0, -w * 0.38, w * 0.055, w * 0.3, 0, "#ffb8d0");
      ctx.restore();
      // oreille tombante : la base monte, le bout se replie vers l'extérieur (on en voit le dos)
      ctx.lineCap = "round";
      for (const [lw, color] of [[0.21, "#fff"], [0.1, "#ffb8d0"]]) {
        ctx.lineWidth = w * lw; ctx.strokeStyle = color;
        ctx.beginPath(); ctx.moveTo(w * 0.2, -w * 0.06); ctx.quadraticCurveTo(w * 0.2, -w * 0.3, w * 0.3, -w * 0.42); ctx.stroke();
      }
      oval(w * 0.46, -w * 0.29, w * 0.12, w * 0.27, -0.62, "#d9c9d3");   // liseré d'ombre
      oval(w * 0.465, -w * 0.3, w * 0.115, w * 0.265, -0.62, "#fff");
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
      const dx = eyeDx * 0.36;   // centre de chaque œil (eyeDx va d'un coin extérieur à l'autre)
      ctx.beginPath(); ctx.moveTo(-dx + w * 0.11, 0); ctx.lineTo(dx - w * 0.11, 0); ctx.stroke();
      for (const s of [-1, 1]) {
        heart(ctx, s * dx, 0, w * 0.14);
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
  {
    id: "party", name: "Chapeau de fête", icon: "🥳",
    draw(ctx, { w }) {
      const h = w * 0.62, b = w * 0.24;   // hauteur, demi-base
      ctx.rotate(0.12);
      ctx.beginPath(); ctx.moveTo(0, -h); ctx.lineTo(b, 0); ctx.quadraticCurveTo(0, w * 0.1, -b, 0); ctx.closePath();
      ctx.fillStyle = "#ff8fbd"; ctx.fill();
      ctx.save();
      ctx.clip();
      ctx.strokeStyle = "#ffe27a"; ctx.lineWidth = w * 0.055;
      for (let y = -h; y < w * 0.2; y += w * 0.15) { ctx.beginPath(); ctx.moveTo(-b, y + w * 0.1); ctx.lineTo(b, y - w * 0.1); ctx.stroke(); }
      ctx.restore();
      ctx.fillStyle = "#fff";   // pompon
      circle(ctx, 0, -h, w * 0.05); ctx.fill();
      for (let i = 0; i < 7; i++) { circle(ctx, Math.cos((i / 7) * Math.PI * 2) * w * 0.055, -h + Math.sin((i / 7) * Math.PI * 2) * w * 0.055, w * 0.045); ctx.fill(); }
    },
  },
  {
    id: "wizard", name: "Chapeau de sorcier", icon: "🧙",
    draw(ctx, { w }) {
      ctx.fillStyle = "#6a4fd1";
      ctx.beginPath(); ctx.moveTo(-w * 0.34, 0);
      ctx.quadraticCurveTo(-w * 0.16, -w * 0.45, w * 0.2, -w * 0.82);   // pointe tombante
      ctx.quadraticCurveTo(w * 0.17, -w * 0.4, w * 0.34, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#553bb5";
      ctx.beginPath(); ctx.ellipse(0, 0, w * 0.62, w * 0.11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = "#ffd35c"; ctx.lineWidth = w * 0.06;
      ctx.beginPath(); ctx.moveTo(-w * 0.31, -w * 0.08); ctx.quadraticCurveTo(0, w * 0.02, w * 0.31, -w * 0.08); ctx.stroke();
      drawEmoji(ctx, "⭐", -w * 0.04, -w * 0.25, w * 0.15, -0.2);
      drawEmoji(ctx, "⭐", w * 0.09, -w * 0.5, w * 0.1, 0.3);
    },
  },
  {
    id: "halo", name: "Auréole", icon: "😇",
    draw(ctx, { w, pt }) {
      const x = (pt(234).x + pt(454).x) / 2;   // centrée entre les tempes, au-dessus des cheveux
      const ring = () => { ctx.beginPath(); ctx.ellipse(x, -w * 0.58, w * 0.42, w * 0.12, 0, 0, Math.PI * 2); ctx.stroke(); };
      ctx.shadowColor = "#ffd34d"; ctx.shadowBlur = w * 0.12;
      ctx.strokeStyle = "#ffd34d"; ctx.lineWidth = w * 0.06; ring();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "#fff6cf"; ctx.lineWidth = w * 0.022; ring();
    },
  },
  {
    id: "devil", name: "Cornes de diablotin", icon: "😈",
    draw(ctx, { w }) {
      for (const s of [-1, 1]) {
        ctx.save();
        ctx.translate(s * w * 0.27, w * 0.03);
        ctx.scale(s, 1);
        ctx.beginPath(); ctx.moveTo(-w * 0.09, 0);
        ctx.quadraticCurveTo(-w * 0.02, -w * 0.2, w * 0.13, -w * 0.32);
        ctx.quadraticCurveTo(w * 0.17, -w * 0.1, w * 0.09, w * 0.03); ctx.closePath();
        ctx.fillStyle = "#e8365d"; ctx.fill();
        ctx.strokeStyle = "#ff9db3"; ctx.lineWidth = w * 0.02; ctx.lineCap = "round";
        ctx.beginPath(); ctx.moveTo(-w * 0.02, -w * 0.07); ctx.quadraticCurveTo(w * 0.02, -w * 0.17, w * 0.08, -w * 0.23); ctx.stroke();
        ctx.restore();
      }
    },
  },
  {
    id: "sunglasses", name: "Lunettes de soleil", icon: "😎", onEyes: true,
    draw(ctx, { w, eyeDx }) {
      ctx.strokeStyle = ctx.fillStyle = "#1d1a2b";
      ctx.lineWidth = w * 0.045;
      ctx.beginPath(); ctx.moveTo(-w * 0.48, -w * 0.06); ctx.lineTo(w * 0.48, -w * 0.06); ctx.stroke();
      const lw = eyeDx * 0.56, lh = w * 0.25;
      for (const s of [-1, 1]) {
        const x = s * eyeDx * 0.36 - lw / 2, y = -w * 0.08;
        ctx.fillStyle = "#1d1a2b";
        ctx.beginPath(); ctx.roundRect(x, y, lw, lh, [w * 0.03, w * 0.03, w * 0.12, w * 0.12]); ctx.fill();
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = "rgba(255,255,255,0.35)"; ctx.lineWidth = w * 0.035;   // reflet
        ctx.beginPath(); ctx.moveTo(x + lw * 0.2, y + lh); ctx.lineTo(x + lw * 0.6, y); ctx.stroke();
        ctx.restore();
      }
    },
  },
  {
    id: "moustache", name: "Moustache", icon: "🥸", at: 164,   // entre le nez et la bouche
    draw(ctx, { w }) {
      ctx.fillStyle = "#4a2f27";
      for (const s of [-1, 1]) {
        ctx.beginPath(); ctx.moveTo(0, -w * 0.045);
        ctx.bezierCurveTo(s * w * 0.1, -w * 0.12, s * w * 0.2, w * 0.05, s * w * 0.31, -w * 0.07);
        ctx.bezierCurveTo(s * w * 0.29, w * 0.1, s * w * 0.1, w * 0.12, 0, w * 0.03);
        ctx.closePath(); ctx.fill();
      }
    },
  },
  {
    id: "beard", name: "Grosse barbe", icon: "🧔",
    draw(ctx, { w, pt }) {
      ctx.fillStyle = "#6b3f2a";
      const jaw = JAW.map(pt), mouth = LIPS.map(pt);
      const trace = (pts) => { pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.closePath(); };
      ctx.beginPath();
      trace([...jaw, ...BEARD_TOP.map(pt)]);
      trace(mouth);            // trou pour la bouche
      ctx.fill("evenodd");
      // boucles le long de la mâchoire, plus grosses vers le menton
      jaw.forEach((p, i) => {
        const k = Math.sin((i / (jaw.length - 1)) * Math.PI);
        circle(ctx, p.x, p.y + k * w * 0.05, w * (0.035 + 0.075 * k)); ctx.fill();
      });
      ctx.strokeStyle = "#8d5a3e"; ctx.lineWidth = w * 0.014; ctx.lineCap = "round";
      jaw.slice(3, -3).forEach((p) => { ctx.beginPath(); ctx.arc(p.x, p.y + w * 0.05, w * 0.045, 0.3, 2.6); ctx.stroke(); });
    },
  },
  {
    id: "beanie", name: "Bonnet", icon: "🧶",
    draw(ctx, { w, pt }) {
      ctx.translate((pt(234).x + pt(454).x) / 2, w * 0.03);   // centré entre les tempes, même de trois quarts
      ctx.fillStyle = "#3fa796";
      ctx.beginPath(); ctx.moveTo(-w * 0.53, 0);
      ctx.bezierCurveTo(-w * 0.55, -w * 0.62, w * 0.55, -w * 0.62, w * 0.53, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = "#fff";
      for (let i = -3; i <= 3; i++) { heart(ctx, i * w * 0.13, -w * 0.2 + Math.abs(i) * w * 0.012, w * 0.035); ctx.fill(); }
      ctx.fillStyle = "#2f8577";   // revers côtelé
      roundRect(ctx, -w * 0.57, -w * 0.1, w * 1.14, w * 0.2, w * 0.07); ctx.fill();
      ctx.strokeStyle = "#3fa796"; ctx.lineWidth = w * 0.022; ctx.lineCap = "round";
      for (let i = -7; i <= 7; i++) { ctx.beginPath(); ctx.moveTo(i * w * 0.073, -w * 0.06); ctx.lineTo(i * w * 0.073, w * 0.06); ctx.stroke(); }
      ctx.fillStyle = "#fff";      // pompon
      circle(ctx, 0, -w * 0.52, w * 0.1); ctx.fill();
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; circle(ctx, Math.cos(a) * w * 0.1, -w * 0.52 + Math.sin(a) * w * 0.1, w * 0.04); ctx.fill(); }
    },
  },
  {
    id: "tattoos", name: "Tatouages", icon: "🖋️",
    draw(ctx, { w, pt }) {
      // rien ne dépasse du visage quand on tourne la tête
      ctx.beginPath(); for (const i of [...JAW, ...FOREHEAD]) { const p = pt(i); ctx.lineTo(p.x, p.y); } ctx.clip();
      ctx.fillStyle = ctx.strokeStyle = "rgba(28,34,58,0.82)";   // encre : la peau transparaît
      ctx.lineCap = "round";
      const at = (i, rot, fn) => { const p = pt(i); ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(rot); fn(); ctx.restore(); };
      // barbelé sur le front
      at(151, 0, () => {
        ctx.lineWidth = w * 0.013;
        for (const s of [-1, 1]) {
          ctx.beginPath();
          for (let i = -20; i <= 20; i++) ctx.lineTo(i * w * 0.013, s * Math.sin(i * 0.63) * w * 0.012);
          ctx.stroke();
        }
        for (let i = -2; i <= 2; i++) for (const s of [-1, 1]) {
          ctx.beginPath(); ctx.moveTo(i * w * 0.11 - s * w * 0.02, -w * 0.035); ctx.lineTo(i * w * 0.11 + s * w * 0.02, w * 0.035); ctx.stroke();
        }
      });
      // larme sous un œil
      at(230, 0, () => {
        ctx.beginPath(); ctx.moveTo(0, w * 0.02);
        ctx.bezierCurveTo(w * 0.05, w * 0.09, w * 0.025, w * 0.115, 0, w * 0.115);
        ctx.bezierCurveTo(-w * 0.025, w * 0.115, -w * 0.05, w * 0.09, 0, w * 0.02); ctx.fill();
      });
      // cœur « MAMAN » sur une joue
      at(425, -0.12, () => {
        heart(ctx, 0, 0, w * 0.1);
        ctx.lineWidth = w * 0.014; ctx.stroke();
        ctx.font = ROUND(w * 0.042); ctx.textAlign = "center"; ctx.textBaseline = "middle";
        ctx.fillText("MAMAN", 0, -w * 0.012);
      });
      // éclair sur l'autre joue
      at(205, 0.15, () => {
        ctx.beginPath();
        for (const [x, y] of [[0.02, -0.09], [-0.045, 0.015], [-0.005, 0.015], [-0.025, 0.09], [0.045, -0.02], [0.005, -0.02]]) ctx.lineTo(x * w, y * w);
        ctx.closePath(); ctx.fill();
      });
    },
  },
  {
    id: "clown", name: "Nez de clown", icon: "🤡", at: 4,   // bout du nez
    draw(ctx, { w }) {
      ctx.fillStyle = "#ef2f3c"; circle(ctx, 0, 0, w * 0.12); ctx.fill();
      ctx.fillStyle = "rgba(255,255,255,0.75)"; circle(ctx, -w * 0.04, -w * 0.045, w * 0.026); ctx.fill();
    },
  },
];

// dessine l'accessoire sur un visage (px = 478 points) ; origine : haut du front,
// milieu des yeux (onEyes) ou un point précis du visage (at)
export function drawAccessory(ctx, acc, px) {
  if (!px || acc.id === "none") return;
  const p = facePose(px);
  const [l, r] = p.eyes;
  const eyeDx = Math.hypot(r.x - l.x, r.y - l.y);
  const o = acc.onEyes ? { x: (l.x + r.x) / 2, y: (l.y + r.y) / 2 } : px[acc.at] ?? p.top;
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.rotate(p.angle);
  // point i du visage dans le repère de l'accessoire
  const cos = Math.cos(p.angle), sin = Math.sin(p.angle);
  const pt = (i) => {
    const dx = px[i].x - o.x, dy = px[i].y - o.y;
    return { x: dx * cos + dy * sin, y: dy * cos - dx * sin };
  };
  acc.draw(ctx, { w: p.w, eyeDx, pt });
  ctx.restore();
}
