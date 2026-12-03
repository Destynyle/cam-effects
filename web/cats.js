/*
 * Chats — images du panneau de droite (modes Memes et Ninjutsu)
 * ─────────────────────────────────────────────────────────────
 * web/cats/cats.json relie chaque état à un fichier de web/cats/ :
 *   { "scream": "scream.jpg", "neutral": "neutre.png", … }
 * Fichier absent ou illisible → carte de remplacement qui indique le nom attendu.
 * Formats : png, jpg, webp (un GIF animé n'affiche que sa première image).
 */

import { sans, mono } from "./effects/common.js";

const DIR = new URL("./cats/", import.meta.url);
const FADE_MS = 180;

let manifestPromise = null;
function loadManifest() {
  manifestPromise ??= fetch(new URL("cats.json", DIR))
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return manifestPromise;
}

const cache = new Map();   // id → { img, ok, file }

function entry(manifest, id) {
  if (cache.has(id)) return cache.get(id);
  const file = manifest[id] || `${id}.png`;
  const e = { img: new Image(), ok: false, file };
  e.img.onload = () => { e.ok = true; };
  e.img.src = new URL(file, DIR).href;
  cache.set(id, e);
  return e;
}

// image "contain" centrée dans le rect, fond flouté de la même image derrière
function drawContain(ctx, img, { x, y, w, h }) {
  const s = Math.min(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function drawCover(ctx, img, { x, y, w, h }) {
  const s = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const iw = img.naturalWidth * s, ih = img.naturalHeight * s;
  ctx.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
}

function drawPlaceholder(ctx, id, file, label, { x, y, w, h }) {
  const u = Math.min(w, h) / 400;
  const cx = x + w / 2, cy = y + h * 0.42;

  ctx.fillStyle = "#151515";
  ctx.fillRect(x, y, w, h);

  // tête de chat au trait
  const r = 70 * u;
  ctx.strokeStyle = "#555";
  ctx.lineWidth = 4 * u;
  ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.85, cy - r * 0.45);
  ctx.lineTo(cx - r * 0.75, cy - r * 1.25);
  ctx.lineTo(cx - r * 0.25, cy - r * 0.9);
  ctx.moveTo(cx + r * 0.85, cy - r * 0.45);
  ctx.lineTo(cx + r * 0.75, cy - r * 1.25);
  ctx.lineTo(cx + r * 0.25, cy - r * 0.9);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(cx, cy, r, r * 0.85, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#555";
  for (const dx of [-0.38, 0.38]) {
    ctx.beginPath(); ctx.arc(cx + dx * r, cy - 0.1 * r, 6 * u, 0, Math.PI * 2); ctx.fill();
  }

  ctx.textAlign = "center";
  ctx.fillStyle = "#e6e6e6";
  ctx.font = sans(26 * u, "600");
  ctx.fillText(label || id, cx, y + h * 0.72);
  ctx.fillStyle = "#777";
  ctx.font = mono(14 * u);
  ctx.fillText(`web/cats/${file}`, cx, y + h * 0.72 + 30 * u);
  ctx.textAlign = "left";
}

export function createCatPanel() {
  let manifest = {};
  const ready = loadManifest().then((m) => { manifest = m; });
  let current = null, previous = null, since = 0;

  function show(id, now) {
    if (id === current) return;
    previous = current;
    current = id;
    since = now;
  }

  function layer(ctx, id, label, rect, alpha) {
    if (!id || alpha <= 0) return;
    const e = entry(manifest, id);
    ctx.globalAlpha = alpha;
    if (e.ok) {
      ctx.save();
      ctx.filter = "blur(24px) brightness(.45)";
      drawCover(ctx, e.img, rect);
      ctx.restore();
      ctx.globalAlpha = alpha;
      drawContain(ctx, e.img, rect);
    } else {
      drawPlaceholder(ctx, id, e.file, label, rect);
    }
    ctx.globalAlpha = 1;
  }

  // labels : { id → libellé affiché sur le placeholder }
  function draw(ctx, rect, now, labels = {}) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(rect.x, rect.y, rect.w, rect.h);
    ctx.clip();
    ctx.fillStyle = "#000";
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    const t = Math.min(1, (now - since) / FADE_MS);
    if (t < 1) layer(ctx, previous, labels[previous], rect, 1);
    layer(ctx, current, labels[current], rect, t);
    ctx.restore();
  }

  // précharge pour éviter un trou au premier affichage
  function preload(ids) {
    ready.then(() => ids.filter((id) => manifest[id]).forEach((id) => entry(manifest, id)));
  }

  // image fournie (déclarée dans cats.json) et chargée
  function has(id) {
    if (!manifest[id]) return false;
    return entry(manifest, id).ok;
  }

  return { ready, show, draw, preload, has, get current() { return current; } };
}

// image pour l'invocation (Kuchiyose) : "summon" dans cats.json, sinon un chat
// des memes au hasard ; résout null si aucune image ne se charge
export async function loadSummonImage() {
  const manifest = await loadManifest();
  const ids = manifest.summon ? ["summon"]
    : Object.keys(manifest).filter((id) => !id.startsWith("ninja_") && !id.startsWith("jutsu_"));
  for (const id of ids.sort(() => Math.random() - 0.5)) {
    const img = new Image();
    img.src = new URL(manifest[id], DIR).href;
    try { await img.decode(); return img; } catch { /* fichier absent : suivant */ }
  }
  return null;
}
