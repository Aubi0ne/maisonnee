import { CircleAlert } from "lucide-react";
import { useId, useState, type ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { fr } from "../../lib/i18n/fr";
import { ICON_STROKE_WIDTH } from "./icon";

type TextFieldProps = Omit<ComponentProps<"input">, "id" | "className" | "aria-invalid"> & {
  label: string;
  /** Aide sous le champ (Footnote). */
  help?: string;
  /** Message d'erreur : le champ passe en `aria-invalid` et le message lui est lié. */
  error?: string;
  /** Affiche « n/max » sous le champ (exige `maxLength`). */
  showCounter?: boolean;
  className?: string;
};

/**
 * Champ texte du design system : libellé, aide, erreur et compteur optionnel, tous reliés au champ
 * (`aria-describedby`). L'erreur reste calme : icône `late` et texte `label`, jamais de rouge vif.
 */
export function TextField({
  label,
  help,
  error,
  showCounter = false,
  maxLength,
  className,
  onChange,
  ...props
}: TextFieldProps) {
  const id = useId();
  const helpId = `${id}-help`;
  const errorId = `${id}-error`;
  const counterId = `${id}-counter`;
  const initial = props.value ?? props.defaultValue ?? "";
  const [typedLength, setTypedLength] = useState(String(initial).length);
  const length = props.value === undefined ? typedLength : String(props.value).length;
  const counter = showCounter && maxLength !== undefined;
  const describedBy =
    [error ? errorId : null, help ? helpId : null, counter ? counterId : null]
      .filter(Boolean)
      .join(" ") || undefined;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="px-1 text-subhead font-medium text-label">
        {label}
      </label>
      <input
        {...props}
        id={id}
        maxLength={maxLength}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={(event) => {
          setTypedLength(event.target.value.length);
          onChange?.(event);
        }}
        className="h-12 w-full rounded-field bg-surface-2 px-4 text-body text-label placeholder:text-label-3 aria-invalid:ring-2 aria-invalid:ring-late aria-invalid:ring-inset"
      />
      {error ? (
        <p id={errorId} className="flex items-start gap-1.5 px-1 text-footnote text-label">
          <CircleAlert
            aria-hidden="true"
            className="mt-px size-4 shrink-0 text-late"
            strokeWidth={ICON_STROKE_WIDTH}
          />
          {error}
        </p>
      ) : null}
      {help || counter ? (
        <div className="flex items-start gap-3 px-1 text-footnote text-label-2">
          {help ? (
            <p id={helpId} className="flex-1">
              {help}
            </p>
          ) : null}
          {counter ? (
            <p id={counterId} className="ml-auto shrink-0 tabular-nums">
              <span aria-hidden="true">
                {length}/{maxLength}
              </span>
              <span className="sr-only">{fr.field.counter(length, maxLength)}</span>
            </p>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
