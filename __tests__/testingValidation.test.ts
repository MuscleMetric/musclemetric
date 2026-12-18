import { uploadTrial, stats, summarize } from "../features/testing/validationStats";

function trial(diameter: number, level = 0.4) {
  return { time: 1, views: Array.from({ length: 4 }, () => ({
    waist: diameter, hip: null, levels: { waist: level, hip: 0.5 },
  })) };
}

it("withholds repeatability for empty and single scan series", () => {
  expect(stats([])).toBeNull();
  expect(stats([1])).toMatchObject({ sd: null, mdc95: null });
  expect(stats([1, 2, 3])).toMatchObject({ sd: 1, mean: 2, min: 1, max: 3 });
  expect(stats([1, 2, 3])?.mdc95).toBeCloseTo(2.772);
});

it("uses unrounded estimates and absolute tape differences", () => {
  const result = summarize([trial(0.3), trial(0.301)], "waist", 94.4);
  expect(result.girth?.mean).toBeCloseTo(30.05 * Math.PI);
  expect(result.mae).toBeCloseTo(0.05 * Math.PI);
  expect(result.girth?.sd).toBeGreaterThan(0);
});

it("excludes failed pairs from girths but keeps their calibration levels", () => {
  const bad = trial(0.3, 0.42);
  bad.views[1].waist = 0.4;
  const trials = [bad, trial(0.3)];
  expect(summarize(trials, "waist").girth?.n).toBe(1);
  expect(summarize(trials, "waist").level?.sd).toBeCloseTo(Math.SQRT2);
  expect(summarize(trials, "hip").girth).toBeNull();
});

it("separates side depth from front width in centimetres", () => {
  const changed = trial(0.3);
  changed.views[1].waist = changed.views[3].waist = 0.32;
  const result = summarize([trial(0.3), changed], "waist");
  expect(result.depth?.sd).toBeCloseTo(Math.SQRT2);
  expect(result.width?.sd).toBe(0);
});

it("uploads failed estimates with diagnostics and counts retries", () => {
  const sample = trial(0.30);
  const views = sample.views.map(v => ({ ...v, retries: ["retry"] }));
  const result = uploadTrial({ time: 100, views });
  expect(result.waist).toBeCloseTo(30 * Math.PI);
  expect(result.hip).toBeNull();
  expect(result.retries).toBe(4);
  expect(result.views).toEqual(views);
});
