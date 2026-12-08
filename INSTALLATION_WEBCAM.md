# Ajouter la webcam au front existant

Cette mise à jour conserve les neuf vidéos et ajoute **Recognize a sign** : Hello, Please et Thank you, un signe à la fois. Il faut d'abord enregistrer vos propres exemples.

## Installer le petit dossier de mise à jour

1. Arrêter le serveur Vite dans le terminal avec `Ctrl+C`.
2. Garder une copie de votre dossier actuel si vous l'avez modifié.
3. Ouvrir le dossier `asl_webcam_patch` extrait du ZIP. Copier son contenu dans votre projet, **au même niveau que le fichier `package.json` existant**, et accepter le remplacement des fichiers portant le même nom. Fusionner les dossiers `src` et `public` ; ne pas supprimer vos vidéos existantes.
4. Dans le terminal ouvert à la racine du projet :

```bash
npm install
npm run dev
```

Node.js 22.12+ ou 24+ est nécessaire, comme pour le front précédent. Au premier lancement, les modèles MediaPipe sont téléchargés automatiquement. Il n'y a pas de notebook à réexécuter, de dataset à télécharger ni de serveur Python à démarrer.

Les fichiers `src/App.jsx` et `src/App.scss` remplacent la version du premier ZIP ; si vous les avez personnalisés depuis, fusionner ces changements avec vos modifications plutôt que les écraser.

## Faire le premier essai

1. Ouvrir l'adresse **localhost** affichée par Vite, dans Chrome ou Edge pour ce premier essai.
2. Choisir **Recognize a sign**, puis **Enable camera** et autoriser la caméra.
3. Dans **1. Calibrate**, regarder l'animation Hello. Cliquer sur **Record “Hello”**.
4. Attendre le compte à rebours. Quand **Sign now** apparaît, effectuer le signe une fois, puis relâcher la main. Le temps de capture est de 3,2 secondes.
5. Enregistrer **cinq répétitions séparées par mot**. Après cinq exemples, le mot suivant est sélectionné automatiquement. Une capture incomplète ou mal suivie n'est pas ajoutée.
6. Après les trois mots, **2. Try a sign** devient disponible. Faire une nouvelle prise de l'un des trois signes **sans choisir son nom**. Le résultat affiche le mot estimé ou un message de non-reconnaissance.

Le système peut reconnaître une personne à partir de ses propres exemples ; il faut une nouvelle calibration pour essayer une autre personne. Utiliser une lumière régulière, un fond calme, le haut du corps visible et la même main entre calibration et essais. Les animations sont les extraits du MVP existant ; faire vérifier les gestes ASL par une personne signante pour l'usage pédagogique.

## Sauvegarder et transférer sa calibration

Les coordonnées des mouvements restent dans ce navigateur, même après un rechargement. **Manage saved examples → Export** crée un JSON ; **Import** le recharge. Aucune vidéo de la webcam n'est conservée ni envoyée. **Undo last example** permet de refaire une prise. **Clear calibration** efface tous les exemples après confirmation.

Avant de changer d'ordinateur, de navigateur ou d'adresse du site, exporter le JSON. Une adresse déployée et localhost ont des espaces de stockage différents. Exporter aussi avant de remplacer la calibration par celle d'une autre personne. Ne pas importer une calibration provenant d'une personne inconnue comme modèle général d'ASL.

## Si ça ne marche pas

- Caméra refusée : autoriser l'accès dans les paramètres du navigateur, puis cliquer de nouveau sur **Enable camera**.
- Caméra occupée : fermer les applications qui l'utilisent.
- Fichiers de modèle manquants : lancer `npm run setup:vision`, puis redémarrer Vite.
- « Tracking was interrupted » : garder toute la main visible, mieux éclairer et refaire une seule répétition ; ne pas enchaîner plusieurs signes dans la même capture.
- « No close match » : refaire le signe avec le même cadrage, ou remplacer les exemples mal enregistrés.
- Un geste voisin est reconnu à tort : c'est une limite du prototype. Le résultat n'est pas une validation linguistique du geste.

## Préparer le déploiement plus tard

```bash
npm test
npm run build
npm run preview
```

Le dossier à publier est `dist`. `prebuild` prépare automatiquement les modèles et le runtime avant la construction. Le futur site doit utiliser **HTTPS** pour la webcam ; localhost convient aux essais. Aucun déploiement n'est réalisé par cette mise à jour.

Cette extension ne modifie pas les conditions d'utilisation des animations existantes. La reconnaissance est un prototype limité à trois signes isolés, sans traduction de phrases ni évaluation des expressions grammaticales du visage.
