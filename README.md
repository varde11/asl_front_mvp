# Front du MVP ASL

Interface React + SCSS avec deux activités : neuf phrases prédéfinies et leurs vidéos produites par le notebook ; reconnaissance expérimentale de trois signes isolés à la webcam après calibration personnelle. Aucun serveur Python n'est nécessaire.

## Lancer en local

Installer Node.js 22.12 ou une version 24 récente, puis ouvrir le dossier dans VS Code :

```bash
npm ci
npm run dev
```

Ouvrir l'adresse locale affichée dans le terminal. Les MP4 nécessaires sont inclus dans `public/videos`.

Au premier lancement, `predev` télécharge deux modèles MediaPipe et copie le runtime WebAssembly dans `public/vision`. Une connexion Internet est nécessaire à cette préparation. Les téléchargements sont vérifiés par SHA-256. Les lancements suivants réutilisent les fichiers. En cas d'échec : `npm run setup:vision`. Les modèles sont chargés dans le navigateur seulement lorsque la caméra est activée.

Pour le nouveau mode : voir `INSTALLATION_WEBCAM.md`. Il faut enregistrer cinq exemples de chacun des mots Hello, Please et Thank you avant de commencer la reconnaissance. La banque d'exemples est initialement vide : aucun modèle universel de traduction ASL n'est fourni.

## Construire la version à déployer

```bash
npm run build
npm run preview
```

La construction produit le dossier `dist`. Aucun déploiement n'a été effectué. Garder les mentions de source et les conditions du notebook pour la prochaine étape de diffusion.

## Fonctionnement

### Watch animations

- La liste propose les neuf formulations déjà préparées, regroupées par situation.
- « Play animation » lit la vidéo correspondante ; le bouton ne déclenche pas une génération en direct.
- La vitesse 0,75× permet de revoir les mouvements plus lentement.
- Les changements de phrase arrêtent la vidéo précédente.
- Un fichier vidéo manquant affiche un message lisible.
- Le catalogue accepte uniquement des identifiants présents dans `src/data/phrases.json`.

« Please help me » et « I need help, please » correspondent à une demande d'aide. « I understand » est présenté comme une réponse après l'explication. La négation « don't understand » n'est pas ajoutée.

### Recognize a sign

Le navigateur ouvre la webcam après autorisation, extrait les repères avec MediaPipe et compare le mouvement à la calibration personnelle. Les mots sont Hello, Please et Thank you. Les prises se font une par une, avec compte à rebours. La sélection du mot sert uniquement à enregistrer les exemples ; en reconnaissance, le mot est estimé sans sélection préalable. Un résultat trop éloigné ou ambigu est rejeté.

La calibration demande cinq prises par mot ; elle reste dans le navigateur et peut être exportée en JSON. La vidéo de la webcam n'est ni enregistrée ni envoyée. Ce mode utilise une vraie analyse des images, mais ne traduit pas des phrases et ne valide pas la qualité linguistique des gestes. Voir `WEBCAM_TECHNIQUE.md` et `VALIDATION.md` pour la méthode et les essais.

## Adapter un front existant

Les parties utiles sont `src/App.jsx`, `src/App.scss`, `src/data/phrases.json` et les médias dans `public`. Le SCSS est importé depuis `src/main.jsx`. Dans un autre projet React/Vite, installer `sass` si nécessaire et conserver les chemins des médias.

## Ajouter une phrase

1. Vérifier qu'elle est prise en charge par le notebook et contrôler son rendu.
2. Exporter son MP4 avec `say(...)` et placer le fichier dans `public/videos`.
3. Ajouter une entrée dans `src/data/phrases.json` avec un identifiant unique, le texte, la catégorie, le contexte, le chemin du fichier, la durée et les gloses.
4. Tester la lecture, puis reconstruire le front.

Le fait que tous les mots soient présents dans le lexique ne garantit pas la grammaire ou la compréhension de leur assemblage. Les exemples restent des séquences lexicales de démonstration en ASL, et non des traductions de cours validées.

## Présenter le périmètre du MVP

> Notre prototype propose un ensemble limité de formulations liées à la vie en classe. Les animations sont produites en amont à partir de signes isolés, puis consultées dans l'interface. L'extension nécessite de sélectionner des vidéos sources, de contrôler le suivi des mains et de valider la compréhension des séquences. La traduction de cours complets et les expressions grammaticales restent des perspectives de travail.

Le coût de téléchargement et de calcul intervient à la préparation des mouvements. Il n'explique pas à lui seul la limitation du vocabulaire. Il n'y a pas d'entraînement dans le pipeline d'animation. Le module webcam, lui, constitue un classifieur par exemples lors de la calibration : les poids MediaPipe ne sont pas réentraînés.

Sources du projet : [ASL Citizen](https://www.microsoft.com/en-us/research/project/asl-citizen/) et le notebook `mascotte_asl_v2.ipynb`, version 2.3. Les sources Python du notebook restent séparées du front.
