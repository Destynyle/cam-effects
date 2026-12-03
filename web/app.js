/*
 * cam-effects — version web
 * ─────────────────────────
 * Noyau commun : caméra, boucle de rendu, modèles MediaPipe chargés à la
 * demande (mains, segmentation), enregistrement, sélection de l'effet.
 *
 * Chaque effet (effects/*.js) exporte :
 *   { id, label, help, needs: { hands?, segmenter? }, create(env) → instance }
 * instance :
 *   frame(f)          dessine une image (f = { ctx, source, W, H, u, now, hands, seg })
 *   controls          [{ id, label, title? }] — boutons propres à l'effet
 *   onControl(id)     clic sur un bouton
 *   isActive(id)      bouton surligné ?
 *   onKey(key)        touche clavier
 *   useHands          false = pas besoin des mains pour l'instant
 *   ready             promesse optionnelle : ressources chargées (attendue au rendu vidéo)
 * Effets à panneau (panel: true, modes chat) : le canvas contient la caméra
 * (0,0,W,H) + un panneau carré à droite (paysage) ou en dessous (portrait) ;
 * f.panel = { x, y, w, h }. needs.face → f.face (visage + blendshapes).
 * needs.gestures → f.hands vient du GestureRecognizer (h.gesture en plus).
 * useSeg / useFace (instance) : false → pas de segmentation / visage pour cette image.
 * Optionnel sur l'effet : variants [{ id, label, params }] — versions proposées
 * au rendu vidéo (video.html) ; `params` arrive dans env.params de create().
 */

import { TABS } from "./effects/index.js";
import { toggleSigns } from "./signs.js";
import { models, ensureModel, handsKind, detectHands, detectGestures, detectFace, segment } from "./mediapipe.js";

const ALL = TABS.flatMap((t) => t.effects);
const tabOf = (def) => TABS.find((t) => t.effects.includes(def));

const REF_W = 640;   // les tailles des effets sont pensées pour 640px


// ══════════════════════════════════════════════════════════════════════════════
// État & DOM
// ══════════════════════════════════════════════════════════════════════════════

const $ = (s) => document.querySelector(s);
const video  = $("#video");
const out    = $("#out");
const ctx    = out.getContext("2d");

// image propre de la caméra (miroir en frontale) — source commune des effets
const frameCanvas = document.createElement("canvas");
const frameCtx    = frameCanvas.getContext("2d");

const params = new URLSearchParams(location.search);
const state = {
  facing: "user",
  stream: null,
  def: ALL.find((e) => e.id === params.get("effect")) || ALL[0],
  lastByTab: {},      // dernier effet choisi par onglet
  W: 0, H: 0,         // taille de la caméra (hors panneau)
  panel: null,        // { x, y, w, h } en mode chat
  fx: null,
  lastTime: -1,
  seg: null,
  recorder: null,
  helpTimer: 0,
};

function setStatus(msg) { $("#status").textContent = msg || ""; }


// ══════════════════════════════════════════════════════════════════════════════
// Effets
// ══════════════════════════════════════════════════════════════════════════════

function env() {
  const { W, H } = state;
  return { W, H, u: Math.max(W, H) / REF_W, params, refreshControls: syncControls, setStatus, toggleSigns };
}

// taille du canvas : caméra seule, ou caméra + panneau carré (côté ou dessous)
function layout() {
  if (state.recorder) return;   // pas de changement de taille pendant un enregistrement
  const { W, H } = state;
  let cw = W, ch = H, panel = null;
  if (state.def.panel) {
    if (innerWidth >= innerHeight) { panel = { x: W, y: 0, w: H, h: H }; cw = W + H; }
    else                           { panel = { x: 0, y: H, w: W, h: W }; ch = H + W; }
  }
  state.panel = panel;
  if (out.width !== cw || out.height !== ch) { out.width = cw; out.height = ch; }
}

function startEffect(def) {
  state.def = def;
  if (!def.id.includes("ninjutsu")) toggleSigns(false);
  const tab = tabOf(def);
  state.lastByTab[tab.id] = def;
  layout();
  state.fx = def.create(env());
  state.seg = null;
  if (def.needs?.hands) ensureModel(handsKind(def), setStatus).catch(() => {});
  if (def.needs?.segmenter) ensureModel("segmenter", setStatus).catch(() => {});
  if (def.needs?.face) ensureModel("face", setStatus).catch(() => {});
  if (def.needs?.gestures) ensureModel("gestures", setStatus).catch(() => {});

  // onglets + liste d'effets de l'onglet (cachée s'il n'y en a qu'un)
  $("#tabs").querySelectorAll("button").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab.id));
  select.replaceChildren(...tab.effects.map((e) => new Option(e.label, e.id)));
  select.hidden = tab.effects.length < 2;
  select.value = def.id;
  const url = new URL(location.href);
  url.searchParams.set("effect", def.id);
  if (params.get("effect") !== def.id) url.searchParams.delete("mode");
  history.replaceState(null, "", url);

  buildControls();
  showHelp(true, 7000);
}

function buildControls() {
  const box = $("#fx-controls");
  box.replaceChildren();
  for (const c of state.fx.controls || []) {
    const b = document.createElement("button");
    b.textContent = c.label;
    if (c.title) b.title = c.title;
    b.dataset.id = c.id;
    b.addEventListener("click", () => { state.fx.onControl?.(c.id); syncControls(); });
    box.append(b);
  }
  syncControls();
}

function syncControls() {
  const fx = state.fx;
  $("#fx-controls").querySelectorAll("button").forEach((b) =>
    b.classList.toggle("active", !!fx.isActive?.(b.dataset.id)));
  // les libellés peuvent changer (ex. nombre de clones)
  for (const c of fx.controls || []) {
    const b = $(`#fx-controls [data-id="${c.id}"]`);
    if (b && b.textContent !== c.label) b.textContent = c.label;
  }
}

function showHelp(show, autoHideMs) {
  const help = $("#help");
  clearTimeout(state.helpTimer);
  help.innerHTML = `<b>${state.def.label}</b><br>${state.def.help}`;
  help.classList.toggle("hidden", !show);
  if (show && autoHideMs) state.helpTimer = setTimeout(() => help.classList.add("hidden"), autoHideMs);
}


// ══════════════════════════════════════════════════════════════════════════════
// Caméra & boucle
// ══════════════════════════════════════════════════════════════════════════════

async function startCamera() {
  state.stream?.getTracks().forEach((t) => t.stop());
  state.stream = await navigator.mediaDevices.getUserMedia({
    video: { facingMode: state.facing, width: { ideal: 1280 }, height: { ideal: 720 } },
    audio: false,
  });
  video.srcObject = state.stream;
  await video.play();

  const W = video.videoWidth, H = video.videoHeight;
  state.W = frameCanvas.width = W;
  state.H = frameCanvas.height = H;
  state.lastTime = -1;
  startEffect(state.def);   // la résolution a pu changer : on recrée l'effet
}

function tick() {
  requestAnimationFrame(tick);
  if (!state.fx || video.readyState < 2 || video.currentTime === state.lastTime) return;
  state.lastTime = video.currentTime;

  const { W, H } = state;
  const now = performance.now();
  const def = state.def, fx = state.fx;

  frameCtx.save();
  if (state.facing === "user") { frameCtx.translate(W, 0); frameCtx.scale(-1, 1); }
  frameCtx.drawImage(video, 0, 0, W, H);
  frameCtx.restore();

  let hands = null;
  const hk = handsKind(def);
  if (def.needs?.hands && fx.useHands !== false && models[hk]) hands = detectHands(frameCanvas, hk);
  if (def.needs?.gestures && models.gestures) hands = detectGestures(frameCanvas);
  // fx.useSeg / fx.useFace === false : l'effet n'en a pas besoin pour cette image
  if (def.needs?.segmenter && models.segmenter && fx.useSeg !== false) state.seg = segment(frameCanvas, state.seg);
  const face = def.needs?.face && models.face && fx.useFace !== false ? detectFace(frameCanvas) : null;

  ctx.save();
  fx.frame({ ctx, source: frameCanvas, W, H, u: Math.max(W, H) / REF_W, now, hands, seg: state.seg, face, panel: state.panel });
  ctx.restore();
}


// ══════════════════════════════════════════════════════════════════════════════
// Enregistrement
// ══════════════════════════════════════════════════════════════════════════════

function toggleRecording() {
  const btn = $("#btn-rec");
  if (state.recorder) { state.recorder.stop(); return; }

  const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
  const rec = new MediaRecorder(out.captureStream(30), type ? { mimeType: type } : undefined);
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  rec.onstop = () => {
    const blob = new Blob(chunks, { type: rec.mimeType });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${state.def.id}_${Date.now()}.${rec.mimeType.includes("mp4") ? "mp4" : "webm"}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
    state.recorder = null;
    btn.classList.remove("rec");
    btn.textContent = "●";
    layout();   // l'orientation a pu changer pendant l'enregistrement
  };
  rec.start(1000);
  state.recorder = rec;
  btn.classList.add("rec");
  btn.textContent = "■";
}


function takePhoto() {
  out.toBlob((blob) => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${state.def.id}_${Date.now()}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }, "image/png");
  const flash = $("#flash");
  flash.classList.remove("on");
  void flash.offsetWidth;   // relance l'animation
  flash.classList.add("on");
}


// ══════════════════════════════════════════════════════════════════════════════
// UI
// ══════════════════════════════════════════════════════════════════════════════

const select = $("#effect");
select.addEventListener("change", () => startEffect(ALL.find((e) => e.id === select.value)));

for (const tab of TABS) {
  const b = document.createElement("button");
  b.textContent = tab.label;
  b.dataset.tab = tab.id;
  b.addEventListener("click", () => {
    if (tabOf(state.def) === tab) return;
    startEffect(state.lastByTab[tab.id] || tab.effects[0]);
  });
  $("#tabs").append(b);
}

// rotation du téléphone : panneau à côté ↔ dessous
addEventListener("resize", () => { if (state.fx && state.def.panel) layout(); });

$("#btn-start").addEventListener("click", async () => {
  $("#btn-start").disabled = true;
  try {
    await startCamera();
  } catch (e) {
    $("#btn-start").disabled = false;
    $("#start p").textContent = `Caméra inaccessible : ${e.message}. La page doit être servie en HTTPS (ou localhost).`;
    return;
  }
  $("#start").remove();
  $("#bar").classList.remove("hidden");
  requestAnimationFrame(tick);
});

$("#btn-flip").addEventListener("click", async () => {
  state.facing = state.facing === "user" ? "environment" : "user";
  try { await startCamera(); } catch (e) { setStatus(`caméra : ${e.message}`); }
});
$("#btn-rec").addEventListener("click", toggleRecording);
$("#btn-photo").addEventListener("click", takePhoto);
$("#btn-help").addEventListener("click", () => showHelp($("#help").classList.contains("hidden")));

// tap sur l'image (mobile) ou touche H : masquer / afficher la barre
out.addEventListener("click", () => $("#bar").classList.toggle("hidden"));

addEventListener("keydown", (e) => {
  if (e.target.tagName === "SELECT") return;
  if (e.key === "h") { $("#bar").classList.toggle("hidden"); return; }
  if (e.key === "?") { $("#btn-help").click(); return; }
  if (e.key === "p") { takePhoto(); return; }
  if (e.key === "Escape") { toggleSigns(false); return; }
  state.fx?.onKey?.(e.key);
  syncControls();
});

// script prêt : on peut démarrer
$("#btn-start").disabled = false;
$("#btn-start").textContent = "Démarrer la caméra";
