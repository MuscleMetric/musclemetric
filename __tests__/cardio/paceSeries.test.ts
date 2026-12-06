import { rollingPaceSeries } from "@/features/cardio/paceSeries";
import type { Point } from "@/features/cardio/runMetrics";

function point(meters: number, activeMs: number, leg = 0): Point {
  return { meters, activeMs, leg, latitude: 0, longitude: 0, accuracy: 5, time: activeMs };
}

it("interpolates active time over the previous 200 metres and includes the finish", () => {
  const series = rollingPaceSeries([point(0, 0), point(100, 30000), point(300, 70000), point(325, 77500)]);
  expect(series).toEqual([[
    { meters: 200, secondsPerKm: 250 }, { meters: 250, secondsPerKm: 225 },
    { meters: 300, secondsPerKm: 200 }, { meters: 325, secondsPerKm: 212.5 },
  ]]);
});

it("restarts after gaps and omits legs shorter than the pace window", () => {
  const points = [point(0, 0), point(150, 30000), point(150, 45000, 1), point(350, 105000, 1),
    point(350, 110000, 2), point(350, 111000, 2), point(550, 180000, 2)];
  expect(rollingPaceSeries(points)).toEqual([
    [{ meters: 350, secondsPerKm: 300 }], [{ meters: 550, secondsPerKm: 350 }],
  ]);
  expect(rollingPaceSeries([])).toEqual([]);
});
