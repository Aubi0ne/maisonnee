# Triage labels

| Role | Label | Meaning |
|---|---|---|
| needs-triage | `needs-triage` | Not looked at yet |
| needs-info | `needs-info` | Ambiguous: needs an answer from the reporter (also set when an agent bounces a ticket) |
| ready-for-agent | `ready-for-agent` | The dispatcher may launch `ticket-to-pr` (deps merged, WIP limit) |
| ready-for-human | `ready-for-human` | A human does it (auth, payments, data migration, infra, security, UX, high risk) |
| wontfix | `wontfix` | Won't be done |

Other labels: `release` (release PRs, workflow `release`), `digest` (work summaries, workflow `weekly-digest`; ignored by reports).
