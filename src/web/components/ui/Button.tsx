import { Button as BaseButton } from "@base-ui/react/button";
import { LoaderCircle } from "lucide-react";
import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { ICON_STROKE_WIDTH } from "./icon";

export type ButtonVariant = "primary" | "secondary" | "plain" | "destructive";

const variants: Record<ButtonVariant, string> = {
  primary: "bg-accent text-on-accent",
  secondary: "bg-accent-soft text-accent",
  plain: "bg-transparent text-accent",
  destructive: "bg-late text-on-accent",
};

type ButtonProps = Omit<ComponentProps<typeof BaseButton>, "className"> & {
  /** Principale (accent), secondaire (tonale), discrète (texte seul) ou destructive (`late`). */
  variant?: ButtonVariant;
  /** Action en cours : indicateur, clics ignorés, reste focalisable et annoncé (`aria-busy`). */
  loading?: boolean;
  className?: string;
};

/** Bouton du design system (Base UI) : 48 px de haut, rayon champ, anneau de focus accent. */
export function Button({
  variant = "primary",
  loading = false,
  disabled = false,
  className,
  children,
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      {...props}
      disabled={disabled || loading}
      focusableWhenDisabled={loading}
      aria-busy={loading || undefined}
      data-variant={variant}
      className={cn(
        "inline-flex h-12 min-w-11 items-center justify-center gap-2 rounded-field px-4.5 text-headline font-semibold whitespace-nowrap transition-opacity duration-(--dur-fast) select-none active:opacity-70 data-disabled:cursor-not-allowed data-disabled:active:opacity-100 data-disabled:not-aria-busy:opacity-40",
        variants[variant],
        className,
      )}
    >
      {loading ? (
        <LoaderCircle
          aria-hidden="true"
          className="size-5 animate-spin motion-reduce:animate-none"
          strokeWidth={ICON_STROKE_WIDTH}
        />
      ) : null}
      {children}
    </BaseButton>
  );
}
