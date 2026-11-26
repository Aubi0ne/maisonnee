import { LazyMotion, MotionConfig, useReducedMotionConfig, type Transition } from "motion/react";
import type { ReactNode } from "react";

const loadFeatures = () => import("./motionFeatures").then((module) => module.default);

/** Ressort standard (DESIGN.md §2, Mouvement). */
export const SPRING: Transition = { type: "spring", stiffness: 420, damping: 36 };

/** Fondu qui remplace toute animation quand l'utilisateur réduit les mouvements (≤ 120 ms). */
export const REDUCED_FADE: Transition = { duration: 0.12, ease: "easeOut" };

/**
 * Motion pour toute l'app, au plus léger : composants `m.*` seulement (`strict`), fonctionnalités
 * chargées à la demande, et respect de `prefers-reduced-motion` (transformations et layout coupés).
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

/** Vrai si l'utilisateur demande moins de mouvement : les composants passent alors au fondu. */
export function useReducedMotionPreference(): boolean {
  return useReducedMotionConfig() ?? false;
}
