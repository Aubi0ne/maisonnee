# Authentification : passkeys (WebAuthn) + sessions maison, sans mot de passe ni e-mail

Les membres s'authentifient par passkey (`@simplewebauthn/server` + `/browser`) ; le premier membre
crée le foyer, les suivants arrivent par **lien d'invitation** (usage unique, 7 j) ; un admin peut
générer un **lien de récupération** pour un membre qui a perdu ses appareils. Les sessions sont un
jeton aléatoire de 32 octets en cookie `httpOnly; Secure; SameSite=Lax` (seul son SHA-256 est stocké),
30 j glissants ; les mutations exigent une origine identique (middleware CSRF de Hono).
Le VPS n'a pas de SMTP et le foyer n'a pas besoin d'e-mail : l'identité, c'est l'appareil.

Status: accepted

Considered Options:
- Better Auth + plugin passkey : moins de code maison, mais modèle centré e-mail (adresses factices)
  et tables d'organisation qui doublonnent le foyer et ses rôles.
- En-têtes d'identité Tailscale : exigent `tailscale serve`, interdit sur ce VPS (casse Traefik).
- Sélecteur de profil sans auth (Mentalow) : aucune imputabilité, incompatible avec la gouvernance.
