# Ajouter le son au projet déjà équipé de la webcam

> **Guide historique de la mise à jour audio, avant les comptes.** Pour la version actuelle, suivre `INSTALLATION_COMPTES.md`. Le serveur Python est désormais nécessaire ; la calibration et le réglage audio sont sauvegardés par compte. Ne pas réappliquer cet ancien patch après la mise à jour comptes. Les consignes de test des gestes et du son restent utiles.

## Où copier les fichiers

Ce petit patch s'applique **au même projet React**, après la mise à jour webcam. Aucun autre projet ou écran indépendant n'est à créer.

1. Arrêter Vite avec `Ctrl+C`.
2. Ouvrir le dossier `asl_audio_patch` extrait du ZIP.
3. Copier son dossier **`src` dans la racine du projet**, où se trouvent déjà `package.json`, `src` et `public`. Fusionner les dossiers et accepter le remplacement des fichiers identiques. Garder une copie des fichiers si vous les avez personnalisés.
4. Les dossiers `tests` et les documents `.md` se copient également à la racine.
5. Relancer :

```bash
npm run dev
```

**Aucune nouvelle dépendance : `npm install` n'est pas nécessaire pour ce patch.** Les cinq fichiers de code concernés sont `src/App.jsx`, `src/recognition/WebcamPanel.jsx`, `src/recognition/WebcamPanel.scss`, `src/recognition/speech.js` et `src/recognition/useSpeechOutput.js`.

Si vous utilisez directement le ZIP complet actualisé, suivre plutôt le lancement normal : `npm install`, puis `npm run dev`. Il contient déjà les modifications webcam et audio.

## Ce qui change

- Après un signe reconnu, le navigateur prononce **Hello**, **Please** ou **Thank you**, une seule fois en anglais.
- **Speak matches** active ou coupe cette lecture automatique. Le choix reste enregistré dans le navigateur.
- **Play audio** permet de réécouter le dernier résultat et **Stop audio** de l'arrêter.
- Le son s'arrête à la fin ; l'indication de lecture disparaît. Le texte reste visible jusqu'au prochain essai.
- Une nouvelle capture, un changement de mode, l'arrêt de la caméra ou un onglet masqué arrêtent la lecture en cours.
- Les prises de calibration et les gestes non reconnus ne sont pas prononcés.
- **Read again, please.** et **You read. I write.** sont masqués dans le sélecteur. Les neuf fichiers vidéo d'origine sont conservés ; sept phrases sont proposées.

Il n'y a pas d'historique des résultats, de fichier son enregistré ni de compte utilisateur ajouté.

## Tester le son

1. Avec une calibration prête, ouvrir **Recognize a sign → Try a sign**.
2. Vérifier que **Speak matches** est coché et que le volume de l'ordinateur est activé.
3. Effectuer un des trois signes : le mot reconnu doit être affiché et prononcé.
4. Tester **Play audio**, puis la désactivation de **Speak matches**.

Si la lecture automatique est bloquée, cliquer sur **Play audio**. Si aucune voix n'est disponible, vérifier la présence d'une voix anglaise dans les réglages de synthèse vocale du système ou utiliser un navigateur disposant d'une voix anglaise. Les voix et leur qualité dépendent de l'appareil ; certaines nécessitent Internet. La webcam n'enregistre toujours pas le microphone : le son sort par les haut-parleurs ou le casque.

## La calibration survit-elle à un redémarrage ?

**Oui**, si la sauvegarde locale a réussi et que vous revenez avec le même profil de navigateur et la même origine : protocole, hôte et port. Les mouvements sont stockés sous la clé `asl-personal-recognizer-v1` dans `localStorage`. Arrêter ou relancer Vite ne supprime pas cette sauvegarde. Ce patch conserve son format et sa clé.

Exemples : `localhost:5173` et `localhost:5174` ont deux espaces de stockage différents ; `localhost` et `127.0.0.1` aussi. Le futur site HTTPS n'aura pas automatiquement les données de localhost. Un navigateur différent, la navigation privée, l'effacement des données du site ou une politique empêchant la sauvegarde peuvent également rendre les exemples indisponibles.

Avant la présentation ou le déploiement : **Manage saved examples → Export**. Conserver le JSON, puis **Import** sur l'adresse déployée ou sur l'ordinateur utilisé. Ce sont les coordonnées des gestes qui sont sauvegardées ; aucune vidéo personnelle n'est incluse.

## Présenter correctement le fonctionnement

La calibration constitue une banque d'exemples personnels. Le système compare ensuite les mouvements d'une nouvelle prise à cette banque. Les modèles MediaPipe sont préentraînés pour détecter les articulations ; les cinq prises ne réentraînent pas leurs poids sur les vidéos.

La première activité propose actuellement des **messages préparés**, et non une traduction libre de tout texte anglais. La seconde reconnaît trois signes isolés et en prononce le mot estimé. Des erreurs restent possibles ; la lecture audio ne rend pas la reconnaissance plus fiable.

Exemple de présentation en anglais :

> This is what I would like to say to my friend. I choose a prepared message, and the app shows the signing animation.
>
> My friend can then sign back. After personal calibration, the app recognizes one of three practiced signs and reads the word aloud.
>
> In a future version, we would like to support spoken input and a wider range of expressions.

Présenter les signes comme un mode de communication choisi ou préféré, sans supposer qu'une personne sourde ou signante ne sait pas lire. L'élargissement du vocabulaire, la grammaire ASL, la compréhension et l'entrée vocale restent des perspectives à évaluer.

Un compte pourra devenir utile pour synchroniser la calibration, les favoris ou l'historique entre appareils. La sauvegarde locale et l'export/import suffisent au prototype actuel ; un historique local pourrait aussi être ajouté sans compte.
