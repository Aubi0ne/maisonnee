# PWA + Web Push VAPID, scheduler in-process

PWA installable (`vite-plugin-pwa`, stratégie `injectManifest`, service worker TypeScript) : shell et
assets précachés, actions de notification (« Fait ✓ »). Les rappels partent en Web Push (VAPID,
lib `web-push` validée sous Bun). Un scheduler **dans le process serveur** (tick 60 s, horloge
injectable) calcule les rappels dus par une fonction pure du domaine, **persiste l'état de rappel
avant l'envoi** (pas de double push) et purge les abonnements expirés (410).

Status: accepted

Considered Options:
- Timer systemd / cron qui appelle une route : une pièce mobile de plus, à documenter dans le VPS.
- ntfy (déjà sur le VPS) : impose une app tierce sur le téléphone de chaque membre.
- App native (Capacitor/Expo) : seulement si le push PWA iOS échoue au test réel (cf. spec Mentalow).
