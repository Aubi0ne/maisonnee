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
  const [length, trackLength] = useLength(props.value, props.defaultValue);
  const counter = showCounter && maxLength !== undefined;
  const describedBy = joinIds(error && errorId, help && helpId, counter && counterId);

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="px-1 text-subhead font-medium text-label">
        {label}
      </label>
      <input
        {...props}
        id={id}
        maxLength={maxLength}
        aria-invalid={Boolean(error) || undefined}
        aria-describedby={describedBy}
        onChange={(event) => {
          trackLength(event.target.value);
          onChange?.(event);
        }}
        className="h-12 w-full rounded-field bg-surface-2 px-4 text-body text-label placeholder:text-label-2 aria-invalid:ring-2 aria-invalid:ring-late aria-invalid:ring-inset"
      />
      {error ? <FieldError id={errorId} message={error} /> : null}
      <FieldFooter
        help={help}
        helpId={helpId}
        counter={counter && { id: counterId, length, max: maxLength }}
      />
    </div>
  );
}

function FieldError({ id, message }: { id: string; message: string }) {
  return (
    <p id={id} className="flex items-start gap-1.5 px-1 text-footnote text-label">
      <CircleAlert
        aria-hidden="true"
        className="mt-px size-4 shrink-0 text-late"
        strokeWidth={ICON_STROKE_WIDTH}
      />
      {message}
    </p>
  );
}

type FieldFooterProps = {
  help: string | undefined;
  helpId: string;
  counter: { id: string; length: number; max: number } | false;
};

/** Aide à gauche, compteur « n/max » à droite (lu « n caractères sur max »). */
function FieldFooter({ help, helpId, counter }: FieldFooterProps) {
  if (!help && !counter) return null;
  return (
    <div className="flex items-start gap-3 px-1 text-footnote text-label-2">
      {help ? (
        <p id={helpId} className="flex-1">
          {help}
        </p>
      ) : null}
      {counter ? (
        <p id={counter.id} className="ml-auto shrink-0 tabular-nums">
          <span aria-hidden="true">
            {counter.length}/{counter.max}
          </span>
          <span className="sr-only">{fr.field.counter(counter.length, counter.max)}</span>
        </p>
      ) : null}
    </div>
  );
}

type FieldValue = ComponentProps<"input">["value"];

/** Longueur du texte : celle de `value` si le champ est contrôlé, sinon celle tapée. */
function useLength(value: FieldValue, defaultValue: FieldValue) {
  const [typed, setTyped] = useState(String(value ?? defaultValue ?? "").length);
  const length = value === undefined ? typed : String(value).length;
  return [length, (text: string) => setTyped(text.length)] as const;
}

/** Valeur d'`aria-describedby` : les ids présents, ou rien. */
function joinIds(...ids: (string | false | undefined)[]): string | undefined {
  return ids.filter(Boolean).join(" ") || undefined;
}
