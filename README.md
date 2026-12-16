# Tirage au sort – District de Football de Tarn-et-Garonne

Logiciel de tirage au sort pour les compétitions du District 82, conçu pour les directs OBS Studio / Facebook.
Il comprend une **interface de commande** (saisie des numéros) et une **interface de diffusion** (habillage 1920 × 1080), synchronisées en temps réel.

---

## 1. Obtenir l'application Mac (une seule fois, sans Terminal)

L'application est fabriquée gratuitement par GitHub sur un Mac de leurs serveurs. Comptez 15 minutes la première fois.

1. Créez un compte gratuit sur **github.com**.
2. En haut à droite : **+ › New repository**. Nom : `tirage-district82`. Cochez **Private**. Cliquez **Create repository**.
3. Sur la page du dépôt, cliquez **uploading an existing file**. Ouvrez le dossier `tirage-district82` décompressé, sélectionnez **tout son contenu** (fichiers et dossiers `public`, `build`, `test`, `github-a-copier`…) et glissez-le dans la page. Cliquez **Commit changes**.
4. Le Finder cache le dossier `.github`, il faut donc créer la recette de fabrication à la main :
   - onglet **Actions** › **set up a workflow yourself** ;
   - ouvrez le fichier `github-a-copier/build-mac.yml` avec TextEdit, copiez tout son contenu et collez-le à la place du texte proposé ;
   - cliquez **Commit changes…** puis **Commit changes**.
5. Onglet **Actions** : la fabrication « Construire l'application Mac » démarre (rond jaune). Attendez qu'elle soit verte (≈ 8 minutes).
6. Cliquez sur cette fabrication, puis en bas de page sur **Tirage-District-82-Mac** pour télécharger le fichier. Décompressez-le : vous obtenez **Tirage-District-82.dmg**.
7. Ouvrez le .dmg et glissez **Tirage District 82** dans le dossier **Applications**.

**Premier lancement.** L'application n'est pas signée par Apple (cela nécessite un compte développeur payant). Au premier double-clic, macOS refuse de l'ouvrir :
ouvrez **Réglages Système › Confidentialité et sécurité**, descendez jusqu'au message concernant « Tirage District 82 » et cliquez **Ouvrir quand même**. Les lancements suivants se font normalement.

Pour une nouvelle version : remplacez les fichiers dans GitHub (étape 3), la fabrication se relance toute seule.

---

## 2. Utilisation

Double-cliquez sur **Tirage District 82**. La fenêtre de commande s'ouvre et le service de diffusion démarre automatiquement.
**Laissez l'application ouverte pendant tout le direct.** Fermer la fenêtre ne coupe pas la diffusion ; seul Cmd+Q l'arrête.

### Préparer une compétition
1. **Compétitions** : renseignez le nom, la saison, le tour, la date du tirage et la date des matchs (affichés dans l'en-tête). Ou créez une nouvelle compétition, éventuellement à partir des règles et de l'habillage actuels.
2. **Clubs** : importez votre fichier Excel ou CSV.
   - Colonnes reconnues : Numéro, Club, Niveau, Secteur, Poule d'origine, Chapeau, Commune. Seule « Club » est obligatoire.
   - Sans numéro, les clubs sont numérotés 01, 02, 03… automatiquement. Les numéros restent modifiables.
   - « Montbeton/Lacourt (D3) » donne automatiquement le niveau D3.
   - La commune sert à la carte ; elle est souvent trouvée à partir du nom du club (bouton « Trouver les communes »). 📍 = localisé.
   - Fichier Numbers : dans Numbers, **Fichier › Exporter vers › Excel**, puis importez le .xlsx.
3. **Format et règles** : élimination directe (avec ou sans secteurs), groupes / poules, chapeaux, et contraintes :
   éviter deux clubs de même niveau, d'une même poule d'origine, confrontations interdites, distance maximale, clubs imposés recevants ou visiteurs, club de niveau inférieur qui reçoit, clubs exemptés.
   Le bouton **Vérifier la faisabilité** explique si le tirage devient impossible.
4. **Habillage** : couleurs, polices, logos, fond, titres, bandeau, annonces, partenaires, fenêtre vidéo, animations. Plusieurs habillages peuvent coexister (bouton Dupliquer).

### Pendant le tirage (onglet Tirage)
1. Cliquez **Préparer le tirage** : le logiciel crée les lignes (8 clubs = 4 rencontres, nombre impair = une case Exempt).
2. Tapez le numéro du club tiré : **il est validé tout seul** dès 2 chiffres (ou avec Entrée) et le curseur passe à la case suivante.
   Le nom apparaît, le club quitte la liste « Clubs à tirer », les compteurs et l'écran public se mettent à jour immédiatement.
3. Erreurs : numéro inconnu, club déjà tiré, même club des deux côtés, contrainte non respectée → la case passe en rouge et **n'apparaît pas à l'écran**.
   « Autoriser cette exception » permet de passer outre volontairement.
4. Corriger : retapez par-dessus, **Échap** efface la case, « Vider » efface une ligne, **Cmd+Z** annule, **Maj+Cmd+Z** rétablit, « Réinitialiser » efface tout (avec confirmation). Le club revient automatiquement dans la liste.
5. Cliquer sur un club de la liste « Clubs restants » le place dans la prochaine case vide.
6. **Écran public** : Tirage, Carte, Récapitulatif ou Annonce (titre et texte modifiables à droite).
7. **Exporter Excel / CSV** : résultats du tirage.

Tout est enregistré automatiquement, avec une copie de sauvegarde toutes les 5 minutes (menu **Aide › Ouvrir le dossier des données**).

---

## 3. OBS Studio

Le pas-à-pas complet est dans **GUIDE-OBS.md** (et en PDF : « Guide OBS - Tirage District 82 »).

En bref :
- source Navigateur **Diffusion** `http://127.0.0.1:8082/diffusion` (1920 × 1080) dans la scène diffusée ;
- source Navigateur **Commande** `http://127.0.0.1:8082/commande` dans une scène « Régie » jamais diffusée, utilisée avec clic droit › **Interagir** ;
- caméra **sous** la source Diffusion, à la position 1452 × 230, taille 420 × 236 ;
- logo de la coupe sous la caméra (Habillage › Logo de la compétition) ;
- à la fin, bascule automatique sur le récapitulatif avec la carte des rencontres à droite.

---

## 4. Problèmes fréquents

- **« Le port 8082 est déjà utilisé »** : l'application est déjà ouverte. Cmd+Q puis relancez.
- **OBS affiche une page blanche ou une erreur** : l'application n'est pas lancée. Ouvrez-la, puis dans OBS : propriétés de la source › **Actualiser le cache de la page actuelle**.
- **Un club n'apparaît pas sur la carte** : renseignez sa commune dans l'onglet Clubs (liste des communes du Tarn-et-Garonne proposée).
- **Les exports ne marchent pas depuis OBS** : faites-les depuis la fenêtre de l'application.

---

## Pour un informaticien

- `main.js` : application Electron (fenêtre de commande, menus). `server.js` : serveur HTTP local (127.0.0.1:8082), persistance JSON atomique, synchronisation par Server-Sent Events.
- `public/logic.js` : moteur de tirage (analyse des saisies, contraintes, faisabilité par recherche avec retour arrière, tirage et répartition automatiques, import/export).
- `public/commande.*`, `public/diffusion.*` : les deux interfaces. `public/vendor/map82.js` : contour et 195 communes du Tarn-et-Garonne (données geojson publiques, France GeoJSON).
- Tests : `npm test` (moteur, 19 tests) ; `python3 test/e2e.py` (31 vérifications de bout en bout dans Chrome, nécessite Playwright).
- Sans compiler : `npm install` puis `npm start`, ou `node server.js` et ouvrir les adresses dans un navigateur.
