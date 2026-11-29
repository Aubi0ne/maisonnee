import { toast } from "../components/ui/Toast";

/**
 * Partage natif (Web Share API) ou, à défaut, copie dans le presse-papiers avec un toast.
 * `cancelled` : la personne a fermé la feuille de partage, ce n'est pas une erreur.
 */
export async function shareLink(input: {
  title: string;
  url: string;
  copiedMessage: string;
}): Promise<"done" | "cancelled" | "failed"> {
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: input.title, url: input.url });
      return "done";
    }
    await navigator.clipboard.writeText(input.url);
    toast({ message: input.copiedMessage });
    return "done";
  } catch (error) {
    return error instanceof Error && error.name === "AbortError" ? "cancelled" : "failed";
  }
}
