import { analyseSite, estimateGirth, type BodyView } from "../features/testing/estimates";

const views: BodyView[] = [0.34, 0.24, 0.34, 0.24].map(waist => ({ waist, hip: null }));

describe("four-view outline estimates", () => {
  it("converts metric ellipse diameters to a whole circumference in cm", () => {
    expect(estimateGirth(views, "waist")).toBe(92);
    expect(estimateGirth(views.map(() => ({ waist: 0.3, hip: null })), "waist")).toBe(94);
  });
  it("requires four valid matching widths for each site independently", () => {
    expect(estimateGirth(views, "hip")).toBeNull();
    expect(estimateGirth(views.slice(1), "waist")).toBeNull();
    for (const invalid of [null, 0, NaN, Infinity, 0.45]) {
      expect(estimateGirth([...views.slice(0, 3), { waist: invalid, hip: 0.5 }], "waist")).toBeNull();
    }
  });
});

describe("per-view checks", () => {
  it("compares opposite views to their own average and reports both gaps", () => {
    const result = analyseSite([0.30, 0.25, 0.36, 0.26].map(waist => ({ waist, hip: null })), "waist");
    expect(result.frontBack.status).toBe("over");
    expect(result.frontBack.difference?.metres).toBeCloseTo(0.06);
    expect(result.frontBack.difference?.percent).toBeCloseTo(18.18);
    expect(result.leftRight.status).toBe("pass");
    expect(result.leftRight.difference?.percent).toBeCloseTo(3.92);
    expect(result.girthCm).toBeNull();
  });

  it("accepts an exact 10% gap but checks the unrounded percentage", () => {
    const sample = (back: number) => analyseSite([0.285, 0.2, back, 0.2].map(waist => ({ waist, hip: null })), "waist");
    expect(sample(0.315).frontBack.status).toBe("pass");
    expect(sample(0.315001).frontBack.status).toBe("over");
  });

  it("shows a rejected median for diagnosis without using it for girth", () => {
    const held: BodyView[] = views.map(view => ({ ...view, hip: 0.35 }));
    held[1] = { waist: null, hip: 0.35, readings: { waist: { samples: 5, median: 0.24, reason: "unstable" } } };
    const result = analyseSite(held, "waist");
    expect(result.leftRight).toMatchObject({ status: "missing", missing: ["Left side"], difference: { percent: 0 } });
    expect(result.frontBack.status).toBe("pass");
    expect(result.girthCm).toBeNull();
    expect(analyseSite(held, "hip").girthCm).not.toBeNull();
  });

  it("identifies each missing view even when both sites fail", () => {
    const held = [{ waist: 0.32, hip: null }, { waist: null, hip: 0.25 }, ...views.slice(2)];
    expect(analyseSite(held, "waist").leftRight).toMatchObject({ missing: ["Left side"], difference: null });
    expect(analyseSite(held, "hip").frontBack.missing).toEqual(["Front", "Back"]);
    expect(analyseSite(held, "hip").leftRight.missing).toEqual(["Right side"]);
  });
});
