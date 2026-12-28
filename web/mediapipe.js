/*
 * MediaPipe — chargé une fois, à la demande, partagé par le live et le rendu vidéo
 */

const MP_VERSION = "1.2.3";
const MP_URL     = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MP_VERSION}`;
const HAND_MODEL =
  "https://storage.googleapis.com/mediapipe-models/" +
  "hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task";
const SEG_MODEL  =
  "https://storage.googleapis.com/mediapipe-models/" +
  "image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";

const GESTURE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/" +
  "gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task";
const FACE_MODEL =
  "https://storage.googleapis.com/mediapipe-models/" +
  "face_landmarker/face_landmarker/float16/1/face_landmarker.task";

const SEG_SIZE = 256;   // plus grand côté de l'image envoyée au segmenteur

// tracés du visage (yeux, sourcils, lèvres, ovale) : [[début, fin], …], connu une fois MediaPipe chargé
export let FACE_CONTOURS = [];

export const models = { hands: null, handsMulti: null, segmenter: null, face: null, gestures: null };

// modèle de mains d'un effet : needs.hands === "multi" → jusqu'à 4 mains (l'effet choisit lesquelles suivre)
export const handsKind = (def) => (def.needs?.hands === "multi" ? "handsMulti" : "hands");
const loading = {};

let visionPromise = null;
function loadVision() {
  visionPromise ??= (async () => {
    const mod = await import(`${MP_URL}/vision_bundle.mjs`);
    FACE_CONTOURS = (mod.FaceLandmarker.FACE_LANDMARKS_CONTOURS ?? []).map((c) => [c.start, c.end]);
    const fileset = await mod.FilesetResolver.forVisionTasks(`${MP_URL}/wasm`);
    return { ...mod, fileset };
  })().catch((e) => { visionPromise = null; throw e; });   // échec réseau : on pourra réessayer
  return visionPromise;
}

// WebGL émulé en logiciel (SwiftShader, llvmpipe…) : le délégué GPU y est ~20× plus lent que le CPU
function softwareGL() {
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) return true;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    const name = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : "";
    return /swiftshader|llvmpipe|softpipe|software/i.test(name);
  } catch {
    return true;
  }
}

async function createWithFallback(Task, fileset, options) {
  const withDelegate = (delegate) => ({ ...options, baseOptions: { ...options.baseOptions, delegate } });
  const order = softwareGL() ? ["CPU", "GPU"] : ["GPU", "CPU"];
  try {
    return await Task.createFromOptions(fileset, withDelegate(order[0]));
  } catch {
    return await Task.createFromOptions(fileset, withDelegate(order[1]));
  }
}

const LABELS = { hands: "modèle main", handsMulti: "modèle main", segmenter: "modèle silhouette", face: "modèle visage", gestures: "modèle gestes" };

function createModel(kind, { HandLandmarker, ImageSegmenter, FaceLandmarker, GestureRecognizer, fileset }) {
  switch (kind) {
    case "hands":
    case "handsMulti":
      return createWithFallback(HandLandmarker, fileset, {
        baseOptions: { modelAssetPath: HAND_MODEL },
        runningMode: "VIDEO",
        numHands: kind === "handsMulti" ? 4 : 2,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    case "gestures":   // mains + geste reconnu (mêmes landmarks que "hands")
      return createWithFallback(GestureRecognizer, fileset, {
        baseOptions: { modelAssetPath: GESTURE_MODEL },
        runningMode: "VIDEO",
        numHands: 4,   // plusieurs personnes possibles : l'effet garde celles de la personne suivie
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    case "segmenter":
      return createWithFallback(ImageSegmenter, fileset, {
        baseOptions: { modelAssetPath: SEG_MODEL },
        runningMode: "VIDEO",
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
    case "face":
      return createWithFallback(FaceLandmarker, fileset, {
        baseOptions: { modelAssetPath: FACE_MODEL },
        runningMode: "VIDEO",
        numFaces: 4,   // on garde le visage le plus au centre (detectFace)
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    default:
      return Promise.reject(new Error(`modèle inconnu : ${kind}`));
  }
}

// charge un modèle ("hands" | "handsMulti" | "gestures" | "segmenter" | "face") ; onStatus reçoit les messages d'état
export function ensureModel(kind, onStatus = () => {}) {
  if (models[kind]) return Promise.resolve(models[kind]);
  if (loading[kind]) return loading[kind];
  const label = LABELS[kind] ?? kind;
  onStatus(`chargement du ${label}…`);
  loading[kind] = loadVision()
    .then((vision) => createModel(kind, vision))
    .then((m) => { models[kind] = m; onStatus(""); return m; })
    .catch((e) => { console.error(e); onStatus(`${label} indisponible`); loading[kind] = null; throw e; });
  return loading[kind];
}

// MediaPipe (mode VIDEO) exige des timestamps strictement croissants,
// y compris quand on enchaîne plusieurs rendus vidéo : horloge commune.
let lastTs = 0;
function timestamp() {
  lastTs = Math.max(lastTs + 1, performance.now());
  return lastTs;
}

function toHands(res, W, H) {
  const handed = res.handedness ?? res.handednesses ?? [];
  return (res.landmarks || []).map((lm, i) => ({
    lm,                                              // normalisé 0-1 (repère affiché)
    px: lm.map((p) => ({ x: p.x * W, y: p.y * H })), // pixels
    handed: handed[i]?.[0]?.categoryName ?? null,
    // GestureRecognizer uniquement : { name: "Thumb_Up" | "Victory" | …, score }
    gesture: res.gestures?.[i]?.[0]
      ? { name: res.gestures[i][0].categoryName, score: res.gestures[i][0].score }
      : undefined,
  }));
}

export function detectHands(canvas, kind = "hands") {
  return toHands(models[kind].detectForVideo(canvas, timestamp()), canvas.width, canvas.height);
}

// mains + geste : None, Closed_Fist, Open_Palm, Pointing_Up, Thumb_Down, Thumb_Up, Victory, ILoveYou
export function detectGestures(canvas) {
  return toHands(models.gestures.recognizeForVideo(canvas, timestamp()), canvas.width, canvas.height);
}

// visage le plus proche du centre de l'image → { lm, px, blend: { jawOpen: 0.8, … }, others, all } ou null
// others = centres (pixels) des autres visages, pour attribuer les mains à la bonne personne
export function detectFace(canvas) {
  const res = models.face.detectForVideo(canvas, timestamp());
  const faces = res.faceLandmarks ?? [];
  if (!faces.length) return null;
  const W = canvas.width, H = canvas.height;
  // distance au centre en pixels (nez = point 1)
  const off = (lm) => Math.hypot((lm[1].x - 0.5) * W, (lm[1].y - 0.5) * H);
  let best = 0;
  for (let i = 1; i < faces.length; i++) if (off(faces[i]) < off(faces[best])) best = i;
  const lm = faces[best];
  const blend = {};
  for (const c of res.faceBlendshapes?.[best]?.categories ?? []) blend[c.categoryName] = c.score;
  const others = faces.filter((_, i) => i !== best).map((f) => ({ x: f[1].x * W, y: f[1].y * H }));
  // all = points (pixels) de tous les visages, le principal en premier
  const toPx = (f) => f.map((p) => ({ x: p.x * W, y: p.y * H }));
  const px = toPx(lm);
  return { lm, px, blend, others, all: [px, ...faces.filter((_, i) => i !== best).map(toPx)] };
}

// segmentation de personne → { mask: Float32Array, w, h } (réutilise `prev` si possible)
const segCanvas = document.createElement("canvas");
const segCtx    = segCanvas.getContext("2d");

export function segment(canvas, prev = null) {
  const s = SEG_SIZE / Math.max(canvas.width, canvas.height);
  const w = Math.round(canvas.width * s), h = Math.round(canvas.height * s);
  if (segCanvas.width !== w || segCanvas.height !== h) { segCanvas.width = w; segCanvas.height = h; }
  segCtx.drawImage(canvas, 0, 0, w, h);

  let out = prev;
  models.segmenter.segmentForVideo(segCanvas, timestamp(), (res) => {
    const m = res.confidenceMasks?.[0];
    if (!m) return;
    const data = m.getAsFloat32Array();
    if (!out || out.mask.length !== data.length) out = { mask: new Float32Array(data.length), w: m.width, h: m.height };
    out.mask.set(data);
  });
  return out;
}
