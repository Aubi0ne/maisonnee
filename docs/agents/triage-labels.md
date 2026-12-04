# Triage labels

| Role | Label | Meaning |
|---|---|---|
| needs-triage | `needs-triage` | Not looked at yet |
| needs-info | `needs-info` | Ambiguous: needs an answer from the reporter (also set when an agent bounces a ticket) |
| ready-for-agent | `ready-for-agent` | The dispatcher may launch `ticket-to-pr` (deps merged, WIP limit) |
| ready-for-human | `ready-for-human` | Only a human can do it (manual test on a real device, external access or secret, product/design decision). Risk is never a reason: a high-risk ticket stays `ready-for-agent`, guarded by the PR gate (`just risk`, human merge) |
| wontfix | `wontfix` | Won't be done |

Other labels: `release` (release PRs, workflow `release`), `digest` (work summaries, workflow `weekly-digest`; ignored by reports).
