# cam-effects

Effets visuels webcam en temps réel : une version web (à essayer sur https://destynyle.github.io/cam-effects/)
et une version Python (MediaPipe, OpenCV) pour la caméra virtuelle et le rendu de fichiers.

Pour ajouter un effet ou une feature : voir [CONTRIBUTING.md](CONTRIBUTING.md).

## Installation (version Python)

```bash
python -m venv venv
source venv/bin/activate
pip install -r requirements.txt
```

## Usage général (version Python)

```bash
python main.py --effect <nom> [options]
```

| Option | Description |
|---|---|
| `--effect` | Nom de l'effet (obligatoire) |
| `--input` | Fichier vidéo en entrée (sans = webcam live) |
| `--output` | Fichier de sortie (mode fichier) ou `/dev/videoX` (caméra virtuelle) |
| `--cam` | Index webcam (défaut : 0) |
| `--virtual` | Active la sortie vers une caméra virtuelle v4l2loopback |
| `--mode` | Mode visuel (blob_art uniquement) |
| `--resize` | Hauteur de traitement d'un fichier, ex. `720` : rendu plus rapide (blob_art uniquement) |

---

## Version web — https://destynyle.github.io/cam-effects/

Tout tourne en direct dans le navigateur (desktop et smartphone), rien n'est envoyé — sauf la photocard
du Photobooth, transférée directement au téléphone qui scanne son QR code.
Barre du bas : effet, `?` aide, ⟲ caméra avant/arrière, ● vidéo, ◉ photo (touche `P`).

| Onglet | Contenu | Lien direct |
|---|---|---|
| Effets | Blob Art, Hand Chakra, Multi-Clone, Shape Control | `?effect=blob_art` |
| Memes | un chat réagit à tes expressions et gestes | `?effect=cat_memes` |
| Ninjutsu | signes de mains Naruto → jutsus plein écran | `?effect=ninjutsu` |
| Photobooth | photocards pilotées par gestes, accessoires et stickers | `?effect=photobooth` |
| 2027 | transvaser le 6 dans le 7, puis feux d'artifice | `?effect=new_year_67` |

- `web/app.js` — noyau : caméra, boucle, modèles MediaPipe chargés à la demande, enregistrement
- `web/effects/*.js` — un module par effet
- `web/models/signs_mlp.*` — réseau de neurones ninjutsu (264 Ko), regénéré par `python train_mlp.py`.
  Évalué sur des séances de capture jamais vues : 93,2 % (le KNN d'avant : 89,8 % ; son 99,6 %
  venait d'un découpage aléatoire qui mettait des quasi-doublons et copies miroir en test).
  Signes les plus faibles : Idle, Tiger, Ram, Snake, Ox.
- **Ninjutsu** : la 1re personne qui montre ses mains garde le suivi. Animations (`web/effects/jutsu_fx.js`) :
  Katon = lance-flammes tant que la main reste devant la bouche (visage détecté pendant ce jutsu),
  Kage Bunshin = vrais clones par segmentation, Chidori = éclairs autour de la main, Kuchiyose = sceau
  + crapaud géant invoqué, Doton = mur de roche. Tout se passe sur la cam (pas de panneau chat).
  Touches 1-5 : lancer un jutsu sans les signes. Bouton **gestes** (G) : schéma des signes et combos.
- Données d'une vidéo étiquetée : `python video_to_csv.py --video clip.mp4 --labels data/clip.labels.csv
  --out data/clip.csv` puis `python train_mlp.py --extra data/clip.csv` ; schémas : `python export_sign_diagrams.py`
  (Bœuf, Lièvre, Serpent absents de la vidéo : mains du dataset, position relative estimée, `--dataset-only`).
  Les CSV extraits restent locaux (`data/*.csv` ignoré par git).
- Mode choisi par lien : `?effect=blob_art&mode=vitrail`
- **Vidéo** (`web/video.html`) : dépose un fichier, coche les effets / variantes, chaque version est
  rendue image par image (son d'origine gardé) et téléchargeable en MP4 — tout en local (Mediabunny + WebCodecs)
- Local : `python -m http.server 8000` puis http://localhost:8000/web/
- Tests des combos ninjutsu : `node --test tests/ninjutsu.test.mjs`
- **Memes** (`web/effects/cat_memes.js`) : affiche cam | chat côte à côte (empilés en
  portrait) ; ● vidéo et ◉ photo (touche `P`) capturent le montage.
  Images dans `web/cats/` (voir `web/cats/README.md`). MediaPipe tasks-vision 1.2.3 :
  FaceLandmarker (blendshapes) + GestureRecognizer (pouce, V, index levé, main ouverte, poing, ILoveYou).
  Calibrage sur le visage neutre au 1er lancement (gardé dans le navigateur), bouton
  « calibrer » ou touche `c` pour recommencer — les scores deviennent relatifs à ta tête au repos.
- **Photobooth** (`web/effects/photobooth.js`, briques dans `photobooth_fx.js`) : photocards pilotées par gestes.
  1 à 6 doigts (maintenus) = format (Polaroid, Duo, Bande 3, Bande 4, Carré 4, Bande 6), 🤟 = accessoire de tête
  (oreilles de chat/lapin, couronnes, nœud, lunettes cœur ou de soleil, joues roses, chapeaux de fête et de sorcier,
  bonnet, auréole, cornes, moustache, barbe, tatouages, nez de clown — un différent par visage, chacun change le sien
  avec 🤟, pris sur les photos). À plusieurs, la 1re personne qui fait un geste pilote les étapes (`photobooth_people.js`),
  👍 = c'est parti. Compte à rebours 3-2-1 par photo, aucun geste lu pendant les photos. Revue : N doigts = refaire la
  photo N, 👍 = stickers : pincer pour prendre un sticker ou une couleur de carte, relâcher sur la carte (ailleurs =
  supprimé), tourner la main pour le tourner ; 👍 = PNG téléchargé (ou bouton ⬇ dès que les photos sont
  prises), puis **QR code** (ou bouton 📱 dès que les photos sont prises) : le téléphone ouvre `web/photo.html` et reçoit la carte en direct (WebRTC via PeerJS,
  `photobooth_share.js`), sans stockage en ligne. Garder la page ouverte pendant le transfert ; la carte reste partagée
  2 min après être passé à la suivante. Si le réseau bloque le direct, le flux chiffré passe par Cloudflare TURN,
  dont les accès temporaires viennent d'un Worker (`turn-worker/` ; clé dans ses secrets `TURN_KEY_ID` et
  `TURN_KEY_API_TOKEN`, déploiement : `cd turn-worker && npx wrangler deploy`). En local, le QR pointe vers `localhost` : à tester depuis le site publié.
  Clavier : 1-6, espace, A, T, D, Q, Z, R. `?effect=photobooth`
- **2027** (`web/effects/new_year.js`) : « 2026 » en haut, un 6 plein et un 7 vide au-dessus des deux mains ;
  le geste « 6 7 » (mains qui montent/descendent en alternance) transvase le 6 dans le 7 et change 2026 en 2027,
  puis BONNE ANNÉE + feux d'artifice ; les mains en tirent aussi (geste vers le haut = tir immédiat). La guirlande du haut
  se manipule : pincer pour l'attraper et la tirer, le bout des doigts la pousse, elle se balance (corde de Verlet). `R` : recommencer. Lien direct : `?effect=new_year_67`
- Différence : `multi_clone` web utilise la segmentation de personne → pas de calibration du fond

---

## Effets (version Python)

### `blob_art` — Blob Art

Détecte les zones de mouvement comme des blobs, échantillonne leur couleur dominante, relie les blobs par triangulation géométrique.

**4 modes visuels** — switch en levant N doigts devant la caméra (maintenu 1.5s) :

| Doigts | Mode | Description |
|---|---|---|
| ☝️ 1 | `default` | Cercles colorés + codes hex + Delaunay filaire |
| ✌️ 2 | `loupe` | Loupe magnifiante (zoom ×2.5) dans chaque blob |
| 🤟 3 | `vitrail` | Triangles Delaunay remplis — effet vitrail |
| 🖖 4 | `voronoi` | Zones de territoire par blob |

```bash
# webcam live (mode default, switchable par geste)
python main.py --effect blob_art

# démarrer directement en mode vitrail
python main.py --effect blob_art --mode vitrail

# fichier vidéo en mode loupe
python main.py --effect blob_art --input input/video.mp4 --mode loupe
```

---

### `hand_chakra` — Chakra des mains

Squelette lumineux bleu sur les mains, avec halo et énergie entre les fingertips.

```bash
python main.py --effect hand_chakra
```

---

### `multi_clone` — Multi-Clone Jutsu

Duplique ta silhouette en cercle autour de toi par soustraction de fond.

**Au lancement** : recule hors du cadre et reste immobile ~3 secondes le temps de la calibration du fond. Reviens ensuite dans le cadre.

```bash
python main.py --effect multi_clone
```

---

### `ninjutsu` — Ninjutsu

Reconnaît les signes de mains Naruto via un KNN (28k samples, 89,8 % sur des séances jamais vues ; la version web utilise un réseau de neurones, 93,2 %) et déclenche des effets visuels sur les combos complets.

**Combos :**

| Jutsu | Séquence |
|---|---|
| Katon Goukakyuu | Snake → Ram → Monkey → Boar → Horse → Tiger |
| Kage Bunshin | Ram → Boar → Ox → Dog → Snake |
| Chidori | Ox → Hare → Monkey |
| Kuchiyose | Boar → Dog → Bird → Monkey → Ram |
| Doton Doryuheki | Dog → Boar → Ram |

```bash
# entraîner le modèle (une seule fois)
python train.py

# lancer
python main.py --effect ninjutsu
```

---

### `shape_control` — Shape Control

Manipule des formes 3D/2D à la main via MediaPipe.

**Gestes :**
- **Index tendu** → curseur
- **Pinch** (pouce + index) → attraper / lâcher une forme
- **Deuxième main** pendant un grab → écarter / rapprocher les index pour redimensionner

**Formes disponibles :** Cube, Pyramide, Octaèdre (wireframe 3D) — Cercle, Rectangle, Triangle (2D)

```bash
python main.py --effect shape_control
```

---

## Caméra virtuelle (OBS / Webcamoid)

```bash
sudo modprobe v4l2loopback
python main.py --effect blob_art --virtual --output /dev/video2
```

## Notes
- Arch Linux : venv obligatoire (`externally-managed-environment`)
- MediaPipe 0.10+ : Tasks API uniquement (`mp.solutions` supprimé)
- Webcam : `/dev/video0` — caméra virtuelle : `/dev/video2`
