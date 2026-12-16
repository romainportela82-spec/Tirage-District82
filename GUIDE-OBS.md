# Utiliser le tirage District 82 dans OBS Studio

Ce guide explique comment brancher le logiciel de tirage dans OBS Studio sur Mac, puis comment mener le tirage en direct.

## Avant de commencer

- Ouvrez l'application **Tirage District 82** (double-clic dans le dossier Applications).
- **Laissez-la ouverte pendant tout le direct.** Fermer sa fenêtre ne coupe pas l'affichage dans OBS ; seul **Cmd+Q** l'arrête.
- Les adresses à copier sont aussi dans l'application : onglet **OBS et aide**, ou menu **Diffusion › Copier l'adresse…**

## Étape 1 – Créer les scènes

Dans OBS, créez deux scènes (bouton **+** sous « Scènes ») :

1. **Tirage** : la scène diffusée sur Facebook.
2. **Régie** : une scène de travail, jamais diffusée. Elle sert seulement à saisir les numéros.

## Étape 2 – Ajouter la source Diffusion (ce que voient les spectateurs)

1. Sélectionnez la scène **Tirage**.
2. Sous « Sources », cliquez **+** › **Navigateur**. Nommez-la « Tirage – Diffusion ».
3. Renseignez :
    - **URL** : `http://127.0.0.1:8082/diffusion`
    - **Largeur** : `1920` — **Hauteur** : `1080`
    - Décochez **« Arrêter la source lorsqu'elle n'est pas visible »**.
4. Validez. L'habillage du tirage apparaît en plein écran.

Cette source n'affiche aucun bouton ni champ de saisie : rien de la commande n'est visible des spectateurs.

## Étape 3 – Ajouter la caméra

Pendant le tirage, la zone en haut à droite (cadre doré « En direct ») est transparente : votre caméra apparaît à travers.

1. Dans la scène **Tirage**, ajoutez votre caméra : **+** › **Périphérique de capture vidéo**.
2. Dans la liste des sources, faites glisser la caméra **sous** « Tirage – Diffusion ».
3. Clic droit sur la caméra › **Transformer** › **Éditer la transformation**, puis saisissez :
    - **Position** : `1452` × `230`
    - **Taille de la zone de délimitation** : `420` × `236`, type **« Mettre à l'échelle pour remplir »**, recadrée au centre.

L'onglet **Habillage** du logiciel rappelle toujours ces chiffres exacts. Si vous changez la position de la fenêtre vidéo, ou si le tirage est par secteurs (onglets en haut), utilisez les valeurs qu'il indique.

Sous la caméra s'affiche le **logo de la coupe**. Changez-le dans **Habillage › Logos et fond › Logo de la compétition**. Sans logo de coupe, c'est le logo du District qui s'affiche.

## Étape 4 – Ajouter la source Commande (pour saisir depuis OBS)

1. Sélectionnez la scène **Régie**.
2. **+** › **Navigateur**, nommée « Tirage – Commande ».
    - **URL** : `http://127.0.0.1:8082/commande`
    - **Largeur** : `1920` — **Hauteur** : `1080`
    - Décochez « Arrêter la source lorsqu'elle n'est pas visible ».
3. Pour saisir : clic droit sur « Tirage – Commande » › **Interagir**. Une fenêtre s'ouvre : vous y tapez les numéros comme dans l'application.

Vous pouvez aussi saisir directement dans la fenêtre de l'application : les deux restent synchronisées en permanence.

## Étape 5 – Vérifier que tout est branché

En haut à droite de l'interface de commande, le voyant passe au **vert « Diffusion connectée »** quand OBS affiche bien l'habillage.

## Pendant le direct

### Avant le tirage
- **Écran public › Annonce** : l'affiche « Tirage des coupes » s'affiche en plein écran. C'est l'écran d'accueil.
- Cliquez **Préparer le tirage** : les rencontres se créent (8 clubs = 4 rencontres).
- **Écran public › Tirage** : l'habillage passe à l'écran de tirage.

### Pendant le tirage
- Tapez le **numéro du club tiré** : il est validé tout seul dès 2 chiffres (ou avec Entrée), et le curseur passe à la case suivante.
- À l'écran :
    - le club apparaît en grand ;
    - il se place dans sa case et quitte la liste « Clubs à tirer » ;
    - les compteurs se mettent à jour ;
    - la case du visiteur affiche « En attente de l'adversaire » jusqu'au tirage suivant.
- S'il y a beaucoup de clubs, la liste de gauche **défile automatiquement**.
- Une case en **rouge** (numéro inconnu, club déjà tiré, contrainte non respectée) **n'apparaît pas à l'écran**. Corrigez-la, ou cliquez « Autoriser cette exception ».

### Corriger
| Action | Comment |
|---|---|
| Effacer une case | **Échap** dans la case |
| Annuler la dernière saisie | **Cmd+Z** (ou bouton « ↩ Annuler ») |
| Rétablir | **Maj+Cmd+Z** |
| Vider une rencontre | bouton **Vider** sur la ligne |
| Tout recommencer | **Réinitialiser** (avec confirmation) |

Un club effacé revient automatiquement dans la liste.

### À la fin
- Environ 4 secondes après le dernier club, l'écran passe **automatiquement au récapitulatif** : toutes les rencontres, avec la carte des rencontres à droite (le numéro sur chaque trait correspond au numéro de la rencontre).
- **Exporter Excel** enregistre le résultat du tirage.

## En cas de problème

- **Page blanche ou erreur dans OBS** : l'application n'est pas lancée. Ouvrez-la, puis dans OBS : propriétés de la source › **Actualiser le cache de la page actuelle**.
- **« Le port 8082 est déjà utilisé »** : l'application est déjà ouverte. Faites Cmd+Q, puis relancez-la.
- **La caméra n'apparaît pas** : vérifiez qu'elle est **sous** « Tirage – Diffusion » dans la liste des sources, et que **Habillage › Fenêtre vidéo** est sur « Caméra OBS ».
- **Un club n'apparaît pas sur la carte** : renseignez sa commune dans l'onglet **Clubs**.
- **Les exports ne marchent pas depuis OBS** : faites-les depuis la fenêtre de l'application.
