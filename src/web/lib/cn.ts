/** Concatène des classes Tailwind conditionnelles (sans fusion : chaque composant évite les conflits). */
export function cn(...classes: (string | false | null | undefined)[]): string {
  return classes.filter(Boolean).join(" ");
}
