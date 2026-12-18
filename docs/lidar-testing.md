# LiDAR validation on demo/testing

## Run a batch

1. Build the iOS Testing app using the command in the README. Install over the existing app to preserve local data. Select **Combined** for a new experiment. Check that **Auto-save and sync on** is visible for the authorised tester. The other modes keep their own batches.
2. Use a stable waist-height phone, fitted clothing and the same lighting and distance. Mark the standing position. Keep arms away from the torso in front and back views. Place hands on opposite shoulders and raise elbows for side views.
3. Follow the voice without forcing or holding a breath. Wait for the next turn cue. On completion tap **See results**. With sync off, tap **Add latest scan to series** to retain the reading.
4. Step out and reposition for each repeat. Include retakes and incomplete estimates. The ten slots count completed four-view scans. Record cancellations separately. Confirm the upload count before switching batches or modes. **Start next batch** preserves the previous one.
5. For accuracy comparisons, repeat each tape measurement three times at the same marked site and enter its mean in centimetres. Document the site and breathing phase. Save each reference to the cloud separately after sync. For repeatability alone, leave the tape fields empty.
6. Compare another independent session with equivalent setup. Alternate the order of modes to reduce fatigue or time effects. Ten repeats by one person describe a single session. They cannot establish general accuracy.

## What changes

| Mode | Capture | Location |
|---|---|---|
| Baseline | Original still hold at up to 4 Hz | Three-frame shoulder and pelvis calibration |
| Breathing | Guided, up to 10 Hz | Baseline locations |
| Sections | Baseline hold | Seven-frame calibration and a shared contour search |
| Combined | Guided | Shared contour search |

The timer schedules at most one Vision job at once. The actual frame timestamps determine each window. After a 1.5-second pre-cue reading, the scanner prompts a normal inhale and a gentle exhale. A sustained side depth drop of at least 4 mm followed by a stable interval is labelled as an observed fall. A quiet side trace without a resolvable fall requires a longer check. Front and back width provide timing and stillness only. A timed window cannot verify the respiratory phase. Motion or unresolved drift triggers a restart or retry.

The starting waist and hip lines are shoulder/pelvis proxies. The contour search uses 25 relative heights per site over ±10% of a torso length, centred on each starting line. Adjacent heights may share a mask row. At least nine distinct physical rows are needed. Camera confidence, arm overlap, sample coverage and opposite-view checks filter candidates. All four views use a common relative height. The cyan and yellow preview lines show the anchors until the final view is complete.

The algorithm looks for an interior waist minimum and hip maximum in smoothed ellipse perimeters. A poorly supported, flat or boundary-only profile keeps the anchor. These are surface landmarks. The camera cannot palpate ribs or the iliac crest. The [WHO STEPS tape protocol](https://www.who.int/docs/default-source/ncds/ncd-surveillance/steps/part3-section5.pdf#page=10) uses a specific waist midpoint and a normal exhalation. Differences in site definition can cause bias even with very consistent scans.

## Read the results

- The original summary uses every valid result independently for waist and hips. The matched comparison includes only scans with all requested estimates at that site. In Combined mode, compare the pre-cue line, post-cue line and final selected line. The controls use the same pose and accepted attempt for each site. Their sampling cadence and calibration can differ from a standalone Baseline scan.
- Prior results and tape references never enter the estimator. Check valid counts, timed versus observed side captures, retry frequency and duration alongside sample SD and mean absolute tape error. Line-height SD is in percentage points of the outline. MDC95 uses 1.96 × √2 × sample SD under independent normal measurement errors and stable dimensions. Small batches carry substantial uncertainty.
- The first scan timestamp identifies the batch. Existing unlabelled data stays in Baseline. The server rejects mixed modes. Readings store metres, circumferences and tape references store centimetres, and the compact side trace contains elapsed milliseconds and width in millimetres. The accepted attempt index is zero-based per site. Camera frames and depth maps stay in memory.
- Opt-in sync applies to all modes for the tester. Local storage is account- and mode-specific. Failed uploads retry while the batch is open. Reopen a pending batch to resume. Deleting a cloud batch disables sync and retains its local copy. Enabling sync again with that batch open uploads it again. Clearing local history leaves the cloud copy in place. Camera cancellations produce no saved scan.

## Regression checks

Run from the repository root on macOS.

```sh
swiftc ios/MuscleMetric/ScanGuidance.swift ios/MuscleMetric/ScanExperiment.swift ios/ScanTests/main.swift -o /tmp/mm-scan-tests && /tmp/mm-scan-tests
swiftc -O ios/MuscleMetric/ScanGuidance.swift ios/MuscleMetric/ScanExperiment.swift ios/ScanTests/Simulation/main.swift -o /tmp/mm-scan-simulation && /tmp/mm-scan-simulation
/tmp/mm-scan-simulation --extended
npx jest --runInBand testing
```

The simulation checks flat and curved synthetic profiles with quantisation and noise. Its known reference is an ideal ellipse. A physical comparison with a tape is still required.
