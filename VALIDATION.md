# Vérifications du front initial

Essais réalisés avec Node.js 24.22.3 et Chromium 158, sur la construction de production.

- `npm run build` réussi.
- Neuf options de phrase et aucun champ de texte libre.
- Lecture effective de chacun des neuf MP4 ; chemins et durées contrôlés.
- Vitesse 0,75× conservée lors d'un changement de phrase.
- Arrêt de la vidéo précédente lors d'un changement de sélection.
- Affichage examiné à 1360 px et 390 px de largeur ; aucun débordement horizontal sur mobile.
- Fichier vidéo manquant simulé : message affiché, puis retour à une lecture fonctionnelle en choisissant une autre phrase.
- Aucune exception JavaScript non interceptée pendant ces essais.

Ces vérifications concernent l'interface et la lecture. Elles ne constituent pas une validation linguistique de l'ASL. Aucun déploiement public n'a été effectué.

# Extension webcam — 8 décembre 2026

## Code et navigateur

- Huit tests automatisés passent avec `npm test` : besoin d'une calibration complète, classification sans mot cible, rejet d'un mouvement éloigné ou ambigu, variation modérée de vitesse, doublon exact, qualité de capture, invariance d'échelle/translation et validation des imports.
- Les données de ces tests unitaires sont des géométries synthétiques, et non des signes ASL. Elles vérifient les invariants du code, sans mesurer la justesse linguistique.
- Préparation des modèles testée depuis un dossier sans modèles : téléchargement des deux fichiers Google, contrôle SHA-256 et copie du runtime.
- `npm run build` réussi.
- Test du vrai pipeline navigateur avec une vidéo humaine ASL Citizen fournie à Chromium comme webcam simulée : MediaPipe réellement exécuté, capture d'un exemple Hello, puis reconnaissance de Hello avec des références provenant d'autres personnes.
- Arrêt, redémarrage et libération de la caméra en quittant le mode ; export, import, erreur d'import, effacement et rechargement de la calibration testés.
- Refus de permission caméra géré et possibilité de réessayer.
- Sur la construction de production : lecture des neuf vidéos, maintien du ralenti et chargement des modèles uniquement après activation de la caméra vérifiés. Fichier de modèle manquant, autorisation tardive après annulation et onglet masqué testés ; les pistes caméra sont bien libérées.
- Affichage examiné sur ordinateur et à 390 px de largeur ; aucun débordement horizontal constaté.
- Aucune exception JavaScript non interceptée pendant ce parcours.

Il ne s'agit pas d'un essai avec la webcam physique de l'utilisateur. La calibration personnelle et les conditions réelles de la présentation restent à essayer sur son ordinateur.

## Essais exploratoires sur vidéos humaines

Les essais utilisent des clips ASL Citizen et les mêmes modèles MediaPipe que le navigateur. Les repères ont été extraits à environ 15 images/s avec une largeur maximale de 640 pixels, puis le même code JavaScript de normalisation et de classification a été exécuté. Les vidéos et les repères de la base ne sont pas distribués dans ce projet.

Un premier ensemble a servi au développement. Les règles ont ensuite été figées avant un petit contrôle séparé. La banque de référence de ce contrôle contient sept clips par mot, soit 21 références. Ce montage avec plusieurs personnes est un test technique ; il ne remplace pas l'évaluation de la calibration personnelle proposée dans l'interface.

Le contrôle séparé comprend 18 clips des trois mots, provenant de six personnes absentes de la banque de référence, et 12 clips hors vocabulaire provenant de deux de ces personnes. Aucune de ces vidéos de contrôle ne sert de référence.

| Groupe | Clips | Résultats corrects / rejets attendus | Rejets de signes connus | Réponses erronées acceptées |
|---|---:|---:|---:|---:|
| Hello | 6 | 4 reconnus | 2 | 0 |
| Please | 6 | 6 reconnus | 0 | 0 |
| Thank you | 6 | 5 reconnus | 1 | 0 |
| Signes hors vocabulaire | 12 | 11 rejetés | — | 1 |

Les trois rejets de signes connus sont dus au suivi insuffisant de la main. Le signe hors vocabulaire **MY** a été confondu avec **PLEASE** : ces gestes peuvent partager une forme de main et une position proches. Cette erreur subsiste dans le prototype. Les seuils de rejet ne garantissent donc pas qu'un geste inconnu sera toujours refusé.

L'ensemble est trop petit pour annoncer un taux de fiabilité général. Les résultats ne prouvent ni une traduction de conversation, ni la correction grammaticale, ni la qualité pédagogique. Aucun test de compréhension avec des personnes signantes n'a été effectué.

## Essai à faire avant la présentation

1. Calibrer chaque mot avec cinq répétitions d'une même personne, dans les conditions prévues pour la démonstration.
2. Tester au moins cinq nouvelles répétitions par mot, jamais les prises de calibration, et relever les mots corrects, rejets et erreurs.
3. Essayer aussi une main immobile, aucun signe, des gestes hors vocabulaire et un cadrage partiel.
4. Répéter avec une autre personne et sa propre calibration ; conserver le tableau des résultats séparément.
5. Faire valider les gestes ASL et les explications pédagogiques par une personne maîtrisant cette langue.
