import type { ScanMode } from "./experiments";

export type Site = "waist" | "hip";
export type Reading = {
  samples: number;
  discarded?: number;
  rawSpread?: number;
  median?: number;
  spread?: number;
  reason?: "insufficient" | "unstable";
};

export type Section = {
  anchorLevel: number;
  anchorMetres: number | null;
  step: number;
  offset: number;
  supported: number;
  reason: "profile" | "flat" | "boundary" | "limitedCoverage";
};

export type Breath = {
  beforeCue: Record<Site, number | null>;
  method: "fallThenStable" | "timedStable";
  windowSeconds: number;
  samples: number;
  dropMm: number;
  exhaleSeconds: number;
};

export type BodyView = {
  algorithm?: ScanMode;
  sections?: Record<Site, Section>;
  acceptedAttempts?: Partial<Record<Site, number>>;
  attempts?: { breath?: Breath; distanceM?: number }[];
  waist: number | null;
  hip: number | null;
  elapsedSeconds?: number;
  retries?: string[];
  levels?: Record<Site, number>;
  readings?: Partial<Record<Site, Reading>>;
};

export const viewNames = ["Front", "Left side", "Back", "Right side"] as const;
export const limitPercent = 10;

function valid(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

// Inputs are diameters in metres. A rejected median can help debug the
// difference, but cannot contribute to an estimate.
function compare(views: BodyView[], site: Site, first: number, second: number) {
  const missing: string[] = [];
  function read(index: number) {
    const view = views[index];
    if (valid(view?.[site])) return view[site];
    missing.push(viewNames[index]);
    return view?.readings?.[site]?.median;
  }
  const a = read(first);
  const b = read(second);
  const difference = valid(a) && valid(b)
    ? { metres: Math.abs(a - b), percent: 100 * Math.abs(a - b) / ((a + b) / 2) }
    : null;
  const status = missing.length || !difference ? "missing"
    : difference.percent <= limitPercent + 1e-10 ? "pass" : "over";
  return { difference, status, missing } as const;
}

export function analyseSite(views: BodyView[], site: Site) {
  const frontBack = compare(views, site, 0, 2);
  const leftRight = compare(views, site, 1, 3);
  const values = views.map(view => view[site]);
  let preciseCm: number | null = null;
  if (frontBack.status === "pass" && leftRight.status === "pass" &&
      values.length === 4 && values.every(valid)) {
    const [front, side, back, otherSide] = values;
    const a = (front + back) / 4;
    const b = (side + otherSide) / 4;
    // Ramanujan's ellipse perimeter, converted to cm.
    preciseCm = 100 * Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
  }
  return { frontBack, leftRight, preciseCm, girthCm: preciseCm == null ? null : Math.round(preciseCm) };
}

export function estimateGirth(views: BodyView[], site: Site) {
  return analyseSite(views, site).girthCm;
}
