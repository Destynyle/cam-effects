"""
video_to_csv.py — Extrait des exemples de signes ninjutsu d'une vidéo étiquetée
───────────────────────────────────────────────────────────────────────────────
Lit une vidéo + un fichier d'étiquettes (start,end,label en secondes), détecte
les deux mains avec MediaPipe et écrit les lignes au format du dataset
(label + 126 valeurs, mains triées gauche → droite, normalisées au poignet),
plus leur copie miroir (comme le dataset d'origine).

Usage :
  python video_to_csv.py --video clip.mp4 --labels data/clip.labels.csv --out data/clip.csv
  python train_mlp.py --extra data/clip.csv
"""

import argparse
import csv
from pathlib import Path

import cv2
import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision

from effects.ninjutsu import normalize_hand, palm_center

MODEL = Path("models/hand_landmarker.task")


def load_labels(path: Path):
    rows = [l for l in path.read_text().splitlines() if l.strip() and not l.startswith("#")]
    return [(float(s), float(e), lab) for s, e, lab in csv.reader(rows[1:])]


def mirror(values):
    """Miroir horizontal : x négés et mains échangées (gauche ↔ droite)."""
    h1, h2 = values[:63], values[63:]
    flip = lambda h: [-v if i % 3 == 0 else v for i, v in enumerate(h)]
    return flip(h2) + flip(h1)


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--video", type=Path, required=True)
    p.add_argument("--labels", type=Path, required=True)
    p.add_argument("--out", type=Path, required=True)
    args = p.parse_args()

    segments = load_labels(args.labels)
    detector = vision.HandLandmarker.create_from_options(vision.HandLandmarkerOptions(
        base_options=mp_python.BaseOptions(model_asset_path=str(MODEL)),
        running_mode=vision.RunningMode.VIDEO, num_hands=2,
        min_hand_detection_confidence=0.5, min_hand_presence_confidence=0.5,
        min_tracking_confidence=0.5))

    cap = cv2.VideoCapture(str(args.video))
    fps = cap.get(cv2.CAP_PROP_FPS) or 30
    rows, seen, frame_i = [], {}, 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        t = frame_i / fps
        frame_i += 1
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
        res = detector.detect_for_video(image, int(t * 1000))
        label = next((lab for s, e, lab in segments if s <= t <= e), None)
        if label is None:
            continue
        seen.setdefault(label, [0, 0])[1] += 1
        if len(res.hand_landmarks) != 2:          # signe à deux mains : on exige les deux
            continue
        hands = sorted(res.hand_landmarks, key=lambda lm: palm_center(lm)[0])
        values = normalize_hand(hands[0]) + normalize_hand(hands[1])
        rows += [[label] + values, [label] + mirror(values)]
        seen[label][0] += 1

    header = ["label"] + [f"h{h}_{i}_{ax}" for h in (1, 2) for i in range(21) for ax in "xyz"]
    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", newline="") as f:
        w = csv.writer(f)
        w.writerow(header)
        w.writerows(rows)
    print(f"[+] {len(rows)} lignes (miroirs compris) → {args.out}")
    for lab, (kept, total) in sorted(seen.items()):
        print(f"    {lab:8s} {kept:4d}/{total:4d} images avec 2 mains")


if __name__ == "__main__":
    main()
