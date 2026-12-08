# Fonctionnement du module webcam

## Ce qui calcule réellement

Le mode webcam exécute deux modèles préentraînés MediaPipe dans le navigateur : Hand Landmarker et Pose Landmarker Lite. Ils estiment les articulations des mains et les repères du corps. Le module ne lit pas une vidéo préparée pour déterminer le résultat.

Les frames sont analysées au maximum environ 13 fois par seconde, avec deux mains au maximum. Seule la main active principale sert à la comparaison : cette version est limitée aux trois exemples à une main. La position de la main est normalisée par rapport au visage et à la largeur des épaules. Les coordonnées des doigts sont normalisées par la taille de la paume. L'affichage webcam est en miroir ; les pixels analysés restent dans leur orientation d'origine.

Chaque prise devient une séquence de 32 observations. La calibration garde cinq à huit prises par mot. Le classifieur utilise la distance **Dynamic Time Warping** pour comparer les mouvements ordonnés malgré des variations modérées de vitesse, avec une composante sur l'extension des doigts. Ce n'est pas un réseau neuronal entraîné sur ces trois mots et il n'y a pas de rétropropagation. Les poids des modèles MediaPipe restent inchangés.

Une capture doit contenir suffisamment de repères du corps et de la main, un mouvement mesurable et pas de longue interruption du suivi. Le classifieur peut rejeter une prise trop éloignée des exemples ou trop proche de plusieurs classes. Le seuil dépend de la dispersion des prises de calibration, avec une borne maximale. La distance n'est pas une probabilité ; aucun « pourcentage de confiance » n'est affiché.

Le mot sélectionné lors de la calibration n'est jamais fourni au classifieur pendant la reconnaissance. Le module peut apprendre une mauvaise association si une prise est mal étiquetée : un résultat reconnu ne certifie pas la correction du signe ASL.

## Fichiers

| Fichier | Rôle |
|---|---|
| `src/recognition/config.js` | Trois mots, durées et format de la calibration |
| `features.js` | Normalisation des repères et contrôle de la capture |
| `recognizer.js` | DTW, apprentissage par exemples, rejet et import/export |
| `tracker.js` | Chargement local des modèles MediaPipe et inférence |
| `WebcamPanel.jsx` / `.scss` | Webcam, calibration et résultat |
| `scripts/setup-vision.mjs` | Préparation des modèles et du runtime pour Vite |
| `tests/recognition.test.mjs` | Invariants du classifieur et validation des fichiers |

## Données, calcul et déploiement

- La banque de calibration livrée est vide. Elle est constituée par les prises de l'utilisateur.
- Les vidéos ASL Citizen et leurs repères extraits pour les essais techniques ne sont pas inclus dans la mise à jour.
- Les exemples visuels du panneau de calibration sont des extraits des animations déjà présentes dans le MVP.
- Les modèles `.task` et les fichiers WASM sont servis par le même site que l'interface, après téléchargement à la préparation du projet. Les frames ne quittent pas le navigateur.
- Seules les coordonnées normalisées de calibration sont enregistrées dans `localStorage`. Les autres frames sont abandonnées après le calcul. Pas de microphone, d'enregistrement vidéo ni de backend.
- Arrêter la caméra, quitter ce mode ou masquer l'onglet libère les pistes vidéo et les modèles. Une autorisation tardive est également annulée si l'utilisateur a déjà quitté le mode.
- L'inférence MediaPipe est synchrone et limitée en fréquence sur le thread principal. Un ordinateur lent peut produire moins d'observations et davantage de rejets. Un worker et une évaluation sur davantage de matériels restent des améliorations possibles.
- Ajouter un mot demande des exemples, des contrôles de séparation et une nouvelle évaluation. Changer seulement son nom dans une liste ne crée pas une reconnaissance fiable.

## Sources et dépendances

- [MediaPipe Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker?tab=Web)
- [MediaPipe Pose Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/pose_landmarker?tab=Web)
- [Webcam et contexte sécurisé](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia)
- [ASL Citizen, utilisé pour des essais techniques de signes isolés](https://www.microsoft.com/en-us/research/project/asl-citizen/)

La dépendance `@mediapipe/tasks-vision` est fixée à 0.10.32 et déclare la licence Apache-2.0. Les deux modèles Google sont téléchargés depuis des URL de version `/1/`, avec contrôle SHA-256. Les autres dépendances restent celles du front initial et sont fixées dans `package-lock.json`. Les références et conditions du notebook continuent à s'appliquer aux animations existantes.
