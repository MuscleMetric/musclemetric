import React from "react";
import { render } from "@testing-library/react-native";
import { ScanResults } from "@/features/testing/ScanResults";

it("shows all widths and the reason each circumference is unavailable", () => {
  const screen = render(<ScanResults views={[
    { waist: 0.30, hip: 0.35 },
    { waist: 0.25, hip: null, readings: { hip: { samples: 5, median: 0.26, spread: 0.04, reason: "unstable" } } },
    { waist: 0.36, hip: 0.35 },
    { waist: 0.25, hip: 0.28 },
  ]} />);
  for (const name of ["Front", "Left side", "Back", "Right side"]) expect(screen.getByText(name)).toBeTruthy();
  expect(screen.getByText("30.0 cm")).toBeTruthy();
  expect(screen.getByText("36.0 cm")).toBeTruthy();
  expect(screen.getByText(/26.0 cm\*\s+Unstable/)).toBeTruthy();
  expect(screen.getByText("Waist · Retake needed")).toBeTruthy();
  expect(screen.getByText("Hips · Retake needed")).toBeTruthy();
  expect(screen.getByText("Front / back · 6.0 cm · 18.2% · Over limit")).toBeTruthy();
  expect(screen.getByText(/Left \/ right · 2.0 cm · 7.4% \(raw only\)\s+Left side unavailable/)).toBeTruthy();
  expect(screen.getByText(/Left side · Hips · 5 samples · 4.0 cm/)).toBeTruthy();
});
