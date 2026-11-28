export type DeviceHints = {
  readonly userAgent: string;
  /** `navigator.maxTouchPoints` : distingue un iPad en « site de bureau » d'un Mac. */
  readonly maxTouchPoints: number;
};

/** iPhone, iPod ou iPad — dont l'iPad dont le user-agent se fait passer pour un Mac. */
export function isIos({ userAgent, maxTouchPoints }: DeviceHints): boolean {
  if (/\b(iPhone|iPad|iPod)\b/.test(userAgent)) return true;
  return /\bMacintosh\b/.test(userAgent) && maxTouchPoints > 1;
}
