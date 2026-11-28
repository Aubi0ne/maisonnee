// Validation du compose de prod (ADR 0010) : `docker compose config` ne lance rien, il résout et
// valide le fichier. Étape de `check`, donc exécutée par la CI à chaque PR (dont celles qui
// touchent `deploy/`).
import { command, type Step } from "./steps";

export function composeStep(file = "deploy/compose.yaml"): Step {
  return command("compose", ["docker", "compose", "-f", file, "config", "--quiet"], 5_000);
}
