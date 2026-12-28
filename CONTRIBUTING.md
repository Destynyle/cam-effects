# Ajouter une feature proprement

Ce guide dit où mettre le code, quoi réutiliser et quoi vérifier avant de pousser.
La version web (`web/`) est la partie vivante du projet ; la version Python (`main.py`,
`effects/*.py`) reste pour la caméra virtuelle et le rendu de fichiers.

## Principes

- **Un effet = un module.** Tout ce qui est propre à un effet vit dans son fichier,
  pas dans `app.js`. Le noyau ne connaît que l'interface décrite en tête de `web/app.js`.
- **Réutiliser avant d'écrire.** Regarder d'abord `web/effects/common.js` : mains
  (`palmCenter`, `handSize`, `extendedFingers`, `drawHandSkeleton`, `HAND_CONNECTIONS`, `FINGERTIPS`),
  dessin (`circle`, `line`, `glow`, `rgb`, `sans`, `mono`), maths (`rand`, `randInt`,
  `clamp01`, `approach`, `pick`), segmentation (`createPersonCutout`).
- **Pas de copier-coller entre effets.** Un utilitaire qui sert à deux effets monte
  dans `common.js`, et on supprime les copies locales.
- **Statique, sans build.** Modules ES natifs, librairies par CDN avec version figée
  (comme `@mediapipe/tasks-vision` dans `mediapipe.js`). Pas de npm, pas de bundler.
- **Tout reste local.** Rien n'est envoyé à un serveur : la caméra et les vidéos
  sont traitées dans le navigateur. Seule exception : la photocard du Photobooth, envoyée
  directement (WebRTC) au téléphone qui scanne son QR code.

## Ajouter un effet web

1. **Créer `web/effects/mon_effet.js`** avec en tête un bloc de commentaire qui dit
   ce que fait l'effet et comment s'en servir (voir `hand_chakra.js` ou `new_year.js`).
2. **Exporter l'objet effet** :

   ```js
   export default {
     id: "mon_effet",                // aussi utilisé dans l'URL : ?effect=mon_effet
     label: "Mon effet",             // nom affiché
     help: "Ce qu'il faut faire…",   // aide affichée au lancement (HTML autorisé)
     needs: { hands: true },         // modèles à charger : hands ("multi" = 4 mains),
                                     // gestures, face, segmenter
     // variants: [{ id, label, params }],  // versions proposées sur la page vidéo
     // panel: true,                        // cam | panneau carré (comme Memes)

     create(env) {                   // env = { W, H, u, params, setStatus, refreshControls, … }
       const fx = {
         controls: [{ id: "reset", label: "↺", title: "Recommencer (R)" }],
         onControl(id) { /* clic sur un bouton */ },
         onKey(key) { /* touche clavier */ },
         frame({ ctx, source, W, H, u, now, hands, face, seg }) {
           ctx.drawImage(source, 0, 0);
           // …
         },
       };
       return fx;
     },
   };
   ```

3. **L'enregistrer dans `web/effects/index.js`** :
   - dans `EFFECTS` s'il marche aussi sur un fichier vidéo (page `video.html`) ;
   - dans `TABS`, soit dans un onglet existant, soit dans un nouvel onglet
     `{ id, label, effects: [monEffet] }`.
4. **Tailles relatives.** Les tailles sont pensées pour 640 px de large : multiplier
   les épaisseurs, rayons et polices par `u`, et placer les éléments en fraction de
   `W` / `H`. Rien en pixels bruts, sinon l'effet change d'allure entre téléphone et PC.
5. **Ne demander que ce qu'il faut.** Chaque modèle coûte du temps par image.
   Un effet peut couper un modèle à la volée avec `useHands`, `useSeg` ou `useFace = false`
   (voir `ninjutsu.js`).

### Effet qui grossit

Quand un fichier dépasse ~300 lignes ou que `frame()` fait plus d'un écran :

- sortir les briques graphiques dans un module voisin `mon_effet_fx.js`
  (exemples : `jutsu_fx.js`, `new_year_fx.js`) ;
- découper `frame()` en deux temps : **mise à jour de l'état**, puis **rendu**,
  avec une fonction nommée par élément dessiné (`drawYear`, `drawGreeting`…) ;
- regrouper l'état dans un objet `st` recréé par `reset()`, avec un commentaire
  par champ ;
- les réglages (seuils, durées) en constantes nommées en haut du fichier.

## Ajouter un mème de chat

1. Déposer l'image dans `web/cats/` (png, jpg, webp ; un GIF n'affiche que sa 1re image).
2. La relier à un état dans `web/cats/cats.json`.
3. Un nouvel état (nouveau geste ou expression) se détecte dans `web/effects/cat_memes.js`,
   à sa place dans l'ordre de priorité, et s'ajoute au tableau de `web/cats/README.md`.

## Ninjutsu : signes et données

- Le réseau se regénère avec `python train_mlp.py` (→ `web/models/signs_mlp.*`).
- Données d'une vidéo : `video_to_csv.py` puis `train_mlp.py --extra data/clip.csv`
  (voir le README). Les CSV extraits restent locaux (`data/*.csv` est ignoré).
- Toujours évaluer sur des séances de capture jamais vues, pas sur un découpage aléatoire
  (les quasi-doublons gonflent le score).

## Ajouter un effet Python

Créer `effects/mon_effet.py` avec deux fonctions, que `main.py` trouve par son nom :

```python
def run(input_path, output_path, mode=None):      # rendu d'un fichier
    ...

def run_live(cam_index, virtual_dev=None, mode=None):  # webcam, Q pour quitter
    ...
```

`mode` et `resize` ne sont passés que si la fonction les accepte.
Lancement : `python main.py --effect mon_effet`.

## Style

- **Commentaires et textes affichés en français**, identifiants en anglais.
- Commenter le *pourquoi* (un seuil, une astuce de rendu), pas ce que le code dit déjà.
- Séparer les grandes parties d'un fichier avec les bandeaux `// ── Titre ──`.
- Pas de dépendance nouvelle sans raison ; si besoin, version figée par CDN.

## Vérifier avant de pousser

1. **Lancer en local :** `python -m http.server 8000` à la racine, puis
   http://localhost:8000/web/?effect=mon_effet (la caméra exige localhost ou HTTPS).
2. **Tester les deux orientations** (fenêtre large et étroite / téléphone) et la caméra
   arrière si l'effet en dépend.
3. **Vérifier les autres onglets** si on a touché `common.js`, `mediapipe.js` ou `app.js` :
   ils partagent ce code.
4. **Sans caméra**, on peut tester en headless : une page de test qui importe l'effet,
   lui donne une image de fond et des mains simulées (`{ px: [21 points] }`), puis
   `google-chrome --headless=new --screenshot=… "http://localhost:8000/…"`.
   Utile pour valider un geste (temps pour le déclencher, pas de faux déclenchement
   mains immobiles) et comparer le rendu avant / après une refactorisation.
   Chromium accepte aussi une fausse caméra :
   `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=clip.y4m`.

## Documenter et commiter

- **README :** une ligne ou un paragraphe par feature visible (ce qu'elle fait, le geste,
  les touches, le lien direct `?effect=…`).
- **Commits :** un sujet court en anglais, préfixé par la zone quand c'est utile
  (`Ninjutsu: …`, `Memes: …`, `New Year: …`), puis un paragraphe qui explique le pourquoi.
  Une feature ou une refactorisation par commit : ne pas mélanger les deux.
- **Ne pas commiter** les médias (`*.mp4`, `input/`, `output/`), les modèles Python
  (`/models/`), le dataset cloné ni les CSV extraits (voir `.gitignore`).
- `main` est publié tel quel sur GitHub Pages : ne pousser que ce qui a été testé.
