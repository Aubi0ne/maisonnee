# feat(auth): créer son foyer et se connecter par passkey

**Status:** ready-for-agent
**Blocked by:** None (#5 et #1 mergés)

## Contexte
Première tranche d'identité. Elle met en place les entités Foyer et Membre (avec `householdId` partout), les passkeys, les sessions et le parcours d'entrée.

Références : ADR 0004 (passkeys, sessions de 32 octets dont seul le SHA-256 est stocké, 30 j glissants, CSRF par origine) et ADR 0011 (pas d'entité compte ; un foyer ne se crée que sur une instance vide). Vocabulaire : `GLOSSARY.md` (Foyer, Membre, Admin, Passkey, Teinte).

## Impact utilisateur
On crée son foyer puis on s'y connecte avec une passkey, sans mot de passe.

## Critères d'acceptation
**Domaine (`src/domain/`, pur)**
- Nom de membre : 1 à 30 caractères après `trim`, unique sans tenir compte de la casse **parmi les membres actifs**.
- Teinte : la première teinte libre parmi 1 à 8 est attribuée.

**Création du foyer**
- `/bienvenue` (non connecté) :
  - sur une instance vide : « Créer mon foyer » ;
  - sinon : « Se connecter » et le texte « Pour rejoindre un foyer, demande une invitation ».
- `/creer-foyer` :
  - champs : nom du foyer, ton prénom, fuseau (sélecteur T3, fuseau de l'appareil proposé par défaut) ;
  - puis création de la passkey ;
  - le créateur devient **admin**, avec la teinte 1 et l'avatar en initiales.
- **Garde serveur** : la création renvoie `409` si un foyer existe déjà, même en cas de requêtes concurrentes (transaction). Côté front, `/creer-foyer` redirige alors vers `/bienvenue`.
- Le service de création du foyer est séparé de la vérification WebAuthn, pour que le seed puisse l'appeler sans passkey.

**Passkeys**
- Enregistrement et authentification avec `@simplewebauthn` server 14.1 / browser 14.0 ; `RP_ID` et `ORIGIN` viennent de l'environnement.
- Paramètres : `residentKey: "required"` (passkey découvrable) et `userVerification: "required"` à l'enregistrement comme à la connexion.
- Challenge côté serveur : usage unique, expiration à 5 min.
- Données stockées par passkey : identifiant, clé publique, compteur, transports, **nom de l'appareil** (déduit de l'user-agent, ex. « iPhone · Safari »), date d'ajout, dernier usage.
- `/connexion` : connexion **sans identifiant**.
  - Autoremplissage proposé quand c'est possible (champ `autocomplete="username webauthn"` + mediation conditionnelle), plus un bouton « Se connecter avec une passkey ».
  - En cas d'échec ou d'annulation : message calme et possibilité de réessayer.
  - Une passkey inconnue est refusée (`401`).

**Sessions**
- Jeton aléatoire de 32 octets ; seul son SHA-256 est stocké.
- Cookie **`__Host-session`** : `httpOnly; Secure; SameSite=Lax; Path=/`, **sans attribut `Domain`** (exigences du préfixe `__Host-`), valable 30 j. Chromium l'accepte sur `http://localhost` pour l'E2E.
- **Prolongation au plus une fois par 24 h d'usage**, horloge injectée.
- Une session expirée ou inconnue donne `401`.
- CSRF : middleware Hono vérifiant l'origine `ORIGIN`. Une mutation venant d'une autre origine reçoit `403`.
- `GET /api/me` renvoie le membre connecté (id, nom, rôle, teinte, avatar) et le foyer (nom, fuseau).

**Garde et déconnexion**
- Les routes `/`, `/taches`, `/agenda` et `/foyer` redirigent vers `/bienvenue` sans session.
- `/bienvenue`, `/connexion` et `/creer-foyer` redirigent vers `/` si l'on est connecté.
- Le `LargeTitle` affiche l'avatar du membre connecté (initiales sur sa teinte).
- Déconnexion : `POST /api/auth/logout` supprime **uniquement la session courante** et efface le cookie.
  - Provisoirement, le bouton « Se déconnecter » est placé en bas de l'onglet Foyer ; T6 le déplacera dans le profil.
- L'onglet Foyer affiche le nom du foyer et le membre connecté.

**Seed, shots et E2E**
- Le seed (T1b) crée le foyer « La maison des Martin » (Europe/Paris) avec **Alex** (admin, teinte 1), via les fonctions du serveur (pas de SQL brut). Il retourne aussi un jeton de session pour Alex.
- `shots` branche le champ `auth` du registre : il injecte ce cookie `__Host-session` pour les écrans connectés, sans WebAuthn.
  - Les écrans déjà déclarés (onglets, catalogue) passent en connecté comme Alex.
  - `bienvenue` et `connexion` : instance `demo`, non connecté.
  - `creer-foyer` : instance `vide`.
- E2E avec l'authentificateur virtuel CDP (`WebAuthn.addVirtualAuthenticator`, ctap2, internal, resident key, UV) :
  - créer le foyer, se déconnecter, se reconnecter par passkey ;
  - une seconde création est refusée.

## Écrans (shots)
bienvenue, creer-foyer, connexion

## Seams de test
- `src/server/app.ts#createApp` : routes de foyer et de session sur une vraie SQLite temporaire, horloge injectée. Couvre la garde d'instance vide (409, y compris en concurrence), les 401 et l'expiration, la prolongation limitée à une fois par 24 h, les attributs du cookie `__Host-session` et le CSRF 403.
- E2E `e2e/onboarding.spec.ts` : vrai parcours passkey (création, déconnexion, connexion).

## Hors périmètre
- Invitations et page Rejoindre : T5.
- Profil, avatar emoji, thème côté serveur, gestion des passkeys : T6.
- Rôles, retrait de membre, récupération : T7.
- Étape « Installer » : T8. Jusque-là, on redirige vers `/` après la création.
- Modifier le nom ou le fuseau du foyer (vague 3). E-mail ou mot de passe (exclus par l'ADR 0004).

Bloqué par : #5, #1

## Preuve /verify attendue
- Parcours E2E `e2e/onboarding.spec.ts` (authentificateur virtuel CDP ctap2/internal/UV) : créer le foyer, se déconnecter, se reconnecter sans identifiant, puis vérifier qu'une seconde création est refusée (`409` côté API et redirection vers `/bienvenue`).
- Tests serveur sur `src/server/app.ts#createApp` avec SQLite temporaire et horloge injectée : garde d'instance vide y compris en requêtes concurrentes, `401` session inconnue/expirée, prolongation au plus une fois par 24 h, attributs exacts du cookie `__Host-session`, CSRF `403` sur origine étrangère.
- `bun run e2e` vert, preuves (logs, captures) écrites dans `$VERIFY_ARTIFACTS_DIR`.
- `bun run shots` : captures de `bienvenue`, `creer-foyer`, `connexion` et des onglets en session Alex, en clair et en sombre.
- Seed observable : foyer « La maison des Martin » (Europe/Paris), Alex admin teinte 1, jeton de session retourné.
