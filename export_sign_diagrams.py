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
Signes sans deux mains détectées (ex. Snake, doigts entrelacés) : absents.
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


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--video", type=Path, required=True)
    p.add_argument("--labels", type=Path, required=True)
    args = p.parse_args()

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

    OUT.write_text(json.dumps(out, separators=(",", ":")))
    print(f"[+] {len(out)} signes → {OUT} ({OUT.stat().st_size / 1024:.0f} Ko) : {', '.join(out)}")
    missing = sorted({l for _, _, l in segments} - set(out))
    if missing:
        print(f"    sans schéma (moins de {MIN_FRAMES} images à deux mains) : {', '.join(missing)}")


if __name__ == "__main__":
    main()
