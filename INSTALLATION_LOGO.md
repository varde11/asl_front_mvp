# Signami — nom, logo et icône du site

**Signami** associe « sign » et « ami » : un nom pour la communication entre camarades. Le logo représente un S formé par deux bulles de dialogue, dans l'orange de l'interface.

## Où copier les fichiers

Ce patch s'applique à la version actuelle avec les comptes. Extraire le ZIP, puis copier **le contenu du dossier `signami_branding_patch` à la racine du projet existant**, au même niveau que `package.json`. Fusionner les dossiers et accepter le remplacement des fichiers portant le même nom. Garder une copie des fichiers si vous les avez personnalisés.

| Fichier | Destination / action |
|---|---|
| `index.html` | Remplacer celui à la racine : titre Signami et icône de l'onglet |
| `public/signami-logo.png` | Ajouter dans le dossier `public` déjà présent |
| `src/account/AccountUI.jsx` | Remplacer : nom et logo sur la connexion et dans l'en-tête |
| `src/account/Account.scss` | Remplacer : styles du logo et disposition mobile |

Le logo est un PNG transparent, également utilisable dans votre présentation. Le navigateur adapte ce même fichier à la taille de l'icône d'onglet.

## Lancer et vérifier

Aucune nouvelle dépendance. Utiliser le lancement habituel de l'application avec le serveur Python et Vite. Si Vite est arrêté :

```bash
npm run dev
```

Ouvrir la même adresse localhost que d'habitude. Le titre de l'onglet doit être **Signami** avec le S orange. Le nom et le logo sont aussi visibles sur la connexion et dans l'application. Si une ancienne icône reste affichée, recharger avec **Ctrl+F5**, puis fermer et rouvrir l'onglet si nécessaire.

Pour le commit, depuis le dépôt existant :

```bash
git add index.html public/signami-logo.png src/account/AccountUI.jsx src/account/Account.scss
git commit -m "Add Signami branding and favicon"
git push
```

## Vérification de cette mise à jour

Construction Vite réussie. Titre, chargement du favicon PNG et rendu du logo vérifiés dans le navigateur en développement et en prévisualisation de production. Affichage vérifié à 1360 et 390 px de largeur. Les données de session de ce contrôle visuel sont simulées ; il ne s'agit pas d'une nouvelle évaluation de l'authentification ou de la reconnaissance.

## Création du logo

Mode utilisé : outil intégré de génération d'images. Fichier livré : `public/signami-logo.png`.

Prompt de création :

> Use case: logo-brand. Asset: a single finished square app icon and browser favicon for 'Signami', a friendly student project that helps classmates communicate through sign language. Design one extremely simple, confident symbol: an elegant cream-white S-shaped emblem made from two interlocking rounded speech-bubble forms, suggesting a two-way conversation. The S must read clearly at 16–32 pixels. Place it large and precisely centered on one solid burnt-orange rounded-square tile, color #B94B0A; cream #FFF9EF for the emblem. Keep the tile nearly edge-to-edge, with transparent pixels outside its rounded corners and only a tiny outer margin. Flat, vector-like graphic with crisp smooth edges, broad shapes, generous negative space. No fine outlines, no tiny dots, no fingers or literal sign-language gestures, no gradients, no shadow, no 3D, no texture. No wordmark, no slogan, no extra lettering, no background scene, no presentation board, no additional icon variants. Output one clean 1024 x 1024 icon, actual transparent background beyond the orange tile.
