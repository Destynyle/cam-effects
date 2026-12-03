"""
train_mlp.py — Réseau de neurones (MLP) pour les signes ninjutsu, version web
───────────────────────────────────────────────────────────────────────────────
Remplace le KNN : même entrée (126 valeurs = 2 mains × 21 points × xyz,
normalisées par rapport au poignet), sortie = probabilité de chaque signe.

Évaluation honnête : le dataset est fait de séances de capture (blocs d'images
consécutives du même signe) et chaque ligne a sa copie miroir juste à côté.
Un découpage aléatoire met des quasi-doublons en test → précision gonflée.
Ici on découpe par séance (StratifiedGroupKFold) : le test ne contient que des
séances jamais vues à l'entraînement.

Usage :
  python train_mlp.py              # compare KNN / MLP, puis exporte le MLP
  python train_mlp.py --no-export  # comparaison seule
  python train_mlp.py --extra mon_dataset.csv
Sortie : web/models/signs_mlp.json (+ .bin, poids float32)
"""

import argparse
import json
import numpy as np
import pandas as pd
from pathlib import Path
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.neighbors import KNeighborsClassifier
from sklearn.neural_network import MLPClassifier
from sklearn.metrics import accuracy_score, classification_report

from train import REPO_CSV, load_csv, FEATURE_COLS

OUT_DIR = Path("web/models")
HIDDEN = (256, 128)


def sessions(labels: pd.Series) -> np.ndarray:
    """Identifiant de séance = bloc de lignes consécutives avec le même label."""
    return (labels != labels.shift()).cumsum().to_numpy()


def augment(X: np.ndarray, rng: np.random.Generator, copies: int = 2) -> np.ndarray:
    """Copies tournées (±20° dans le plan image, chaque main indépendamment) + bruit."""
    out = []
    for _ in range(copies):
        A = X.reshape(len(X), 2, 21, 3).copy()
        for hand in range(2):
            th = rng.uniform(-np.pi / 9, np.pi / 9, len(X))
            c, s = np.cos(th)[:, None], np.sin(th)[:, None]
            x, y = A[:, hand, :, 0].copy(), A[:, hand, :, 1].copy()
            A[:, hand, :, 0] = c * x - s * y
            A[:, hand, :, 1] = s * x + c * y
        A += rng.normal(0, 0.03, A.shape)
        A[:, :, 0, :] = 0                     # le poignet reste l'origine
        out.append(A.reshape(len(X), -1))
    return np.concatenate([X, *out])


def make_mlp(seed: int = 0) -> MLPClassifier:
    return MLPClassifier(hidden_layer_sizes=HIDDEN, alpha=1e-3, batch_size=256,
                         learning_rate_init=1e-3, max_iter=60, early_stopping=True,
                         validation_fraction=0.1, n_iter_no_change=6, random_state=seed)


def standardize(X_train):
    mean, std = X_train.mean(0), X_train.std(0) + 1e-6
    return mean, std


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", type=Path, default=REPO_CSV)
    parser.add_argument("--extra", type=Path, help="CSV additionnel à fusionner")
    parser.add_argument("--folds", type=int, default=4)
    parser.add_argument("--no-export", action="store_true")
    args = parser.parse_args()

    df = load_csv(args.csv)
    groups = sessions(df["label"])
    if args.extra and args.extra.exists():
        extra = load_csv(args.extra)
        groups = np.concatenate([groups, sessions(extra["label"]) + groups.max()])
        df = pd.concat([df, extra], ignore_index=True)

    X = df[FEATURE_COLS].to_numpy(np.float32)
    labels = sorted(set(df["label"]))
    # étiquettes en entiers (l'arrêt anticipé de scikit-learn 1.8 plante sur du texte)
    y = df["label"].map({l: i for i, l in enumerate(labels)}).to_numpy()
    rng = np.random.default_rng(0)
    print(f"[+] {len(X)} lignes, {len(labels)} signes, {len(set(groups))} séances")

    # ── comparaison par séances jamais vues ──────────────────────────────────
    scores = {"KNN (k=5)": [], "MLP": [], "MLP + augmentation": []}
    y_true_all, y_pred_all = [], []
    cv = StratifiedGroupKFold(n_splits=args.folds, shuffle=True, random_state=0)
    for fold, (tr, te) in enumerate(cv.split(X, y, groups)):
        Xtr, Xte, ytr, yte = X[tr], X[te], y[tr], y[te]

        knn = KNeighborsClassifier(n_neighbors=5, n_jobs=-1).fit(Xtr, ytr)
        scores["KNN (k=5)"].append(accuracy_score(yte, knn.predict(Xte)))

        mean, std = standardize(Xtr)
        mlp = make_mlp().fit((Xtr - mean) / std, ytr)
        scores["MLP"].append(accuracy_score(yte, mlp.predict((Xte - mean) / std)))

        Xa = augment(Xtr, rng)
        ya = np.concatenate([ytr] * (len(Xa) // len(Xtr)))
        mean, std = standardize(Xa)
        mlpa = make_mlp().fit((Xa - mean) / std, ya)
        pred = mlpa.predict((Xte - mean) / std)
        scores["MLP + augmentation"].append(accuracy_score(yte, pred))
        y_true_all.append(yte); y_pred_all.append(pred)

        print(f"    pli {fold + 1}/{args.folds} : " +
              "  ".join(f"{k} {v[-1]:.1%}" for k, v in scores.items()))

    print("\n[+] Précision moyenne sur des séances jamais vues :")
    for k, v in scores.items():
        print(f"    {k:22s} {np.mean(v):.1%}  (± {np.std(v):.1%})")
    print("\n[+] Détail par signe (MLP + augmentation) :")
    print(classification_report(np.concatenate(y_true_all), np.concatenate(y_pred_all),
                                target_names=labels, digits=3))

    if args.no_export:
        return

    # ── modèle final : toutes les données + augmentation ────────────────────
    Xa = augment(X, rng)
    ya = np.concatenate([y] * (len(Xa) // len(X)))
    mean, std = standardize(Xa)
    mlp = make_mlp().fit((Xa - mean) / std, ya)
    order = [list(mlp.classes_).index(i) for i in range(len(labels))]

    # binaire : mean, std, puis (W, b) de chaque couche, float32 little-endian
    layers = []
    for i, (W, b) in enumerate(zip(mlp.coefs_, mlp.intercepts_)):
        if i == len(mlp.coefs_) - 1:          # dernière couche dans l'ordre de `labels`
            W, b = W[:, order], b[order]
        layers.append((W.astype(np.float32), b.astype(np.float32)))
    blob = [mean.astype(np.float32), std.astype(np.float32)]
    for W, b in layers:
        blob += [W.T.copy(), b]               # W stocké ligne = neurone de sortie
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    (OUT_DIR / "signs_mlp.bin").write_bytes(b"".join(a.tobytes() for a in blob))
    (OUT_DIR / "signs_mlp.json").write_text(json.dumps({
        "labels": labels,
        "dim": X.shape[1],
        "layers": [W.shape[1] for W, _ in layers],   # tailles de sortie
        "activation": "relu",
        "cv_accuracy": round(float(np.mean(scores["MLP + augmentation"])), 4),
    }, indent=2))
    size = sum(a.nbytes for a in blob)
    print(f"[+] Exporté → {OUT_DIR}/signs_mlp.bin ({size / 1024:.0f} Ko) + signs_mlp.json")


if __name__ == "__main__":
    main()
