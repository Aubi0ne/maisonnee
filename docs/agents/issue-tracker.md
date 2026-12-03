# Issue tracker

Tickets live in **GitHub Issues** of this repo (the adapter is `gh`).
Use the `gh` CLI (`gh issue view 12`, `gh issue list --label ready-for-agent`).

Offline tests also accept the local markdown tracker: `.scratch/issues/<KEY>-<slug>.md` (refs like `POC-1`).

## Ticket body conventions
- `## Contexte`, `## Impact utilisateur` (une phrase métier → notes de version, voir `releases.md`), `## Critères d'acceptation`, `## Seams de test` (`path#symbol` : ce que ça couvre), `## Hors périmètre`
- Dependencies: a line `Bloqué par : #12, #13` — the agent won't start until each blocker is finished:
  an issue closed as *completed* (closed as *not planned* does NOT unblock), or a PR *merged*
  (`to-tickets` ajoute la PR glossaire/ADR du grill comme bloqueur de chaque ticket publié).
- The PR that implements an issue says `Closes #N`; its title is a Conventional Commit (squash merge → `CHANGELOG.md`).

## Agent lifecycle labels (set by the workflows, not by hand)
`agent:in-progress` → `agent:pr-open` (MR ready for human review) | `agent:failed` | `needs-info` (bounced back).
Agent PRs carry the `agent` label; a PR whose run failed is relabelled `agent:failed` (stays draft,
no longer counts against the WIP limit). On failure the issue comment lists the findings still open
when the review loop hit its cap, so you can settle them in one read.
See `triage-labels.md` for triage labels.

## Agent identity
Agents act as the GitHub App **fabertools-agent[bot]** (commits, branches, PRs, comments), never as a
human account. They never push to `main` (pre-push hook) and never merge (the merge is the human decision).

## Human feedback on agent PRs
- **Approve + merge** = accept the PR (and all the "À trancher" recommendations).
- Only people with write access count (author_association OWNER / MEMBER / COLLABORATOR): anyone
  else's comment is ignored, it would otherwise be a prompt-injection path into an agent with bash
  and the GitHub App token.
- A PR that is draft + `agent` has an agent working on it: no second pickup until it's done.
- **Request changes** (native review), or a comment containing `/agent …` → un thread T3 reprend la
  PR : chaque commentaire humain depuis la dernière reprise (review, inline, général) devient un
  finding, l'agent corrige, un agent indépendant vérifie, la CI tourne, et la PR repasse en ready.

## Review loop rules (ticket-to-pr)
- Only **blocking** findings on code changed by the branch gate the loop; minor and pre-existing ones
  are listed in the PR (collapsed). Red tests are a computed finding `TESTS`, fixed by the author.
- Round 1 reviewer runs each acceptance criterion as a throwaway script (behaviour, not code reading).
- Reviewers read `docs/agents/review-calibration.md`, maintenu à la main (ou via le skill `retro`)
  depuis ce que tu as attrapé après CLEAN. Metrics : `bun run guardrail:mine`.
