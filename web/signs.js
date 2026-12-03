/*
 * Guide des signes ninjutsu — panneau « Gestes » (bouton dans les onglets Ninjutsu)
 * ─────────────────────────────────────────────────────────────────────────────
 * Schémas : models/signs_diagrams.json (export_sign_diagrams.py), squelettes des
 * deux mains relevés sur une vidéo tuto ; signes listés dans "_approx" : mains du
 * dataset placées à la main (position relative estimée).
 */

import { JUTSU_COMBOS } from "./effects/ninjutsu.js";
import { HAND_CONNECTIONS } from "./effects/common.js";

const DIAGRAMS_URL = new URL("./models/signs_diagrams.json", import.meta.url).href;
const TUTO_URL = "https://www.youtube.com/watch?v=W5Vj4j4OfIk";

// ordre du zodiaque, comme dans Naruto
export const SIGNS = {
  Rat:    { fr: "Rat",      jp: "Ne",      how: "Index et majeur d'une main levés, l'autre main les enserre." },
  Ox:     { fr: "Bœuf",     jp: "Ushi",    how: "Mains croisées : l'une à plat à l'horizontale, l'autre verticale par-dessus, doigts tendus, pouces écartés." },
  Tiger:  { fr: "Tigre",    jp: "Tora",    how: "Doigts entrelacés, index et majeurs tendus et joints vers le haut." },
  Hare:   { fr: "Lièvre",   jp: "U",       how: "Une main en pistolet (pouce levé, index tendu) glissée dans l'autre, qui l'enveloppe en gardant l'auriculaire tendu." },
  Dragon: { fr: "Dragon",   jp: "Tatsu",   how: "Doigts entrelacés à plat devant le ventre, pouces et index en losange." },
  Snake:  { fr: "Serpent",  jp: "Mi",      how: "Mains jointes, doigts entrelacés et serrés. Difficile à détecter : la caméra voit mal les doigts cachés." },
  Horse:  { fr: "Cheval",   jp: "Uma",     how: "Doigts repliés, index tendus qui se touchent en triangle vers le haut, pouces joints." },
  Ram:    { fr: "Bélier",   jp: "Hitsuji", how: "Index et majeurs levés et joints, les autres doigts repliés les uns sur les autres." },
  Monkey: { fr: "Singe",    jp: "Saru",    how: "Mains à plat, l'une posée en travers sur l'autre." },
  Bird:   { fr: "Oiseau",   jp: "Tori",    how: "Paumes jointes, doigts vers le haut." },
  Dog:    { fr: "Chien",    jp: "Inu",     how: "Une main à plat posée à l'horizontale sur le dos de l'autre." },
  Boar:   { fr: "Sanglier", jp: "I",       how: "Mains en coupe, dos des doigts qui se touchent, pointes vers le bas." },
};

const COLORS = ["#4f8cff", "#ff9a3c"];
let built = false;

function drawDiagram(canvas, hands) {
  const dpr = devicePixelRatio || 1;
  const size = canvas.clientWidth || 150;
  canvas.width = canvas.height = size * dpr;
  const ctx = canvas.getContext("2d");
  ctx.scale(dpr, dpr);
  const pts = hands.flat();
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) || 1;
  const s = (size * 0.82) / span;
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  const T = ([x, y]) => [size / 2 + (x - cx) * s, size / 2 + (y - cy) * s];
  hands.forEach((h, i) => {
    ctx.strokeStyle = ctx.fillStyle = COLORS[i];
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const [a, b] of HAND_CONNECTIONS) { ctx.moveTo(...T(h[a])); ctx.lineTo(...T(h[b])); }
    ctx.stroke();
    for (const p of h) { const [x, y] = T(p); ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill(); }
  });
}

async function build(box) {
  let diagrams = {};
  try { diagrams = await (await fetch(DIAGRAMS_URL)).json(); } catch { /* schémas indisponibles */ }

  const approx = new Set(diagrams._approx ?? []);
  const usedIn = {};
  for (const [seq, name] of JUTSU_COMBOS) for (const s of seq) (usedIn[s] ??= new Set()).add(name);

  const combos = JUTSU_COMBOS.map(([seq, name]) =>
    `<li><b>${name}</b><span>${seq.map((s) => SIGNS[s]?.fr ?? s).join(" → ")}</span></li>`).join("");

  box.innerHTML = `
    <header>
      <h2>Gestes</h2>
      <button class="close" aria-label="Fermer">✕</button>
    </header>
    <ul class="combos">${combos}</ul>
    <p class="note">Schémas relevés sur la vidéo <a href="${TUTO_URL}" target="_blank" rel="noopener">tuto des signes</a>
      (bleu = main de gauche à l'image, orange = main de droite).</p>
    <div class="grid">${Object.entries(SIGNS).map(([id, s]) => `
      <article>
        ${diagrams[id] ? `<canvas data-sign="${id}"></canvas>` : `<div class="nodiag">pas de schéma</div>`}
        <h3>${s.fr} <small>${s.jp}</small></h3>
        <p>${s.how}</p>
        ${approx.has(id) ? `<p class="approx">schéma approximatif (absent de la vidéo)</p>` : ""}
        ${usedIn[id] ? `<p class="used">${[...usedIn[id]].join(" · ")}</p>` : ""}
      </article>`).join("")}
    </div>`;

  box.querySelector(".close").addEventListener("click", () => toggleSigns(false));
  requestAnimationFrame(() => box.querySelectorAll("canvas[data-sign]")
    .forEach((c) => drawDiagram(c, diagrams[c.dataset.sign])));
}

export function toggleSigns(show) {
  const box = document.querySelector("#signs");
  if (!box) return;
  const open = show ?? box.classList.contains("hidden");
  box.classList.toggle("hidden", !open);
  if (open && !built) { built = true; build(box); }
}
