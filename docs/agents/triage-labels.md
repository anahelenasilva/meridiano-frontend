# Triage Labels

The skills speak in terms of five canonical triage roles. This repo maps three of them to labels and leaves the other two unused. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Role in mattpocock/skills | Label in our tracker | Meaning                                                 |
| ------------------------- | -------------------- | ------------------------------------------------------- |
| AFK-ready                 | `agent:implement`    | Fully specified, ready for an AFK agent                 |
| Human implementation      | `needs-a-human`      | The factory stopped here; a person decides or builds it |
| Won't fix                 | `wontfix`            | Will not be actioned                                    |

The "needs triage" and "needs info" roles are unused here. When a skill asks for either, apply no label.

Applying `agent:implement` starts a build run: the factory builds the issue and opens a draft PR (README, Software factory). Apply it only when the issue is specced. `agent-explore.yml` also sets `needs-a-human` on its own when an explore run stops and hands the issue back.

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the right-hand column to match whatever vocabulary you actually use.
