/** Horloge injectable : aucun code ne lit l'heure réelle directement (ADR 0008, 0009). */
export type Clock = () => Temporal.Instant;

export const systemClock: Clock = () => Temporal.Now.instant();

/** Horloge figée qui renvoie toujours le même instant (ADR 0016 : captures, E2E, tests). */
export function fixedClock(instant: Temporal.Instant): Clock {
  return () => instant;
}

export {
  FALLBACK_TIME_ZONE,
  proposedTimeZone,
  searchTimeZones,
  timeZoneCity,
} from "./lib/timeZones";
