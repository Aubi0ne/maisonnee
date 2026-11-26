/** Fuseaux horaires IANA : recherche (pure) et valeur proposée par défaut. */

/** Forme comparable : minuscules, sans accents, `_` et `/` vus comme des espaces. */
function normalize(text: string): string {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[_/]+/g, " ").trim();
}

/** « America/Argentina/Buenos_Aires » → « Buenos_Aires ». */
export function timeZoneCity(zone: string): string {
  return zone.slice(zone.lastIndexOf("/") + 1);
}

/**
 * Fuseaux de `zones` dont l'identifiant contient chaque mot de `query` (casse et accents ignorés) :
 * d'abord ceux dont la ville commence par la requête, puis les autres, chacun dans l'ordre de `zones`.
 * Une requête vide rend toute la liste.
 */
export function searchTimeZones(zones: readonly string[], query: string): string[] {
  const needle = normalize(query);
  const words = needle.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...zones];
  const cityFirst: string[] = [];
  const others: string[] = [];
  for (const zone of zones) {
    const haystack = normalize(zone);
    if (!words.every((word) => haystack.includes(word))) continue;
    (normalize(timeZoneCity(zone)).startsWith(needle) ? cityFirst : others).push(zone);
  }
  return [...cityFirst, ...others];
}

/** Fuseau proposé quand l'appareil n'en donne pas d'exploitable. */
export const FALLBACK_TIME_ZONE = "Europe/Paris";

/** Le fuseau de l'appareil s'il fait partie de `zones`, sinon `Europe/Paris`. */
export function proposedTimeZone(zones: readonly string[], deviceZone: string | undefined): string {
  return deviceZone && zones.includes(deviceZone) ? deviceZone : FALLBACK_TIME_ZONE;
}
