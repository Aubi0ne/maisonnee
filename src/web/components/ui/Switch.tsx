import { Switch as BaseSwitch } from "@base-ui/react/switch";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";

type SwitchProps = Omit<ComponentProps<typeof BaseSwitch.Root>, "className" | "children"> & {
  className?: string;
};

/**
 * Interrupteur (Base UI, `role="switch"`) au format iOS : piste de 51 × 31 px dans une cible de
 * 44 px de haut. Le libellé vient d'un `<label>` englobant ou d'`aria-label`.
 * Piste éteinte en `label-3` (et non `surface-3`) pour garder 3:1 face au fond (WCAG 1.4.11) ;
 * pastille blanche dans les deux thèmes, comme sur iOS.
 */
export function Switch({ className, ...props }: SwitchProps) {
  return (
    <BaseSwitch.Root
      {...props}
      className={cn(
        "group inline-flex h-11 w-12.75 shrink-0 items-center rounded-full data-disabled:cursor-not-allowed data-disabled:opacity-40",
        className,
      )}
    >
      <span className="flex h-7.75 w-full items-center rounded-full bg-label-3 p-0.5 transition-colors duration-(--dur-base) ease-(--ease-out) group-data-checked:bg-accent motion-reduce:duration-(--dur-fast)">
        <BaseSwitch.Thumb className="size-6.75 rounded-full bg-white shadow-[0_3px_8px_oklch(0%_0_0/0.15),0_1px_1px_oklch(0%_0_0/0.16)] transition-transform duration-(--dur-base) ease-(--ease-out) data-checked:translate-x-5 motion-reduce:duration-(--dur-fast)" />
      </span>
    </BaseSwitch.Root>
  );
}
