/*
 * Multi-Clone Jutsu — portage de effects/multi_clone.py
 * ─────────────────────────────────────────────────────
 * La version Python calibrait un fond vide (sortir du cadre 3s) puis
 * soustrayait. Ici : segmentation de personne MediaPipe → aucune calibration.
 * La silhouette est dupliquée en cercle autour de toi.
 */

import { rgb, circle, createPersonCutout } from "./common.js";

const CLONE_COUNTS  = [2, 4, 6];
const RADIUS_FACTOR = 0.37;          // rayon du cercle (fraction du petit côté)
const CLONE_ALPHA   = 0.75;
const GLOW_COLOR    = [0, 80, 255];

export default {
  id: "multi_clone",
  label: "Multi-Clone",
  help: "Mets-toi dans le cadre : ta silhouette est dupliquée en cercle autour de toi.<br>" +
        "Bouton pour changer le nombre de clones (ou touche C).",
  needs: { segmenter: true },
  variants: CLONE_COUNTS.map((n) => ({ id: `${n}clones`, label: `${n} clones`, params: { clones: String(n) } })),

  create({ W, H, params }) {
    const wanted = CLONE_COUNTS.indexOf(+params.get("clones"));
    let countIdx = wanted >= 0 ? wanted : 1;   // 4 clones par défaut
    const cutout = createPersonCutout(W, H);
    let tick = 0;

    const fx = {
      controls: [{ id: "count", label: `${CLONE_COUNTS[countIdx]} clones`, title: "Nombre de clones" }],
      onControl() {
        countIdx = (countIdx + 1) % CLONE_COUNTS.length;
        fx.controls[0].label = `${CLONE_COUNTS[countIdx]} clones`;
      },
      onKey(key) { if (key === "c") fx.onControl("count"); },

      frame({ ctx, source, u, seg }) {
        ctx.drawImage(source, 0, 0);
        const cut = cutout.update(source, seg);
        if (!cut) return;
        const { canvas: person, center } = cut;
        tick++;

        const n = CLONE_COUNTS[countIdx];
        const radius = RADIUS_FACTOR * Math.min(W, H);
        const angles = Array.from({ length: n }, (_, i) => (2 * Math.PI / n) * i);

        // clones semi-transparents, puis l'original par-dessus
        ctx.globalAlpha = CLONE_ALPHA;
        for (const a of angles) ctx.drawImage(person, Math.cos(a) * radius, Math.sin(a) * radius);
        ctx.globalAlpha = 1;
        ctx.drawImage(person, 0, 0);

        // anneau d'énergie entre les clones
        const pulse = 6 * u * Math.sin(tick * 0.12);
        const nodes = angles.map((a) => ({
          x: center.x + Math.cos(a) * (radius + pulse),
          y: center.y + Math.sin(a) * (radius + pulse),
        }));
        ctx.strokeStyle = rgb(GLOW_COLOR);
        ctx.lineWidth = u;
        ctx.beginPath();
        nodes.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
        ctx.closePath();
        ctx.stroke();
        for (const p of nodes) {
          ctx.fillStyle = rgb(GLOW_COLOR);
          circle(ctx, p.x, p.y, 10 * u); ctx.fill();
          ctx.strokeStyle = rgb(GLOW_COLOR, 0.5);
          circle(ctx, p.x, p.y, 18 * u); ctx.stroke();
        }
      },
    };
    return fx;
  },
};
