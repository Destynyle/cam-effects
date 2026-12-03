"""
export_sign_diagrams.py — Squelettes de référence des signes pour le schéma du site
──────────────────────────────────────────────────────────────────────────────────
Pour chaque signe d'une vidéo étiquetée : on détecte les deux mains image par
image, on recentre sur les poignets (échelle = taille de main), et on garde
l'image la plus proche de la médiane → un squelette lisible, avec la vraie
position d'une main par rapport à l'autre.
(Le dataset CSV ne convient pas : chaque main y est normalisée sur son propre
poignet, la position relative des mains est perdue.)

Usage :
  python export_sign_diagrams.py --video clip.mp4 --labels data/clip.labels.csv
Sortie : web/models/signs_diagrams.json  { "Tiger": [[[x, y] × 21], [[x, y] × 21]], … }
Signes absents de la vidéo ou sans deux mains détectées (Ox, Hare, Snake) :
squelettes médians du dataset d'entraînement, chaque main y étant normalisée sur
son propre poignet → la position relative des mains est posée à la main (OFFSETS)
et le signe est listé dans "_approx".
  python export_sign_diagrams.py --dataset-only   # complète le JSON existant
"""

import argparse
import json
from pathlib import Path

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

from effects.ninjutsu import palm_center
from video_to_csv import load_labels, MODEL

OUT = Path("web/models/signs_diagrams.json")
MIN_FRAMES = 10
# poignet de la 2e main par rapport à la 1re, en tailles de main (choisi à l'œil)
OFFSETS = {"Ox": (-0.9, 0.1), "Hare": (-1.4, 0.0), "Snake": (-0.9, 0.0)}


def from_dataset(out):
    """Ajoute les signes de OFFSETS absents de out, depuis le dataset d'entraînement."""
    from train import REPO_CSV, load_csv
    df = load_csv(REPO_CSV)
    approx = []
    for lab, (dx, dy) in OFFSETS.items():
        if lab in out:
            continue
        d = df[df.label == lab]
        A = np.stack([d[[f"h{h}_{i}_{a}" for i in range(21) for a in "xy"]].values.reshape(-1, 21, 2)
                      for h in (1, 2)], 1)                     # (n, 2 mains, 21, xy)
        flat = A.reshape(len(A), -1)
        hands = A[np.argmin(np.linalg.norm(flat - np.median(flat, axis=0), axis=1))].copy()
        hands[1] += (dx, dy)
        hands -= (hands[0, 0] + hands[1, 0]) / 2               # centre = milieu des poignets
        hands = hands[np.argsort(hands[:, 9, 0])]              # bleu = main de gauche à l'image
        out[lab] = np.round(hands, 3).tolist()
        approx.append(lab)
    out["_approx"] = sorted(set(out.get("_approx", [])) | set(approx))
    return approx


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--video", type=Path)
    p.add_argument("--labels", type=Path)
    p.add_argument("--dataset-only", action="store_true",
                   help="ne relit pas la vidéo, complète le JSON existant depuis le dataset")
    args = p.parse_args()

    if args.dataset_only:
        out = json.loads(OUT.read_text())
        added = from_dataset(out)
        OUT.write_text(json.dumps(out, separators=(",", ":")))
        print(f"[+] depuis le dataset : {', '.join(added) or 'rien'} → {OUT}")
        return
    if not (args.video and args.labels):
        p.error("--video et --labels requis (ou --dataset-only)")

    segments = load_labels(args.labels)
    det = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(MODEL)),
        running_mode=vision.RunningMode.VIDEO, num_hands=2))
    cap = cv2.VideoCapture(str(args.video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    W, H = cap.get(cv2.CAP_PROP_FRAME_WIDTH), cap.get(cv2.CAP_PROP_FRAME_HEIGHT)

    frames, i = {}, 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = i / fps
        i += 1
        res = det.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB,
                                            data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)), int(t * 1000))
        lab = next((l for s, e, l in segments if s <= t <= e), None)
        if lab is None or len(res.hand_landmarks) != 2:
            continue
        hands = sorted(res.hand_landmarks, key=lambda lm: palm_center(lm)[0])
        frames.setdefault(lab, []).append([[[q.x * W, q.y * H] for q in h] for h in hands])

    out = {}
    for lab, fs in sorted(frames.items()):
        if len(fs) < MIN_FRAMES:
            continue
        A = np.array(fs)                                        # (n, 2 mains, 21, xy)
        center = (A[:, 0, 0] + A[:, 1, 0]) / 2                  # milieu des poignets
        size = (np.linalg.norm(A[:, 0, 0] - A[:, 0, 9], axis=1) +
                np.linalg.norm(A[:, 1, 0] - A[:, 1, 9], axis=1)) / 2
        N = (A - center[:, None, None, :]) / size[:, None, None, None]
        flat = N.reshape(len(N), -1)
        k = np.argmin(np.linalg.norm(flat - np.median(flat, axis=0), axis=1))
        out[lab] = np.round(N[k], 3).tolist()

    video_signs = list(out)
    added = from_dataset(out)
    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print(f"[+] {len(video_signs)} signes de la vidéo + {len(added)} du dataset → {OUT} ({OUT.stat().st_size / 1024:.0f} Ko) : {', '.join(video_signs + added)}")
    missing = sorted({l for _, _, l in segments} - set(out))
    if missing:
        print(f"    sans schéma (moins de {MIN_FRAMES} images à deux mains) : {', '.join(missing)}")


if __name__ == "__main__":
    main()
