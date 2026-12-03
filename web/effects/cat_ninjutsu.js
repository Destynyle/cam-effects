/*
 * Ninjutsu chat — l'effet Ninjutsu à gauche, un chat à droite au jutsu réussi
 */

import ninjutsu, { JUTSU_COMBOS } from "./ninjutsu.js";
import { createCatPanel } from "../cats.js";
import { sans } from "./common.js";

const CAT_HOLD_MS = 5000;   // durée d'affichage du chat après un jutsu

const JUTSU_IDS = {
  "Katon : Goukakyuu no Jutsu": "jutsu_katon",
  "Kage Bunshin no Jutsu":      "jutsu_kage_bunshin",
  "Chidori":                    "jutsu_chidori",
  "Kuchiyose no Jutsu":         "jutsu_kuchiyose",
  "Doton : Doryuheki":          "jutsu_doton",
};
const LABELS = {
  ninja_idle: "En attente…",
  ...Object.fromEntries(Object.entries(JUTSU_IDS).map(([name, id]) => [id, name])),
};

export default {
  id: "cat_ninjutsu",
  label: "Ninjutsu chat",
  tab: "ninjutsu",
  panel: true,
  help: ninjutsu.help + "<br>Le chat apparaît quand le jutsu est réussi.",
  needs: ninjutsu.needs,

  create(env) {
    const inner = ninjutsu.create(env);
    const panel = createCatPanel();
    panel.preload(["ninja_idle", ...Object.values(JUTSU_IDS)]);
    let lastJutsu = null, catUntil = 0;

    return {
      ready: Promise.all([inner.ready, panel.ready]),
      controls: inner.controls,
      onControl: (id) => inner.onControl(id),
      isActive: (id) => inner.isActive(id),
      onKey: (k) => inner.onKey(k),
      get useSeg() { return inner.useSeg; },
      get useFace() { return inner.useFace; },
      frame(f) {
        inner.frame(f);
        const { ctx, now, panel: rect } = f;

        const j = inner.jutsu;
        if (j && j !== lastJutsu) {
          panel.show(JUTSU_IDS[j], now);
          catUntil = now + CAT_HOLD_MS;
        }
        lastJutsu = j;
        if (!j && now > catUntil) panel.show("ninja_idle", now);

        panel.draw(ctx, rect, now, LABELS);
        if (panel.current === "ninja_idle") drawCombos(ctx, rect, inner.combo);
      },
    };
  },
};

// liste des combos sur le panneau d'attente, signes déjà faits en vert
function drawCombos(ctx, { x, y, w, h }, combo) {
  const s = Math.min(w, h) / 400;
  ctx.textAlign = "center";
  ctx.font = sans(13 * s, "600");
  let ty = y + 26 * s;
  for (const [seq, name] of JUTSU_COMBOS) {
    ctx.fillStyle = "rgba(230,230,230,.85)";
    ctx.fillText(name, x + w / 2, ty);
    ty += 16 * s;
    const done = matchedPrefix(seq, combo);
    ctx.fillStyle = done ? "#50dc78" : "#888";
    ctx.fillText(seq.map((sg, i) => (i < done ? `[${sg}]` : sg)).join(" → "), x + w / 2, ty);
    ty += 22 * s;
  }
  ctx.textAlign = "left";
}

// nombre de signes du combo déjà enchaînés à la fin de la séquence en cours
function matchedPrefix(seq, combo) {
  for (let n = Math.min(seq.length, combo.length); n > 0; n--) {
    if (combo.slice(-n).every((sg, i) => sg === seq[i])) return n;
  }
  return 0;
}
