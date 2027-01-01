# MuscleMetric Coach handoff

## Start here

Use the existing Expo Router app on `feat/coach-private-beta`. The last committed baseline is `6d2f87df` following `34c42545`. **The tested implementation is in the working tree, including untracked source and tests.** A new checkout from HEAD alone misses it. Check `git status --short --branch --untracked-files=all`, both diffs and active contributors before editing. Transfer the complete Coach changes together. Leave AGENTS.md, .agents/, assets/vital-preview/ and the separate LiDAR stash alone.

Read [PRODUCT.md](PRODUCT.md) for the agreed scope and [DEMO.md](DEMO.md) for the working flows. The original interviews, AUDIT.md and compare.html describe earlier stages. No need to repeat the 211 product questions.

## Current navigation and connection

On 1 January 2027 the owner accepted the self invitation on the updated iPhone build. A read-only check confirmed the active connection. Keep it in place for the sharing test in [DEMO.md](DEMO.md). Invitations still require an administrator and the recipient responds in My Coach.

The working tree moves **Coach mode** to the top right of Personal Home and **Personal mode** to the top right of Coach Today only. Coach pages show their own titles. These header changes passed local tests and have not been installed on the phone. The installed build still uses Profile and the Coach menu.

## On the test phone before linking

- Local iOS Release 1.1.0 (48) installed and launched on the paired iPhone 13 Pro. One app, green Coach theme in both appearances, existing Personal experience. Only the provisioned owner gets Coach. Their own client ID is `self`. No seeded people, payments, public access, messages or LiDAR.
- Profile → Switch to Coach. Return through the Coach menu on a main tab. Back and swipe stay in Coach. Today and live coaching follow Performance, Clients and Calendar use Native, client profiles use Professional.
- Today has a date heading, centred totals on booked days, preparation, review queue and tomorrow’s schedule. Explicit outcomes finish the day. Insights distinguishes booked, upcoming and attended sessions with week/month navigation.
- Intake or quick existing-client setup, pins, search, goals, private notes, checks, templates, assignments, scheduling, clash preview, fixed session allowances, reservations, corrections and bulk attendance are present.
- Quick Start and assigned workouts support exercise selection, custom exercises, Coach favourites, extra sets, manual cardio, notes, draft recovery, retry and single-client attendance. The iOS Live Activity shows first name, exercise, progress and elapsed time. Saving a coached result stays in Coach. Linking a Personal workout to a self assignment copies a snapshot.
- Before account linking, 407 tests across 68 suites passed, TypeScript and lint passed with 178 warnings. Isolated iPhone simulator checks covered both themes. Physical launch was verified. Signed-in data, actual Lock Screen updates and tap-through still need device checks.

## Code map

- `app/coach.tsx` → `features/coach/Coach.tsx` handles auth, navigation and drafts. `store.tsx`, `model.ts`, `validate.ts` and `workspace.ts` handle owner-only Supabase v2 JSON and revision checks.
- `Clients.tsx`, `ClientOverview.tsx`, `Today.tsx`, `DayPlan.tsx`, `SessionPrep.tsx`, `Calendar.tsx`, `allowance.ts` and `Attendance*.tsx` cover the daily flows.
- `Library.tsx`, `Programmes.tsx`, `CoachExercisePicker.tsx`, `Live.tsx`, `liveModel.ts`, `liveDraft.ts`, `cardio.ts`, `CardioSet.tsx`, `useCoachActivity.ts` and `ios/LiveActivity/LiveActivityWidget.swift` cover training.
- Run focused Jest files in `__tests__/coach/`, then `npm run typecheck`, `npm run lint`, `npm run test:ci` and `git diff --check`. For local iOS builds check the Maps and Location entries in Podfile.lock against installed Pods. Previous builds temporarily aligned the lock and restored the branch copy. Keep scan sources excluded.

## Owner connection test

On 1 January 2027, migration `20270101205923_private_coach_self_connection.sql` enabled a real private invitation for the existing self record. The trainer must be the recipient for that record and cannot be the recipient for any other record in the workspace. The provisioned owner’s invitation was verified pending, sharing off, expiring 15 January at 20:59 UTC. The other invitation, workspace revision and bookings were unchanged. Acceptance belongs to each recipient. Check the current status before any further work.

## Private account linking checkpoint

Migration `20261231233519_private_coach_connections.sql` was applied to the linked Supabase project on 31 December 2026. One approved private invitation was issued and verified pending, expiring 14 January 2027 at 23:35 UTC. Both sharing categories were off. The original client ID, booking count and workspace revision were unchanged. No message was sent. Do not recreate the invitation or act for the recipient.

The Personal entry points, consent editor and schedule live in `features/myCoach/` and `app/my-coach.tsx`. The trainer view is `features/coach/ClientConnection.tsx` under Training. See the walkthrough for limits and expected behaviour. The prior phone install and original handoff patch predate these screens. Updated builds and a signed-in device check are outstanding.

Verification covered 422 Jest tests across 70 suites, strict TypeScript, lint with 178 existing warnings, and 67 Coach pgTAP assertions in disposable PGlite with local auth stubs. The simulator used an isolated screen fixture in light and dark appearances. Docker and the Supabase CLI were unavailable for the full local HTTP workflow. Production checks covered the live schema, access grants, anonymous PostgREST denials, the workout save compatibility probe and invitation state. No live acceptance or client data sharing was tested.

The workspace migration matches the live ledger. Earlier workout, exercise history and analytics migrations have timestamp differences. Feedback, push and social changes differ across environments, and the live ledger includes unrelated scan migrations. Only the new Coach migration was applied. Do not bulk-push or repair unrelated history as part of this pilot.

## Later work

Restricted client handover, group live sessions, automatic allowance renewals, broader programming and consented publishing of coached results into Personal are outstanding. Avoid public rollout, payments, unrelated migrations and branch changes without separate instructions.
