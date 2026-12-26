import blobArt from "./blob_art.js";
import handChakra from "./hand_chakra.js";
import multiClone from "./multi_clone.js";
import ninjutsu from "./ninjutsu.js";
import shapeControl from "./shape_control.js";
import catMemes from "./cat_memes.js";
import newYear from "./new_year.js";
import photobooth from "./photobooth.js";

// effets plein écran (aussi proposés sur la page vidéo)
export const EFFECTS = [blobArt, handChakra, multiClone, ninjutsu, shapeControl];

// onglets de la page live ; Memes a un panneau (cam | chat), Ninjutsu reste plein écran
export const TABS = [
  { id: "effects",  label: "Effets",   effects: EFFECTS.filter((e) => e !== ninjutsu) },
  { id: "memes",    label: "Memes",    effects: [catMemes] },
  { id: "ninjutsu", label: "Ninjutsu", effects: [ninjutsu] },
  { id: "photobooth", label: "Photobooth", effects: [photobooth] },
  { id: "newyear",  label: "2027",     effects: [newYear] },
];
