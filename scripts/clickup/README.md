# ClickUp sync - Hostel/PG ERP

This folder is the repo-side mirror of the ClickUp development plan. **ClickUp is the source of truth for task status.** These files keep the plan reproducible and reviewable in git.

## Files

| File | Purpose |
|---|---|
| `targets.json` | ClickUp team, space, folder and list IDs |
| `plan-NN.ndjson` | The full plan spec, one JSON object per task. `plan-10` to `plan-15` hold the detailed backlog epics |
| `created-tasks.json` | Map of plan key (for example `E6-T3`) to ClickUp task id and URL |
| `sync-plan.ps1` | Idempotent push: creates only missing tasks, wires dependencies, writes the mapping |
| `sync.log` | Log of the last push: created, skipped and failed counts |

## Spec fields

`k` key | `t` epic or task | `p` parent epic key | `name` | `pri` 1 urgent to 4 low | `h` hours | `deps` blocked-by keys | `tags` | `w` what and why | `ac` acceptance criteria bullets | `out` out of scope | `f` affected files | `dod` definition of done override | `sec` section heading override | `chk` false for plain bullets | `list` sets the backlog list

## How to push changes

```
powershell -ExecutionPolicy Bypass -File scripts/clickup/sync-plan.ps1
```

- The script skips any task whose name already exists in the target list, so re-runs never create duplicates.
- It requires `CLICKUP_API_TOKEN` in `.env.local` at the project root, which is gitignored. Never commit it.
- Effort is pushed to the native **Time Estimate** field in milliseconds.

## ClickUp structure mapping

```
Workspace : Sai Sathvik P s Workspace
Space     : HOSTEL ERP
Folder    : Hostel/PG ERP
  List    : MVP - v0.1            -> 9 epic parent tasks + 63 subtasks
  List    : Backlog - Post-MVP    -> 6 epic parent tasks: EP-10, EP-13 and EP-14 with 12 subtasks
                                     each, EP-15 with 14 (E15-T6 to T14 created on 2026-10-13); EP-11 (6 tasks) and EP-12 (10) detailed on 2026-12-24, not pushed to ClickUp yet
```

## Known ClickUp API limitations

1. **Custom field definitions cannot be created through the API** (read and set values only), so effort is carried by the native Time Estimate field instead of a custom field.
2. **Space statuses cannot be set through the API.** The Space carries ClickUp s native statuses. Adding Backlog, In Progress, Blocked and In Review is a manual step in Space settings.
3. Dependency edges require one API call each (`depends_on` or `dependency_of`, never both). The reciprocal link is created automatically by ClickUp.
4. Rate limit is 100 requests per minute on Free, Unlimited and Business plans, so bulk operations must be paced.

## Scope decisions (recorded)

| Date | Decision | Rationale |
|---|---|---|
| 2026-09-21 | MVP is fixed at the 9 MVP epics, 63 tasks, 280 hours | Ship a usable product before widening scope |
| 2026-09-21 | EP-10, EP-11 and EP-12 remain container epics with zero subtasks | Detail is written only when an epic is scheduled; no invented requirements |
| 2026-09-21 | The gaps listed below stay out of the MVP by choice | Owner decision, taken with the retrofit cost understood |
| 2026-10-12 | EP-10 detailed into 12 tasks; EP-13 (resident fee structure and online collection) and EP-14 (SaaS subscription billing) added with 12 tasks each, all still backlog | Owner asked for the payment structure in detail and a complete super-admin epic; EP-12's online payments and deposit ledger moved to EP-13 |
| 2026-10-12 | EP-15 Complaints and Maintenance Requests added with 14 tasks: residents report from a room QR code, owners and staff in the app, routed to on-site workers or the hostel's own vendors | Owner request; EP-12's complaints item moved here. A platform-supplied worker network is a discovery task (E15-T13), not a build |
| 2026-12-24 | EP-11 detailed into 6 tasks and EP-12 into 10, including import, consent and GST lines, and built on `feat/backlog-completion` | Owner asked for all pending and future work to be finished |

### Gaps knowingly deferred out of the MVP

- SaaS billing and subscriptions: how the hostel owner actually pays you (now planned in EP-14)
- Data import from an owner s existing spreadsheets (built: E12-T8)
- Data protection and DPDP Act 2023: consent, retention, export and erasure of stored KYC data (built: E10-T10 and E12-T9)
- Resident-facing portal (built: the resident's own page) or mobile app
- Marketing site and trial signup funnel
- Backups, disaster recovery, paid monitoring and product analytics
- Native mobile app; the MVP is responsive web only

Revisit when scheduling EP-10 to EP-12. Reconsider data import and DPDP specifically before the first paying hostel, because both are expensive to retrofit.

## Open actions

- [ ] Run `sync-plan.ps1` to create E11-T1 to T6 and E12-T1 to T10, then mark them complete (built on `feat/backlog-completion`, 2026-12-24).
- [ ] Mark as complete in ClickUp (built on branch `claude/brave-curie-vjarkk` on 2026-10-15; ClickUp could not be reached from that session): E10-T7, E13-T10, E14-T1 to E14-T12, E15-T3, E15-T4, E15-T5. See `docs/REPOSITORY_GUIDE.md`, section 12.

- [ ] Rotate the ClickUp API token, because it was shared in a chat message, then update `.env.local`
- [ ] Add statuses in the HOSTEL ERP space: Backlog, In Progress, Blocked, In Review. The ClickUp API cannot set statuses, so this is a manual step
- [ ] Confirm the Backlog, In Progress, Blocked and In Review statuses exist before Phase 7 status updates are attempted
