/**
 * Authentification (ADR 0004, 0011) : règles pures des sessions, des challenges et du nom
 * d'appareil. La cérémonie WebAuthn et le stockage vivent dans `server.ts`.
 */

/** Durée de vie d'une session : 30 jours glissants. */
export const SESSION_TTL = Temporal.Duration.from({ hours: 30 * 24 });
/** Une session n'est prolongée qu'une fois par période d'usage de cette durée. */
export const SESSION_EXTEND_EVERY = Temporal.Duration.from({ hours: 24 });
/** Un challenge WebAuthn est à usage unique et expire vite. */
export const CHALLENGE_TTL = Temporal.Duration.from({ minutes: 5 });

/** Cookie de session : le préfixe `__Host-` impose `Secure`, `Path=/` et aucun `Domain`. */
export const SESSION_COOKIE = "__Host-session";

export function sessionIsValid(
  session: { readonly expiresAt: Temporal.Instant },
  now: Temporal.Instant,
): boolean {
  return Temporal.Instant.compare(now, session.expiresAt) < 0;
}

/**
 * Nouvelle expiration si la session doit être prolongée (dernière prolongation d'au moins 24 h),
 * sinon `undefined` : pas d'écriture à chaque requête.
 */
export function nextSessionExpiry(
  session: { readonly extendedAt: Temporal.Instant },
  now: Temporal.Instant,
): Temporal.Instant | undefined {
  const due = session.extendedAt.add(SESSION_EXTEND_EVERY);
  return Temporal.Instant.compare(now, due) >= 0 ? now.add(SESSION_TTL) : undefined;
}

export function challengeExpiresAt(now: Temporal.Instant): Temporal.Instant {
  return now.add(CHALLENGE_TTL);
}

const SYSTEMS: readonly (readonly [RegExp, string])[] = [
  [/iPhone/, "iPhone"],
  [/iPad/, "iPad"],
  [/Android/, "Android"],
  [/Windows/, "Windows"],
  [/Macintosh|Mac OS X/, "Mac"],
  [/CrOS/, "ChromeOS"],
  [/Linux|X11/, "Linux"],
];

// Ordre significatif : Edge, Opera et Chrome iOS se disent aussi « Chrome » ou « Safari ».
const BROWSERS: readonly (readonly [RegExp, string])[] = [
  [/Edg(e|A|iOS)?\//, "Edge"],
  [/OPR\/|Opera/, "Opera"],
  [/Firefox\/|FxiOS\//, "Firefox"],
  [/Chrome\/|CriOS\//, "Chrome"],
  [/Safari\//, "Safari"],
];

/** « iPhone · Safari », déduit de l'user-agent ; « Appareil » si rien n'est reconnu. */
export function deviceName(userAgent: string | undefined): string {
  if (!userAgent) return "Appareil";
  const system = SYSTEMS.find(([pattern]) => pattern.test(userAgent))?.[1];
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent))?.[1];
  if (system && browser) return `${system} · ${browser}`;
  return system ?? browser ?? "Appareil";
}

/**
 * « il y a 5 minutes », « hier » : l'âge en secondes dit dans la plus grande unité entière (jusqu'à
 * l'année). `Intl` fait la grammaire ; aucune horloge ni `Temporal` ici, pour que le navigateur
 * l'utilise tel quel (le serveur lui envoie l'âge, calculé avec son horloge).
 */
export function relativeTime(secondsAgo: number): string {
  const units = [
    ["year", 365 * 86_400],
    ["month", 30 * 86_400],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ] as const;
  const unit = units.find(([, size]) => secondsAgo >= size);
  if (!unit) return "à l’instant";
  return new Intl.RelativeTimeFormat("fr", { numeric: "auto" }).format(
    -Math.trunc(secondsAgo / unit[1]),
    unit[0],
  );
}
