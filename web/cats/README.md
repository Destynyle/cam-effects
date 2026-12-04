# Images de chats

Une image par état. `cats.json` relie chaque état à un fichier de ce dossier :
change le nom de fichier à droite si ton image s'appelle autrement (`.png`, `.webp`…).
Memes : un état sans image dans `cats.json` est ignoré (la détection passe au suivant) ;
aucun état actif → panneau vide. Plusieurs états peuvent pointer vers la même image.
Ninjutsu : image absente → carte grise avec le nom de fichier attendu.

Formats : png, jpg, webp. Un GIF animé n'affiche que sa première image.
L'image est affichée en entier dans un carré (fond = version floutée de l'image).

## Memes (ordre de priorité de détection)

| état | déclencheur |
|---|---|
| `pray` | deux mains jointes, doigts vers le haut |
| `facepalm` | main sur les yeux / le front |
| `hands_head` | deux mains au-dessus des yeux, près de la tête |
| `oops` | main ou doigts sur la bouche |
| `thinking` | pouce ou index au menton |
| `hands_up` | deux mains ouvertes au-dessus de la tête |
| `phone` | 🤙 pouce + auriculaire tendus |
| `thumbs_up` / `thumbs_down` | pouce levé / baissé |
| `middle_finger` | majeur seul levé |
| `pointing` | index levé seul ("akshually") |
| `peace` | index + majeur levés et écartés (V) |
| `yo` | index + majeur levés et collés |
| `love` | signe « I love you » (pouce + index + auriculaire) |
| `fist` | poing fermé |
| `hi` | main ouverte, 5 doigts |

Pouce, V, index levé, main ouverte, poing et « I love you » viennent du modèle de gestes
de MediaPipe (score ≥ 0,6), plus fiable que des règles sur la position des doigts.
| `scream` | bouche grande ouverte |
| `laugh` | sourire + bouche ouverte |
| `shocked` | bouche entrouverte + sourcils levés |
| `gigachad` | sourcils froncés, bouche fermée |
| `eww` | grimace de dégoût (nez plissé / lèvre du haut relevée) |
| `kiss` | lèvres en bisou |
| `puff` | joues gonflées |
| `wink` | clin d'œil |
| `sleep` | yeux fermés ~1 s |
| `side_eye` | regard sur le côté |
| `angry` | sourcils froncés + bouche ouverte ou coins de la bouche vers le bas |
| `hehe` | sourire + tête légèrement tournée sur le côté |
| `smile` | sourire face caméra |
| `sad` | coins de la bouche vers le bas ou lèvres pincées |
| `huh` | sourcils levés, bouche fermée |
| `tilt` | tête penchée |
| `neutral` | visage, rien de spécial |
| `nobody` | pas de visage |
