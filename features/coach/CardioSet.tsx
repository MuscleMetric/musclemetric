import React from "react";
import { TextInput, View } from "react-native";
import { cardioText, validCardio } from "./cardio";
import { setText } from "./liveModel";
import type { LiveSet, CardioEntry } from "./model";
import { Button, Fill, Line, T, usePalette } from "./ui";
import { feedback } from "./feedback";

export function CardioSet({
  index,
  set,
  previous,
  update,
}: {
  index: number;
  set: LiveSet;
  previous?: LiveSet;
  update: (value: Partial<LiveSet>) => void;
}) {
  const p = usePalette();
  const [invalid, warn] = React.useState(false);
  const entry = set.cardio!;
  const valid = validCardio(entry);
  function input(key: keyof CardioEntry, label: string) {
    const km = key === "distance";
    return (
      <Fill>
        <T muted size={14}>
          {label}
        </T>
        <TextInput
          accessibilityLabel={"Set " + index + " " + label.toLowerCase()}
          value={entry[key]}
          inputMode={km ? "decimal" : "numeric"}
          selectTextOnFocus
          editable={!set.done}
          maxLength={km ? 8 : key === "seconds" ? 2 : 4}
          placeholder={key === "seconds" ? "00" : "—"}
          placeholderTextColor={p.sub}
          onChangeText={(v) => {
            warn(false);
            update({
              cardio: { ...entry, [key]: km ? v.replace(",", ".") : v },
            });
          }}
          style={{
            minHeight: 50,
            marginTop: 6,
            textAlign: "center",
            fontSize: 20,
            fontWeight: "600",
            fontVariant: ["tabular-nums"],
            color: set.done ? p.green : p.ink,
            backgroundColor: set.done ? p.soft : p.bg,
            borderRadius: 10,
          }}
        />
      </Fill>
    );
  }
  return (
    <View style={{ gap: 12, padding: 4 }}>
      <T strong>Set {index}</T>
      {previous?.cardio && (
        <T muted size={14}>
          Last · {setText(previous)}
        </T>
      )}
      <Line>
        {input("distance", "Distance (km)")}
        {input("minutes", "Minutes")}
        {input("seconds", "Seconds")}
      </Line>
      {invalid ? (
        <T size={15} color={p.warn}>
          Enter distance or time. Use 0–59 for seconds.
        </T>
      ) : valid ? (
        <T size={15} strong color={p.green}>
          {cardioText(entry, true)}
        </T>
      ) : null}
      <Button
        title={set.done ? "Completed · Edit set" : "Complete set " + index}
        secondary={set.done}
        icon={set.done ? "checkmark-circle" : "checkmark"}
        onPress={() => {
          if (!set.done && !valid) return warn(true);
          update({ done: !set.done });
          feedback("selection");
        }}
      />
    </View>
  );
}
