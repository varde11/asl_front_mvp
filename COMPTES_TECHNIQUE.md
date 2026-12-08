# Comptes et sauvegarde des calibrations

## Architecture

React appelle une API relative `/api`. Vite relaie ces requêtes vers FastAPI en développement ; après construction, FastAPI peut servir le dossier `dist` directement. Les modèles MediaPipe et le classifieur DTW continuent de tourner dans le navigateur. Les comptes ne réentraînent aucun modèle et n'ajoutent pas de nouveaux signes.

Python : FastAPI, Pydantic, SQLAlchemy 2, pwdlib/Argon2id. SQLite est la base par défaut ; PostgreSQL utilise psycopg. Les tables initiales sont créées au démarrage. Pour les évolutions futures d'un schéma déjà déployé, prévoir des migrations : `create_all` ne modifie pas automatiquement les colonnes d'une table existante.

## Tables

| Table | Contenu |
|---|---|
| `users` | UUID, nom, identifiant normalisé unique, empreinte Argon2id, date de création |
| `login_sessions` | Empreinte SHA-256 d'un jeton aléatoire, utilisateur, expiration |
| `user_states` | Utilisateur, calibration JSON, préférence audio, révision, date de mise à jour |
| `auth_rate_buckets` | Compteur d'essais par IP/endpoint/fenêtre de dix minutes ; anciennes fenêtres purgées |

## API

| Méthode et route | Entrée | Résultat |
|---|---|---|
| `POST /api/auth/register` | `name`, `username`, `password` | Compte créé et connecté, état initial |
| `POST /api/auth/login` | `username`, `password` | Compte connecté et état sauvegardé |
| `GET /api/auth/me` | Cookie de session | Utilisateur courant et état, ou 401 |
| `POST /api/auth/logout` | `{}` et en-tête `X-ASL-User` | Session courante révoquée |
| `GET /api/me/state` | En-tête `X-ASL-User` | Calibration, préférence, révision |
| `PUT /api/me/state` | `expectedRevision`, `calibration`, `speakMatches`, en-tête `X-ASL-User` | État mis à jour ou conflit 409 |
| `GET /api/health` | — | Disponibilité du processus API |

Les routes qui écrivent exigent `Content-Type: application/json`, `X-ASL-Client: 1` et un en-tête `Origin` correspondant exactement à une origine autorisée. Aucune autorisation CORS générique n'est ajoutée. Les clients de test et les appels manuels doivent fournir ces en-têtes aussi.

## Identité et concurrence

Le serveur détermine toujours le propriétaire à partir de la session ; il n'accepte pas un identifiant de propriétaire fourni dans le JSON. `X-ASL-User` sert uniquement à vérifier que le compte affiché dans l'onglet correspond à la session. Si un autre onglet change de compte, la sauvegarde et la déconnexion de l'ancien onglet sont refusées. Cet en-tête ne permet jamais de sélectionner un autre utilisateur.

Les écritures vérifient atomiquement la révision de l'état. Une version périmée reçoit 409 et l'état courant du même utilisateur ; React demande alors quelle version conserver. Une requête en cours ne bloque pas la constitution d'un nouvel exemple ; la sauvegarde suivante envoie les derniers changements. Les copies locales temporaires sont séparées par utilisateur et ne contiennent ni mot de passe ni jeton de session. La copie ancienne sans propriétaire n'est transférée qu'à la demande explicite de l'utilisateur.

## Validation et sessions

- Mot de passe de 12 à 128 caractères, hachage Argon2id via pwdlib ; pas de stockage de mot de passe en clair. Les erreurs de validation ne renvoient pas le contenu du formulaire.
- Jetons de session aléatoires de 32 octets, empreintes seules en base ; cookies HttpOnly, SameSite=Lax, chemin `/api`, Secure en production, expiration sept jours par défaut. Déconnexion révocable côté serveur, sans JWT dans `localStorage`.
- Limite de 20 tentatives par IP, endpoint d'authentification et fenêtre de dix minutes. Le compteur est stocké en base et résiste au redémarrage. Un reverse proxy doit transmettre les adresses clients avec une configuration de confiance adaptée lors du déploiement.
- Requêtes d'écriture limitées à 1,5 Mo avant analyse JSON, y compris les corps transmis en morceaux.
- Calibration strictement validée : format version 1, caractéristiques `one-hand-body-v1`, trois classes exactes, au plus huit exemples par classe, 32 frames et 62 coordonnées finies de valeur absolue au plus 6. Les champs supplémentaires, coordonnées booléennes et NaN sont rejetés.
- Réponses API non mises en cache. Pas d'envoi de vidéo ni de microphone ; seules les coordonnées normalisées des exemples de calibration sont sauvegardées.

## Périmètre

Comptes simples sans email, récupération de mot de passe, administration, partage de calibrations, favoris ou historique. Le nom et le vocabulaire de l'application restent ceux du prototype, avant le travail de marque. L'hébergement, la base Neon réelle, sa sauvegarde et la migration de comptes locaux restent à configurer avant une publication.

Références : [FastAPI et hachage des mots de passe](https://fastapi.tiangolo.com/tutorial/security/oauth2-jwt/), [OWASP — protection CSRF](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html), [Neon avec SQLAlchemy](https://neon.com/docs/guides/sqlalchemy).
