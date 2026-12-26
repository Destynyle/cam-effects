// Utilitaires partagés par les effets

export const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [0, 17], [17, 18], [18, 19], [19, 20],
];
export const FINGERTIPS = [4, 8, 12, 16, 20];

// squelette d'une main (px = 21 points en pixels)
export function drawHandSkeleton(ctx, px, u, color = "rgb(80,220,120)") {
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = 1.5 * u;
  ctx.beginPath();
  for (const [s, e] of HAND_CONNECTIONS) { ctx.moveTo(px[s].x, px[s].y); ctx.lineTo(px[e].x, px[e].y); }
  ctx.stroke();
  for (const p of px) { ctx.beginPath(); ctx.arc(p.x, p.y, 2.5 * u, 0, Math.PI * 2); ctx.fill(); }
}

// contours du visage (connexions [début, fin] sur les 478 points en pixels)
export function drawFaceSkeleton(ctx, px, connections, u, color = "rgba(0,220,255,.85)") {
  ctx.strokeStyle = color;
  ctx.lineWidth = u;
  ctx.beginPath();
  for (const [s, e] of connections) { ctx.moveTo(px[s].x, px[s].y); ctx.lineTo(px[e].x, px[e].y); }
  ctx.stroke();
}

export const rgb  = ([r, g, b], a = 1) => (a >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${a})`);
export const mono = (px, weight = "") => `${weight} ${px}px ui-monospace, Menlo, Consolas, monospace`.trim();
export const sans = (px, weight = "") => `${weight} ${px}px system-ui, -apple-system, "Segoe UI", sans-serif`.trim();

export function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0, r), 0, Math.PI * 2);
}

export function line(ctx, a, b) {
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
}

// centre de la paume (poignet + bases des doigts) et taille de la main, en pixels
export const palmCenter = (px) => ({
  x: (px[0].x + px[5].x + px[9].x + px[13].x + px[17].x) / 5,
  y: (px[0].y + px[5].y + px[9].y + px[13].y + px[17].y) / 5,
});
export const handSize = (px) => Math.hypot(px[0].x - px[9].x, px[0].y - px[9].y) || 1;

// doigts tendus [pouce, index, majeur, annulaire, auriculaire] (px = 21 points)
// doigt : bout plus loin du poignet que l'articulation du milieu ;
// pouce : écarté de la base de l'index et presque droit
export function extendedFingers(px) {
  const d = (a, b) => Math.hypot(px[a].x - px[b].x, px[a].y - px[b].y);
  const ext = (tip, pip) => d(0, tip) > d(0, pip) * 1.12;
  const thumb = d(4, 5) > handSize(px) * 0.55 && d(2, 4) > 0.8 * (d(2, 3) + d(3, 4));
  return [thumb, ext(8, 6), ext(12, 10), ext(16, 14), ext(20, 18)];
}

// halo radial : couleur `col` d'opacité `a` au centre, transparente au bord
export function glow(ctx, x, y, r, col, a = 1) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgb(col, a));
  g.addColorStop(1, rgb(col, 0));
  ctx.fillStyle = g;
  circle(ctx, x, y, r);
  ctx.fill();
}

export const clamp01 = (v) => Math.max(0, Math.min(1, v));
// lissage exponentiel : rapproche `cur` de `target` d'une fraction `k`
export const approach = (cur, target, k) => cur + (target - cur) * k;
export const pick = (arr) => arr[(Math.random() * arr.length) | 0];

export const rand = (a, b) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));

// ── Découpe de la personne (segmentation MediaPipe) ──────────────────────────
// update(source, seg) → { canvas, center } : canvas = image source réduite à la
// silhouette (fond transparent), center = centre de la silhouette ; null si personne.
export function createPersonCutout(W, H, lo = 0.35, hi = 0.65) {
  const person = document.createElement("canvas");
  person.width = W; person.height = H;
  const personCtx = person.getContext("2d");
  const maskCanvas = document.createElement("canvas");
  const maskCtx = maskCanvas.getContext("2d");
  let maskImg = null;

  return {
    update(source, seg) {
      if (!seg) return null;
      const { mask, w, h } = seg;
      if (maskCanvas.width !== w || maskCanvas.height !== h) {
        maskCanvas.width = w; maskCanvas.height = h;
        maskImg = maskCtx.createImageData(w, h);
      }
      const px = maskImg.data;
      let sum = 0, sx = 0, sy = 0, top = h;
      for (let i = 0; i < mask.length; i++) {
        const a = Math.min(1, Math.max(0, (mask[i] - lo) / (hi - lo)));
        px[i * 4 + 3] = a * 255;
        if (a > 0.5) {
          const y = (i / w) | 0;
          sum++; sx += i % w; sy += y;
          if (y < top) top = y;
        }
      }
      maskCtx.putImageData(maskImg, 0, 0);
      if (sum < mask.length * 0.01) return null;

      personCtx.globalCompositeOperation = "copy";
      personCtx.drawImage(source, 0, 0, W, H);
      personCtx.globalCompositeOperation = "destination-in";
      personCtx.drawImage(maskCanvas, 0, 0, W, H);
      personCtx.globalCompositeOperation = "source-over";
      return { canvas: person, center: { x: (sx / sum / w) * W, y: (sy / sum / h) * H }, top: (top / h) * H };
    },
  };
}
