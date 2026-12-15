import { estimateGirth, type BodyView } from "../features/testing/estimates";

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
