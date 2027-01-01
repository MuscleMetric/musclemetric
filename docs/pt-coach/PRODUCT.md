# MuscleMetric Coach private beta

<!-- impeccable:product-schema 1 -->

This is the agreed target from the nine product rounds, decisions 1–211. It supersedes the [original interviews](README.md). The [walkthrough](DEMO.md) covers the current private build. Use the acceptance journeys below to establish what is ready.

## Platform

ios

## Users and purpose

An in-person, online or hybrid personal trainer prepares the day, coaches on the gym floor and reviews clients' independent work. Design for 45–50 active clients, consecutive appointments, interruptions and unreliable gym reception. A client trains through the familiar Personal experience, controls what the coach sees and can review the work they have done together.

One Expo / React Native app contains two workspaces. Preserve Personal's training flows and playful identity. Coach is a professional MuscleMetric workspace with its own green styling, familiar controls and shared training tools. Prioritise iPhone.

## Access and data boundaries

- Only the provisioned MuscleMetric account can access Coach. Its own profile starts as an active client record. Connecting to Personal requires a separate invitation and acceptance, including for the trainer's own record. Allow full intake, training, removal and reconnection. Removing the client leaves both the Personal account and Coach access intact.
- Require an explicit mode switch. Remember the last mode per account. A swipe, back action or tab change must never switch modes. Preserve an active Personal workout when coaching others. Offer to resume it if the trainer tries to start another workout for themselves.
- Keep the live workspace free of fictional clients, bookings, activity and results. Use purposeful empty states and editable blank templates. Keep illustrative content entirely within isolated prototypes and test fixtures. Previews never change real history.
- One active coach per connected client initially. Design for multiple independent relationships later. Support unconnected records on the gym floor. For eventual account linking, issue a temporary QR code or invitation link from the existing profile. The client checks the coach's identity and chooses permissions before accepting. Preserve the original profile and its history. Keep external invitations, account access and public registration closed pending explicit approval.
- At connection and afterwards, the client can choose shared data categories and history from connection, four weeks, three months or all time. Revocation immediately hides previously shared independent data. Preserve directly submitted coaching results and attendance. Private trainer notes stay private.
- On a trainer's phone, client-facing mode restricts the handover to the relevant client and task. Block escape through navigation and require Face ID or device passcode to return. General biometric locking is deferred. Notification names default on and can be hidden. Exclude private notes, answers and sensitive results.

## Workspace

Offer short, skippable setup for coaching identity and type, availability, session defaults and first client. Coach Settings also covers business name, working week, units, allowances, reminders, booking policies and programme defaults.

| Tab | Main job |
| --- | --- |
| Today | Adapt to the day. Open the next appointment's preparation, review the timeline, resolve grouped actions and lightweight tasks, then prepare tomorrow's sessions. |
| Clients | Find, onboard, coach and review people. Search names, goals and programmes. Pin clients and filter by status, coaching type, attention, booking and activity. |
| Calendar | Publish availability, manage appointments and resolve attendance. |
| Library | Organise exercises, workouts, programmes and forms with search, favourites, folders and tags. |
| Insights | Review coaching activity, people, attendance and training across the roster or per client. |

Keep each tab's navigation stack. Retapping the active tab returns to its root. Show **Coach mode** at the top right of Personal Home for the provisioned coach. Show each Coach page title at the top left and **Personal mode** at the top right of Today only. Keep contextual add actions on Clients and Calendar. Provide global search across clients, exercises, workouts, programmes, forms and appointments. Include recent searches and clients. Long-press shortcuts have visible equivalents. Use sheets for short tasks and full screens for longer work.

Today combines automated actions with optional client-linked tasks, due dates and reminders. Avoid priority tiers. Summarise completed workouts and meaningful changes, support bulk review and open the detail directly. Personalise reminders for dates, appointments and activity.

## Client lifecycle

1. Add a name and coaching mode quickly, optionally capture contact details and run coach-led or client-led intake. Existing clients can skip intake. Track pending submissions until the coach reviews and accepts them.
2. Build custom forms from scratch or two editable basics. Support varied question types, required fields, ordering, conditional questions, reusable templates, highlighted answers and reviewed mappings into client fields. Schedule optional recurring check-ins with reminders. Turn selected numeric and rating answers into progress trends.
3. Show stable initials and muted client colours throughout. Use a collapsible profile header and **Overview**, **Training**, **Progress**, **Coaching**, **Sessions** and **Notes**. Overview links to each area. Include a shared activity timeline, private notes, shared feedback, pins and manual measurements. Keep client photos and scans out.
4. Let the coach create custom goals, milestones and assessments with individual measurement and review schedules. Preserve past values and goal changes.
5. Pausing freezes programme progression and automated reminders, preserves balance and history, asks about future appointments and optionally sets a resume date. Exclude paused clients from active counts.
6. On removal or client disconnection, end assignments, stop reminders, revoke independent data access and resolve upcoming bookings with cancellation confirmation. Keep completed workouts and attendance for both parties. Retain the coach's private records. Reactivate the former profile with fresh consent and explicit choices about programmes and unused sessions.

## Scheduling, attendance and sessions remaining

- Offer day, week, month and agenda views, swipe navigation, drag and resize. Use client colours for individual bookings and a distinct group colour with participant initials. Show status in text or symbols too.
- Start closed. Coaches explicitly open one-off or recurring hours, set exceptions, blocks, services, durations, buffers and locations. Clients see only published availability. Outside-hours requests default off and require the coach's acceptance. In-person rescheduling defaults to coach only. Online clients can move appointments with notification by default. Allow the PT to change these rules.
- Suggest available times. Support fixed or ongoing repeats and edits to one occurrence or the remaining series. Preview available dates, conflicts, alternatives and explicit skips before confirmation. Prevent double bookings. Allow retrospective recording.
- Keep appointments, attendance and workout results distinct and linked. A general allowance can be fixed, recurring or unlimited, with optional expiry and rollover. Booking reserves one session, rescheduling transfers the reservation and attendance consumes it once. At zero, warn and offer sessions owed, complimentary attendance or adding sessions.
- Track scheduled, in progress, attended, coach or client cancellation, late cancellation and no-show. Apply the coach's outcome rules. Never infer attendance. Allow attendance without a workout and end-of-day bulk confirmation. Corrections restore the appropriate balance with a timestamped history visible to both parties.
- Insights uses scheduled duration for coaching hours. Count one group booking once for the coach and record each participant's attendance and allowance separately. Include weekly, monthly and custom periods, preferred week start, cancellations, sessions delivered and remaining, training adherence, check-ins, progress, programme completion, missed workouts and pending reviews.

## Programming and delivery

**Build.** Reuse Personal's exercise catalogue and selection experience with filters, multi-select, count and ordering. Keep Coach favourites separate. Allow custom exercises, links and relevant client history. Show straightforward sets, reps and weight first. Offer individual set targets, ranges, RPE/RIR, tempo, supersets, drop sets, technique cues, alternatives and progression instructions. Start coaching notes expanded and allow collapse.

**Assign.** Build visual weekly, scheduled or sequential programmes, alternating weeks, optional phases, up to 52 weeks and ongoing repeats. Allow multiple programmes, one-offs, future starts and sequencing after another programme. Preview before publishing. Assign to several clients independently. Preserve originals and individual overrides when editing. Offer coach-controlled progression with approval by default. Save adapted workouts and programmes as reusable templates stripped of individual history, private details and results.

**Coach live.** From Today, tap the next appointment to see preparation, goals, notes, previous results and workout, then tap Start session. Also launch from Calendar, a client, a workout or + for an unscheduled session. Pick an assignment, another workout or Quick Start. Capture the prescription at start so subsequent edits affect future work. Keep a single elapsed timer from Start, resume bar and recoverable edits. No rest timers.

**Log.** One controller at a time, either coach or client. Use familiar Personal logging with previous, target and actual values. Prefill targets but require explicit completion. Allow substitutions, edits, skipped sets, partial sessions, exercise and workout notes, optional exercise feedback and post-workout forms. Record changes in the workout notes. Review differences and offer to carry changes forward deliberately.

**Finish.** Support up to four participants with top tabs, independent workouts, weights, notes and completion. Let one person leave early. Review and confirm saving the workout, attendance and balance together for each participant. Independent training alone never establishes attendance.

## Personal integration and reliability

- Provide My Coach from Personal Home and Profile and surface assigned training in Workouts. Order resume, Coach assignment, then the client's own plan. Personal plan workouts remain weekly without assigned dates. Allow explicit selection of an outstanding Personal workout to fulfil with the coached result. Count it once.
- Return independently logged assignment results to Coach on save. For coach-recorded sessions, follow the client's automatic or per-workout approval choice before posting to Personal. Require explicit confirmation when logging for yourself. Later corrections to Personal results require client approval and update the existing record and statistics.
- Move the private workspace to relational Supabase storage through a tested migration preserving existing records. Enforce ownership, relationship permissions and private access in the database. Respect the [workout contract](../behaviour-contracts/workouts.md). Preserve originating account and stable save identity across retries.
- Recover drafts for client setup, forms, programmes, workouts, notes, live sessions, assessments and reviews. Offer resume or discard to the originating user. Preserve progress through signal loss, show pending writes and retry on reconnection without duplicate history, attendance or deductions. Synchronise across devices, protect newer changes from stale edits and restrict live control to one device.

## Agreed screen directions

Use **Performance** for Today and live coaching, **Native** for Clients and Calendar, and **Professional** for the client profile. Keep both appearances in the Coach palette. During live coaching, keep **Add set** and **Add exercise** within reach. Adding work preserves checked sets and keeps the original prescription and Library template intact.

## Design and delivery sequence

1. Separate Coach from LiDAR, audit existing work and retain working logic.
2. Compare **Native**, **Performance** and **Professional** interactive directions using the same isolated content for Today, Clients, client profile, Calendar and live coaching in light and dark. Choose the strongest approach before final UI implementation.
3. Establish green Coach identity, system typography, balanced density, navigation, permissions and persistence. Use forest and emerald accents, subtle motion and haptics, safe areas, accessible touch targets, meaningful labels, text scaling and reduced motion.
4. Deliver onboarding, clients, scheduling and allowances. Follow with programming, individual and group coaching, Personal integration, forms, goals, check-ins, Today and Insights.
5. Independently review complete journeys, refine on simulator and verify on a physical iPhone. Keep deployment and access expansion separate.

## Private beta acceptance

| Journey | Observable result |
| --- | --- |
| Switch, set up and complete self-intake | The same MuscleMetric profile can submit and review answers. A back gesture in client-facing mode cannot expose Personal or another client. An unprovisioned account cannot open Coach. |
| Give sessions, assign a programme, book, coach and finish | A prepared workout starts in two taps from Today. Reopening shows one result, one attendance, the correct remaining balance and one approved Personal entry. |
| Train independently and review | An assignment precedes the weekly plan. Its saved result reaches Coach with prescribed values intact. A selected weekly slot is completed once. |
| Interrupt a group session and retry | One participant finishes early. The others resume with their own weights and elapsed time. Reconnection and repeated saves cause no duplicate writes. |
| Resolve conflicts and correct records | Recurrence previews identify clashes. An attendance correction reverses its balance effect. An edited Personal workout waits for approval. |
| Pause, remove and reconnect | The coach loses access to independent Personal data on removal. Completed history survives and a returning client resumes on the same profile with fresh consent. |

Check every reachable action, navigation path, empty, loading, failure, retry and success state. Verify keyboard access, both appearances, persistence after restart, permission boundaries and Personal regression coverage. Require automated checks and independent review. Document simulated, local, deployed and device results separately.

## Outside this beta

Payments, pricing, platform fees, financial screens, messaging and external communication shortcuts, LiDAR, app-switcher concealment, general biometric locking, comprehensive offline operation, simultaneous coaches, live handoff, historical imports, custom dashboards, bespoke branding, dedicated iPad layouts and public access are deferred.
