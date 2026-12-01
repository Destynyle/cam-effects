import blobArt from "./blob_art.js";
import handChakra from "./hand_chakra.js";
import multiClone from "./multi_clone.js";
import ninjutsu from "./ninjutsu.js";
import shapeControl from "./shape_control.js";
import catMemes from "./cat_memes.js";
import catNinjutsu from "./cat_ninjutsu.js";

// effets plein écran (aussi proposés sur la page vidéo)
export const EFFECTS = [blobArt, handChakra, multiClone, ninjutsu, shapeControl];

// onglets de la page live ; les modes chat ont un panneau (cam | chat)
export const TABS = [
  { id: "effects",  label: "Effets",   effects: EFFECTS },
  { id: "memes",    label: "Memes",    effects: [catMemes] },
  { id: "ninjutsu", label: "Ninjutsu", effects: [catNinjutsu] },
];
