# Ajouter les comptes au même projet

Cette mise à jour ajoute la création de compte (**nom, identifiant, mot de passe**), la connexion et la déconnexion. Chaque utilisateur retrouve sa calibration webcam et le réglage **Speak matches**. La reconnaissance et la lecture audio restent dans le navigateur ; FastAPI s'occupe des comptes et des sauvegardes.

## 1. Où placer les fichiers

Avant la mise à jour, faire **Manage saved examples → Export** pour garder un JSON de secours. Arrêter Vite avec `Ctrl+C`.

Extraire `asl_accounts_patch.zip`. Copier **le contenu du dossier `asl_accounts_patch` dans la racine du projet React existant**, exactement là où se trouve déjà `package.json` :

| Élément du patch | Destination |
|---|---|
| `backend` | `ton-projet/backend` — nouveau dossier, à côté de `src` |
| `src` | Fusionner avec `ton-projet/src`, remplacer les fichiers du même nom |
| `vite.config.js` | Remplacer `ton-projet/vite.config.js` |
| `package.json`, `package-lock.json` | Remplacer les fichiers à la racine |
| `.gitignore` et les documents `.md` | Copier à la racine |

**Ne pas placer `backend` à l'intérieur de `src`, et ne pas créer un deuxième projet React.** Le patch ne contient pas les vidéos : conserver le dossier `public` déjà présent. Si vous avez personnalisé les fichiers remplacés, garder une copie et reporter ces changements.

Le ZIP complet `asl_front_mvp.zip` contient déjà cette mise à jour, la webcam, l'audio et les vidéos. Si vous partez de ce ZIP, ne pas appliquer les anciens patches par-dessus.

## 2. Premier lancement sous Windows

Prérequis : Python 3.12 ou 3.13 et Node.js 22.12+ ou 24+. Python 3.12 a été utilisé pour les essais. Les deux terminaux ci-dessous doivent être ouverts **à la racine du même projet**, où se trouve `package.json`.

### Terminal 1 — serveur de comptes

```powershell
py -3 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Laisser ce terminal ouvert. Pas besoin d'activer l'environnement virtuel ni de modifier la politique d'exécution de PowerShell. Aucune clé Neon et aucun fichier de configuration ne sont nécessaires pour ce lancement.

### Terminal 2 — interface React

```powershell
npm ci
npm run dev
```

Ouvrir **http://localhost:5173**. Le front transmet `/api` au serveur Python local. Le port 5173 est fixe : si Vite signale qu'il est occupé, arrêter l'ancien serveur avant de relancer.

Le premier `npm run dev` prépare les modèles MediaPipe si nécessaire. Les exécutions suivantes réutilisent les fichiers déjà téléchargés.

### Les lancements suivants

Il suffit de relancer ces deux commandes, une par terminal. Ne pas réinstaller les dépendances à chaque fois :

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

```powershell
npm run dev
```

### macOS / Linux

Pour le terminal Python, utiliser :

```bash
python3 -m venv .venv
.venv/bin/python -m pip install -r backend/requirements.txt
.venv/bin/python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

Les commandes npm sont identiques.

## 3. Créer le compte et récupérer les exemples

1. Renseigner un nom d'affichage, un identifiant unique de 3 à 32 caractères et un mot de passe d'au moins 12 caractères. L'identifiant ignore les majuscules et accepte lettres anglaises, chiffres, point, tiret et underscore. Le nom d'affichage peut contenir des accents.
2. Si une ancienne calibration existe à cette même adresse dans ce navigateur, **Keep your earlier examples** apparaît. Cliquer sur **Save these examples to my account** uniquement si ce sont vos mouvements.
3. Attendre **Saved to your account**. L'ancienne copie n'est retirée qu'après la confirmation du serveur. Sinon, aller dans **Recognize a sign → Manage saved examples → Import** et sélectionner le JSON exporté.
4. Se déconnecter, puis se reconnecter : les exemples et le réglage audio doivent revenir. Un autre compte commence avec sa propre banque vide.

L'ancienne version stockait les données par origine : `localhost:5173`, `localhost:5174` et `127.0.0.1:5173` sont différents. Si la proposition de transfert n'apparaît pas, le JSON permet de récupérer les exemples depuis l'ancienne adresse.

Il n'y a pas d'email, de récupération de mot de passe ni d'historique des traductions dans cette version. Conserver son identifiant et son mot de passe. Aucun compte de démonstration ni exemple personnel n'est livré dans les archives.

## 4. Ce qui est sauvegardé, et où

| Donnée | Stockage |
|---|---|
| Nom, identifiant, empreinte du mot de passe | Base du serveur |
| Coordonnées des exemples de calibration | Base du serveur, rattachées au compte |
| Option **Speak matches** | Base du serveur, rattachée au compte |
| Session de connexion | Cookie HttpOnly ; empreinte du jeton et expiration côté serveur |
| Modifications en attente de sauvegarde | Copie temporaire dans ce navigateur, séparée par identifiant interne du compte |
| Images de webcam, microphone, fichiers audio | Non enregistrés par l'application ; aucun flux webcam envoyé au serveur |

**En localhost, la base est `backend/data/asl.sqlite3` sur votre ordinateur.** Elle est créée automatiquement. Fermer React, le serveur Python ou le navigateur ne supprime pas les comptes ni la calibration. Conserver ce fichier ; pour une copie de secours cohérente, arrêter le serveur puis copier la base dans un emplacement privé. Ne pas publier cette base dans Git.

Le mot de passe est haché avec Argon2id ; il n'est pas conservé en clair dans la base ou dans `localStorage`. La session expire après sept jours par défaut. La déconnexion révoque la session et coupe la caméra et l'audio.

Si une sauvegarde échoue, l'écran indique **Changes not saved** et propose **Retry save**. Une copie en attente permet de reprendre depuis le même navigateur et le même compte après rechargement. Si le navigateur refuse cette copie, un message demande de garder la page ouverte ou d'exporter. En cas de versions concurrentes, choisir explicitement celle du serveur ou celle de cet écran.

## 5. Pour la démo locale

- Créer le compte et vérifier la récupération de la calibration avant la présentation.
- Attendre **Saved to your account**, puis vérifier les trois signes et le son.
- Garder les deux terminaux ouverts. La reconnaissance ne dépend pas d'un appel distant à un modèle.
- Une autre personne utilise son propre compte et sa propre calibration. Changer d'appareil peut nécessiter quelques prises supplémentaires si le cadrage ou la caméra diffèrent.

Alternative avec un seul serveur après construction : `npm run build`, puis démarrer ou redémarrer le serveur Python et ouvrir **http://localhost:8000**. FastAPI sert alors `dist` et l'API sur la même adresse. Cette adresse a un stockage navigateur différent de 5173, mais les comptes proviennent de la même base.

## 6. PostgreSQL / Neon et déploiement ultérieur

SQLAlchemy et le pilote PostgreSQL sont déjà inclus. Copier `backend/.env.example` vers `backend/.env` et renseigner la vraie URL uniquement dans ce fichier privé, ou dans les variables du futur hébergeur :

```dotenv
DATABASE_URL=postgresql+psycopg://USER:PASSWORD@HOST/DB?sslmode=require
```

Ne jamais placer cette URL dans `src`, une variable `VITE_…`, une capture d'écran ou le dépôt Git. Le front ne se connecte jamais directement à Neon.

Pour la mise en ligne, le choix prévu est **une même origine HTTPS pour l'interface et l'API**, avec `APP_ENV=production` et `PUBLIC_ORIGIN=https://adresse-du-site` (sans slash final). Les cookies deviennent alors `Secure`. Servir seulement `dist` chez un hébergeur statique ne suffit plus : il faut aussi exécuter FastAPI. Le proxy de Vite sert uniquement au développement et à la prévisualisation.

**Cette version ne crée pas de base Neon et ne déploie rien.** Une base SQLite locale n'est pas accessible depuis un autre ordinateur par Internet. La récupération entre appareils sera utilisable quand les appareils accéderont au même backend hébergé. Changer `DATABASE_URL` ne copie pas les comptes existants : prévoir leur migration, ou créer les comptes de la démo sur la base finale et importer leur calibration. La connexion à une vraie base Neon devra être vérifiée au moment de sa configuration.

## Vérifications reproductibles

```powershell
npm test
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
.\.venv\Scripts\python.exe -m pytest backend\tests -q
npm run build
```

Voir `VALIDATION.md` pour le périmètre des essais et `COMPTES_TECHNIQUE.md` pour l'API.
