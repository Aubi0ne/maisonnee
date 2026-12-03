# 0019 — Retrait d'Archon : T3 est le seul orchestrateur

## Contexte

Deux orchestrateurs ont coexisté : Archon (POC : workflows YAML, dispatcher systemd toutes les
2 minutes, console web, base `~/data/archon`) et T3 Code (threads par projet, workflows
`.t3/workflows` du kit, routage `models.json`, gates PR).

Cette dualité a produit trois dettes :

- deux politiques de modèles : le nœud `grill` forçait Claude Opus `high` hors `models.json`, alors
  que `global/AGENTS.md` prévoit Orchestrator (Neon) et Opus `medium` en secours ;
- deux dispatchers concurrents (Archon et T3) susceptibles de prendre les mêmes tickets ;
- une documentation opérationnelle qui décrit des commandes Archon mortes.

Les reviews Opus 5.5 et Gemini Neon, ainsi que les pratiques de Matt Pocock (skills petits et
composables, une seule session d'entrée) et de Lauren Tan (pstack : un skill routeur, des
playbooks, « any model can lead, other models review »), convergent : un seul orchestrateur.

## Décision

- **Archon est retiré** : `.archon/`, le dispatcher systemd, la console `:3090` et le digest.
- **T3 est l'unique orchestrateur** : threads par projet, workflows du kit dans `.t3/workflows`,
  routage des modèles par `models.json`.
- **Le grill devient une session T3 interactive** avec les skills `grilling`, `domain-modeling` et
  `to-tickets`. Aucun rôle `grill` n'est ajouté à `models.json` : le modèle se choisit au lancement
  (Orchestrator Neon, ou Claude Opus `medium` en secours).
- **Couverture restante** : `pr-feedback`, `release` et le digest ne sont plus automatisés. La
  release et le digest redeviennent des sessions T3 à la demande ; un workflow T3 pourra les
  reprendre plus tard s'ils le méritent.
- Les ADR 0002, 0014, 0017 et 0018 restent inchangés (append-only) ; celui-ci les supplante pour
  tout ce qui concerne l'orchestration.

## Conséquences

- Plus de double dispatch ni de modèle hors routage.
- `guardrail:mine` lit uniquement l'état T3.
- `~/data/archon` est sauvegardé puis supprimé ; les unités systemd sont retirées.
- La documentation (`AGENTS.md`, `docs/agents/`, `docs/product/`) ne référence plus Archon.
