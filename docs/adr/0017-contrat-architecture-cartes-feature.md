# Contrat d'architecture, cartes de feature et montée des guardrails

Le goulot n'est pas la vitesse de l'agent, c'est la confiance qu'on peut lui accorder sans relire
chaque diff. Trois artefacts rendent cette confiance mécanique plutôt que personnelle :

- `docs/architecture-contract.md` résume les décisions des ADR en **5 règles**, dit comment chacune
  est mécanisée (seam, lint, type), quelle preuve la couvre, et ce qui reste **non couvert**. C'est
  le point d'entrée d'un agent qui n'a pas le modèle complet du système (poteto, *agent-friendly
  architecture*).
- `docs/features/<écran>.md` est la version exécutable d'un critère d'acceptation : le comportement
  attendu et la commande qui le prouve. `bun run features` (étape de `check`) refuse une carte qui
  cite un écran, un script ou un fichier de test inexistant ; un écran sans carte est un
  avertissement, pas une faute.
- `bun run guardrail:mine` agrège les findings des runs Archon et fait ressortir les fichiers et
  axes récurrents. Une correction qui revient monte l'échelle (impossible → CI → skill → review
  humaine), avec **dans le même changement** la règle, son canary et la correction des instances
  existantes.

Enfin, `bun run risk` classe les chemins touchés (high / medium / low) : données, déploiement,
dépendances, CI, gate et authentification sont des portes à sens unique ; le reste est réversible.
Quand `harness.json` porte `pr.gate: auto`, seules les PR à faible rayon peuvent être auto-mergées
une fois la CI verte et la review convergée.

Status: accepted

Considered Options:
- Adopter `poteto-kit` en bloc : les trois piliers sont déjà là (vérification, skills, architecture
  par modules, canaries, review ledger). Le kit ajouterait surtout des doublons et un second vocabulaire.
- Un document de conventions sans vérification : c'est la couche « soft » que décrit poteto ; elle
  est oubliée dès qu'elle sort de la fenêtre de contexte.
- Une revue par un agent supplémentaire : utile, mais elle ne bloque pas de façon fiable et ne
  remplace pas une règle qui fait échouer la CI.
