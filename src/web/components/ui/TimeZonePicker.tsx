import { Check, ChevronRight, Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { fr } from "../../lib/i18n/fr";
import { proposedTimeZone, searchTimeZones, timeZoneCity } from "../../../modules/clock";
import { ICON_STROKE_WIDTH } from "./icon";
import { Sheet } from "./Sheet";

let zonesCache: readonly string[] | undefined;

/** Fuseaux IANA connus du navigateur (`Intl.supportedValuesOf`), calculés une fois. */
export function supportedTimeZones(): readonly string[] {
  zonesCache ??= Intl.supportedValuesOf("timeZone");
  return zonesCache;
}

/** Valeur à proposer : le fuseau de l'appareil s'il est connu de la liste, sinon `Europe/Paris`. */
export function deviceTimeZone(): string {
  let device: string | undefined;
  try {
    device = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    device = undefined;
  }
  return proposedTimeZone(supportedTimeZones(), device);
}

/** « America/Sao_Paulo » → ville « Sao Paulo », région « America ». */
function describe(zone: string) {
  const city = timeZoneCity(zone).replaceAll("_", " ");
  const region = zone.includes("/")
    ? zone.slice(0, zone.lastIndexOf("/")).replaceAll("_", " ").replaceAll("/", " · ")
    : "";
  return { city, region };
}

type TimeZonePickerProps = {
  /** Fuseau IANA choisi (cf. `deviceTimeZone()` pour la valeur proposée). */
  value: string;
  onValueChange: (zone: string) => void;
  label?: string;
};

/**
 * Ligne « Fuseau horaire » (à placer dans une `ListSection`) qui ouvre la liste IANA dans une sheet,
 * avec recherche par ville (casse et accents ignorés). « OK » applique le choix, « Annuler » l'oublie.
 */
export function TimeZonePicker({
  value,
  onValueChange,
  label = fr.timeZone.label,
}: TimeZonePickerProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const { city } = describe(value);

  return (
    <li className="relative [li+&]:before:absolute [li+&]:before:top-0 [li+&]:before:right-0 [li+&]:before:left-4 [li+&]:before:h-(--hairline) [li+&]:before:bg-separator">
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => {
          setDraft(value);
          setOpen(true);
        }}
        className="flex min-h-12 w-full items-center gap-3 px-4 py-3 text-left text-body text-label active:bg-surface-2"
      >
        <span className="flex-1">{label}</span>
        <span className="truncate text-label-2">{city}</span>
        <ChevronRight
          aria-hidden="true"
          className="size-5 shrink-0 text-label-3"
          strokeWidth={ICON_STROKE_WIDTH}
        />
      </button>
      <Sheet
        open={open}
        onOpenChange={setOpen}
        title={fr.timeZone.sheetTitle}
        confirm={{ onConfirm: () => onValueChange(draft) }}
      >
        <TimeZoneList value={draft} onValueChange={setDraft} />
      </Sheet>
    </li>
  );
}

function TimeZoneList({
  value,
  onValueChange,
}: {
  value: string;
  onValueChange: (zone: string) => void;
}) {
  const [query, setQuery] = useState("");
  const name = useId();
  const listId = useId();
  const selectedRef = useRef<HTMLLabelElement>(null);
  const zones = searchTimeZones(supportedTimeZones(), query);

  // À l'ouverture, le fuseau choisi est visible sans avoir à le chercher.
  useEffect(() => {
    selectedRef.current?.scrollIntoView({ block: "center" });
  }, []);

  return (
    <div className="flex flex-col gap-3">
      <div className="sticky top-0 z-10 -mx-4 bg-bg px-4 pt-1 pb-2 min-[390px]:-mx-5 min-[390px]:px-5">
        <div className="flex h-11 items-center gap-2 rounded-field bg-surface-2 px-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
          <Search
            aria-hidden="true"
            className="size-5 shrink-0 text-label-2"
            strokeWidth={ICON_STROKE_WIDTH}
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label={fr.timeZone.search}
            aria-controls={listId}
            placeholder={fr.timeZone.search}
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
            className="h-full min-w-0 flex-1 bg-transparent text-body text-label outline-none placeholder:text-label-3"
          />
        </div>
      </div>

      {zones.length === 0 ? (
        <div id={listId} className="flex flex-col items-center gap-1 px-4 py-10 text-center">
          <p className="text-headline font-semibold text-label">{fr.timeZone.noResult(query)}</p>
          <p className="text-subhead text-label-2">{fr.timeZone.noResultHint}</p>
        </div>
      ) : (
        <div
          id={listId}
          role="radiogroup"
          aria-label={fr.timeZone.listLabel}
          className="overflow-hidden rounded-row bg-surface shadow-1"
        >
          {zones.map((zone) => {
            const { city, region } = describe(zone);
            const checked = zone === value;
            return (
              <label
                key={zone}
                ref={checked ? selectedRef : undefined}
                className="relative flex min-h-12 cursor-pointer items-center gap-3 px-4 py-2.5 has-focus-visible:outline-2 has-focus-visible:-outline-offset-2 has-focus-visible:outline-accent [&+&]:before:absolute [&+&]:before:top-0 [&+&]:before:right-0 [&+&]:before:left-4 [&+&]:before:h-(--hairline) [&+&]:before:bg-separator"
              >
                <input
                  type="radio"
                  name={name}
                  value={zone}
                  checked={checked}
                  aria-label={region ? `${city}, ${region}` : city}
                  onChange={() => onValueChange(zone)}
                  className="sr-only"
                />
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate text-body text-label">{city}</span>
                  {region ? (
                    <span className="truncate text-footnote text-label-2">{region}</span>
                  ) : null}
                </span>
                {checked ? (
                  <Check
                    aria-hidden="true"
                    className="size-5 shrink-0 text-accent"
                    strokeWidth={ICON_STROKE_WIDTH}
                  />
                ) : null}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
