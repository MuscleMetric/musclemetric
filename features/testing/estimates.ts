export type BodyView = {
  waist: number | null;
  hip: number | null;
};

export function estimateGirth(views: BodyView[], site: keyof BodyView): number | null {
  if (views.length !== 4) return null;
  const values = views.map(view => view[site]);
  if (!values.every((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0)) {
    return null;
  }
  const [front, side, back, otherSide] = values;
  // Provisional consistency filter for this demo. Inputs are diameters in metres.
  const agrees = (a: number, b: number) => Math.abs(a - b) <= 0.10 * ((a + b) / 2);
  if (!agrees(front, back) || !agrees(side, otherSide)) return null;
  const a = (front + back) / 4;
  const b = (side + otherSide) / 4;
  // Ramanujan's ellipse perimeter, converted to cm.
  return Math.round(100 * Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b))));
}
