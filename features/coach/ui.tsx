import React, { ReactNode, useState } from "react";
import {
  View,
  Text,
  Pressable,
  ScrollView,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  AccessibilityInfo,
  useWindowDimensions,
  StyleSheet,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import DateTimePicker from "@react-native-community/datetimepicker";
import { useAppTheme } from "@/lib/useAppTheme";
import { layout, typography } from "@/ui/tokens/theme";
import { useReducedMotion } from "./feedback";
import type { templateDraft } from "./templateDraft";
import { date } from "./model";
export function usePalette() {
  return useAppTheme().scheme === "dark"
    ? {
        bg: "#0E1512",
        pitch: "#133E30",
        panel: "#14201C",
        ink: "#F0F8F4",
        sub: "#A3B9B0",
        line: "#293B34",
        green: "#66EBA8",
        soft: "#193B2D",
        warn: "#FFBD79",
        button: "#083522",
      }
    : {
        bg: "#F3F6F4",
        pitch: "#084731",
        panel: "#FFFFFF",
        ink: "#112B21",
        sub: "#536B60",
        line: "#DFE9E2",
        green: "#006E43",
        soft: "#DCF5E6",
        warn: "#9C4A16",
        button: "#FFFFFF",
      };
}
// Full-screen native modals have their own window and safe-area insets.
export function ModalArea({ children }: { children: ReactNode }) {
  const p = usePalette();
  return (
    <SafeAreaProvider style={{ backgroundColor: p.bg }}>
      <SafeAreaView style={{ flex: 1 }}>{children}</SafeAreaView>
    </SafeAreaProvider>
  );
}

export type Icon = React.ComponentProps<typeof Ionicons>["name"];
export function T({
  children,
  size = 17,
  strong = false,
  color,
  muted = false,
}: {
  children: ReactNode;
  size?: number;
  strong?: boolean;
  color?: string;
  muted?: boolean;
}) {
  const p = usePalette();
  return (
    <Text
      style={{
        fontSize: size,
        fontWeight: strong ? (size >= 22 ? "700" : "600") : "400",
        flexShrink: 1,
        color: color ?? (muted ? p.sub : p.ink),
        letterSpacing: size > 22 ? -0.8 : 0,
        lineHeight: Math.round(size * 1.32),
        fontVariant: ["tabular-nums"],
      }}
    >
      {children}
    </Text>
  );
}
export function Line({
  children,
  wrap = false,
}: {
  children: ReactNode;
  wrap?: boolean;
}) {
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 10,
        flexWrap: wrap ? "wrap" : "nowrap",
      }}
    >
      {children}
    </View>
  );
}
export function PageTitle({
  title,
  onBack,
  children,
}: {
  title: string;
  onBack?: () => void;
  children?: ReactNode;
}) {
  const p = usePalette();
  return (
    <View
      style={{
        minHeight: 56,
        paddingHorizontal: layout.space.lg,
        flexDirection: "row",
        alignItems: "center",
        flexWrap: "wrap",
        columnGap: 10,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderColor: p.line,
      }}
    >
      <View
        style={{
          flexDirection: "row",
          alignItems: "center",
          flexGrow: 1,
          maxWidth: "100%",
        }}
      >
        {onBack && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={onBack}
            style={({ pressed }) => ({
              height: 44,
              width: 44,
              marginLeft: -12,
              alignItems: "center",
              justifyContent: "center",
              opacity: pressed ? 0.5 : 1,
            })}
          >
            <Ionicons color={p.ink} name="chevron-back" size={24} />
          </Pressable>
        )}
        <Text
          accessibilityRole="header"
          style={{
            color: p.ink,
            fontSize: typography.size.h2,
            lineHeight: typography.lineHeight.h2,
            fontFamily: typography.fontFamily.semibold,
            flexShrink: 1,
          }}
        >
          {title}
        </Text>
      </View>
      <View
        style={{
          marginLeft: "auto",
          flexDirection: "row",
          alignItems: "center",
          flexWrap: "wrap",
          justifyContent: "flex-end",
          gap: 8,
          maxWidth: "100%",
        }}
      >
        {children}
      </View>
    </View>
  );
}
export function Fill({ children }: { children: ReactNode }) {
  return <View style={{ flex: 1, gap: 3 }}>{children}</View>;
}
export function Card({ children }: { children: ReactNode }) {
  const p = usePalette();
  const list = React.Children.toArray(children);
  const rows =
    list.length > 1 &&
    list.every((child) => React.isValidElement(child) && child.type === Row);
  return (
    <View
      style={{
        backgroundColor: p.panel,
        borderRadius: 16,
        paddingHorizontal: 16,
        paddingVertical: rows ? 4 : 14,
        gap: rows ? 0 : 12,
        borderColor: p.line,
        borderWidth: StyleSheet.hairlineWidth,
      }}
    >
      {rows
        ? list.map((child, i) => (
            <View
              key={(child as React.ReactElement).key ?? i}
              style={{
                paddingVertical: 6,
                borderTopWidth: i ? StyleSheet.hairlineWidth : 0,
                borderColor: p.line,
              }}
            >
              {child}
            </View>
          ))
        : children}
    </View>
  );
}
export function Heading({
  title,
  action,
  onPress,
}: {
  title: string;
  action?: string;
  onPress?: () => void;
}) {
  const p = usePalette();
  return (
    <View style={{ marginTop: 10 }}>
      <Line>
        <Fill>
          <T strong size={19}>
            {title}
          </T>
        </Fill>
        {action && (
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            style={({ pressed }) => ({
              minHeight: 32,
              maxWidth: "52%",
              justifyContent: "center",
              opacity: pressed ? 0.5 : 1,
            })}
            onPress={onPress}
          >
            <T size={14} strong color={p.green}>
              {action}
            </T>
          </Pressable>
        )}
      </Line>
    </View>
  );
}
export function Button({
  title,
  onPress,
  icon,
  secondary = false,
  disabled = false,
}: {
  title: string;
  onPress: () => void;
  icon?: Icon;
  secondary?: boolean;
  disabled?: boolean;
}) {
  const p = usePalette(),
    color = secondary ? p.green : p.button;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        flexShrink: 1,
        paddingHorizontal: 14,
        paddingVertical: 10,
        borderRadius: 14,
        flexDirection: "row",
        justifyContent: "center",
        alignItems: "center",
        gap: 7,
        opacity: disabled ? 0.48 : pressed ? 0.7 : 1,
        backgroundColor: secondary ? p.soft : p.green,
      })}
    >
      {icon && <Ionicons name={icon} size={18} color={color} />}
      <T size={16} color={color} strong>
        {title}
      </T>
    </Pressable>
  );
}
const tones = [
  { bg: "#D6EEE5", ink: "#145E44" },
  { bg: "#DCE8FF", ink: "#254D90" },
  { bg: "#FFE0D2", ink: "#8F4223" },
  { bg: "#E8DFFF", ink: "#633795" },
  { bg: "#FFE6B3", ink: "#704800" },
  { bg: "#FCDDE5", ink: "#89314E" },
];

export function clientTint(name: string) {
  const hash = Array.from(name.trim().toLowerCase()).reduce(
    (n, c) => (n * 31 + c.charCodeAt(0)) >>> 0,
    0,
  );
  return tones[hash % tones.length];
}

export function Initials({ name, size = 40 }: { name: string; size?: number }) {
  const { bg, ink } = clientTint(name);
  const words = name.trim().split(/\s+/);
  const letters = (
    words.length > 1 ? [words[0], words[words.length - 1]] : words
  )
    .map((w) => Array.from(w)[0])
    .join("")
    .toUpperCase();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: bg,
      }}
    >
      <Text
        maxFontSizeMultiplier={1.25}
        style={{ fontSize: size * 0.36, fontWeight: "600", color: ink }}
      >
        {letters}
      </Text>
    </View>
  );
}

export function Row({
  title,
  sub,
  icon,
  avatar,
  right,
  onPress,
  warn,
}: {
  title: string;
  sub?: string;
  icon?: Icon;
  avatar?: boolean;
  right?: string;
  onPress?: () => void;
  warn?: boolean;
}) {
  const p = usePalette(),
    large = useWindowDimensions().fontScale > 1.25;
  return (
    <Pressable
      disabled={!onPress}
      accessibilityRole={onPress ? "button" : undefined}
      onPress={onPress}
      style={({ pressed }) => ({
        opacity: pressed ? 0.65 : 1,
        paddingVertical: 5,
        minHeight: 48,
        justifyContent: "center",
      })}
    >
      <Line>
        {!large && avatar && <Initials name={title} />}
        {!large && !avatar && icon && (
          <View
            style={{
              width: 42,
              height: 42,
              borderRadius: 13,
              alignItems: "center",
              justifyContent: "center",
              backgroundColor: p.soft,
            }}
          >
            <Ionicons name={icon} color={p.green} size={21} />
          </View>
        )}
        <Fill>
          <T strong>{title}</T>
          {!!sub && (
            <T size={14} color={warn ? p.warn : p.sub}>
              {sub}
            </T>
          )}
          {large && !!right && (
            <T size={14} strong color={p.green}>
              {right}
            </T>
          )}
        </Fill>
        {!large && !!right && (
          <T size={13} strong color={p.green}>
            {right}
          </T>
        )}
        {onPress && <Ionicons name="chevron-forward" size={16} color={p.sub} />}
      </Line>
    </Pressable>
  );
}
export function Tabs({
  items,
  value,
  select,
}: {
  items: string[];
  value: string;
  select: (s: string) => void;
}) {
  const p = usePalette();
  const rail = React.useRef<ScrollView>(null);
  const positions = React.useRef<Record<string, number>>({});
  const reveal = React.useCallback(() => {
    const x = positions.current[value];
    if (x !== undefined)
      rail.current?.scrollTo({ x: Math.max(0, x - 16), animated: false });
  }, [value]);
  React.useEffect(reveal, [reveal]);
  return (
    <ScrollView
      ref={rail}
      horizontal
      showsHorizontalScrollIndicator={false}
      style={{ flexGrow: 0 }}
      contentContainerStyle={{ gap: 7 }}
      keyboardShouldPersistTaps="handled"
    >
      {items.map((s) => (
        <Pressable
          key={s}
          onLayout={(e) => {
            positions.current[s] = e.nativeEvent.layout.x;
            if (s === value) reveal();
          }}
          accessibilityRole="button"
          accessibilityState={{ selected: s === value }}
          onPress={() => select(s)}
          style={{
            backgroundColor: value === s ? p.green : p.panel,
            borderRadius: 12,
            minHeight: 44,
            justifyContent: "center",
            paddingVertical: 10,
            paddingHorizontal: 14,
            borderWidth: 1,
            borderColor: value === s ? p.green : p.line,
          }}
        >
          <T size={14} color={value === s ? p.button : p.sub} strong>
            {s}
          </T>
        </Pressable>
      ))}
    </ScrollView>
  );
}
export function Input({
  value,
  change,
  placeholder,
  multi,
  number,
}: {
  value: string;
  change: (s: string) => void;
  placeholder: string;
  multi?: boolean;
  number?: boolean;
}) {
  const p = usePalette();
  return (
    <TextInput
      accessibilityLabel={placeholder}
      placeholder={placeholder}
      selectionColor={p.green}
      placeholderTextColor={p.sub}
      value={value}
      onChangeText={change}
      multiline={multi}
      inputMode={number ? "decimal" : "text"}
      style={{
        borderWidth: 1,
        borderColor: p.line,
        backgroundColor: p.panel,
        borderRadius: 13,
        color: p.ink,
        fontSize: 16,
        padding: 13,
        minHeight: multi ? 88 : 48,
        textAlignVertical: multi ? "top" : "center",
      }}
    />
  );
}
export type Field = {
  key: string;
  label: string;
  value?: string;
  choices?: string[];
  kind?: "date" | "time" | "multi" | "number";
  optional?: boolean;
  show?: (v: Values) => boolean;
  resetOn?: string[];
};
export type Values = Record<string, string>;
export type Dialog = {
  templateKey?: string;
  draft?: ReturnType<typeof templateDraft>;
  title: string;
  fields: Field[];
  submit?: string | ((v: Values) => string);
  preview?: (v: Values) => ReactNode;
  save: (v: Values) => Promise<void>;
  hint?: string;
};
function DateField({
  time,
  change,
  clock,
}: {
  time: number;
  change: (s: string) => void;
  clock: boolean;
}) {
  const [mode, set] = useState<"date" | "time">();
  return (
    <>
      <Line wrap>
        <Button
          secondary
          title={date(time, clock)}
          icon="calendar-outline"
          onPress={() => set(mode === "date" ? undefined : "date")}
        />
        {clock && (
          <Button
            title="Time"
            secondary
            onPress={() => set(mode === "time" ? undefined : "time")}
          />
        )}
      </Line>
      {mode && (
        <DateTimePicker
          key={mode}
          mode={mode}
          display={Platform.OS === "ios" ? "spinner" : "default"}
          value={new Date(time)}
          onChange={(_, d) => {
            if (Platform.OS !== "ios") set(undefined);
            if (d) change(String(d.getTime()));
          }}
        />
      )}
    </>
  );
}
function Choices({
  items,
  value,
  select,
}: {
  items: string[];
  value: string;
  select: (choice: string) => void;
}) {
  const [expanded, toggle] = useState(false),
    [query, search] = useState("");
  if (items.join("").length < 32 && items.length <= 3)
    return <Tabs items={items} value={value} select={select} />;
  const matches = items.filter((item) =>
    item.toLowerCase().includes(query.toLowerCase().trim()),
  );
  return (
    <Card>
      <Row
        title={value || "Choose an option"}
        icon={expanded ? "chevron-up" : "chevron-down"}
        onPress={() => toggle(!expanded)}
      />
      {expanded && (
        <>
          {items.length > 6 && (
            <Input value={query} placeholder="Find an option" change={search} />
          )}
          {matches.map((item) => (
            <Row
              key={item}
              title={item}
              right={value === item ? "Selected" : undefined}
              onPress={() => {
                select(item);
                toggle(false);
                search("");
              }}
            />
          ))}
          {!matches.length && <T muted>No matching options.</T>}
        </>
      )}
    </Card>
  );
}
export function Form({
  dialog: d,
  close,
}: {
  dialog: Dialog;
  close: () => void;
}) {
  const p = usePalette(),
    [v, set] = useState<Values>(() =>
      Object.fromEntries(
        d.fields.map((f) => [f.key, f.value ?? f.choices?.[0] ?? ""]),
      ),
    ),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  const reduced = useReducedMotion();
  const dirty = React.useRef(false),
    saving = React.useRef(false);
  const scroll = React.useRef<ScrollView>(null),
    offsets = React.useRef<Record<string, number>>({});
  const [draftNotice, notice] = useState("");
  React.useEffect(() => {
    if (!d.draft) return;
    let active = true;
    d.draft
      .read(d.fields)
      .then((values) => {
        if (values && active && !dirty.current && !saving.current) {
          dirty.current = true;
          set(values);
          notice("Restored your unfinished template on this phone.");
        }
      })
      .catch(() => {
        if (active) notice("Couldn’t load the local draft.");
      });
    return () => {
      active = false;
    };
  }, [d]);
  const finish = () => {
    if (dirty.current) void d.draft?.clear().catch(() => {});
    close();
  };
  const cancel = () => {
    if (saving.current) return;
    if (!dirty.current) return close();
    Alert.alert("Discard your changes?", "Your edits haven’t been saved.", [
      { text: "Keep editing", style: "cancel" },
      { text: "Discard changes", style: "destructive", onPress: finish },
    ]);
  };
  const visible = d.fields.filter((f) => !f.show || f.show(v));
  async function submit() {
    if (saving.current) return;
    saving.current = true;
    wait(true);
    fail("");
    try {
      for (const f of visible) {
        if (!v[f.key].trim() && !f.optional) {
          scroll.current?.scrollTo({
            y: Math.max(0, (offsets.current[f.key] ?? 0) - 12),
          });
          throw Error("Please complete “" + f.label + "”.");
        }
        if (
          f.kind === "number" &&
          v[f.key] &&
          !Number.isFinite(Number(v[f.key]))
        )
          throw Error("Enter a number for " + f.label + ".");
      }
      await d.save(
        Object.fromEntries(Object.entries(v).map(([k, s]) => [k, s.trim()])),
      );
      finish();
    } catch (e) {
      const message =
        e instanceof Error ? e.message : "Could not save. Please retry.";
      fail(message);
      AccessibilityInfo.announceForAccessibility?.(message);
    } finally {
      saving.current = false;
      wait(false);
    }
  }
  return (
    <Modal
      presentationStyle="fullScreen"
      animationType={reduced ? "none" : "slide"}
      onRequestClose={cancel}
    >
      <ModalArea>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          <View style={{ padding: 18 }}>
            <Line>
              <Fill>
                <T strong size={22}>
                  {d.title}
                </T>
              </Fill>
              <Button
                secondary
                title="Cancel"
                disabled={busy}
                onPress={cancel}
              />
            </Line>
          </View>
          <ScrollView
            ref={scroll}
            keyboardDismissMode={
              Platform.OS === "ios" ? "interactive" : "on-drag"
            }
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 18, gap: 18 }}
          >
            {!!draftNotice && (
              <T muted size={14}>
                {draftNotice}
              </T>
            )}
            {d.hint && <T muted>{d.hint}</T>}
            {visible.map((f) => {
              const change = (s: string) => {
                dirty.current = true;
                fail("");
                set((prev) => {
                  const next = { ...prev, [f.key]: s };
                  for (const other of d.fields)
                    if (other.resetOn?.includes(f.key)) next[other.key] = "";
                  return next;
                });
                void d.draft
                  ?.write({ ...v, [f.key]: s })
                  .catch(() =>
                    notice(
                      "Can’t save a local draft. Keep this form open until saved.",
                    ),
                  );
              };
              return (
                <View
                  key={f.key}
                  onLayout={(e) => {
                    offsets.current[f.key] = e.nativeEvent.layout.y;
                  }}
                  style={{ gap: 7 }}
                >
                  <T size={14} strong>
                    {f.label}
                    {f.optional ? " · optional" : ""}
                  </T>
                  {f.choices ? (
                    <Choices
                      items={f.choices}
                      value={v[f.key]}
                      select={change}
                    />
                  ) : f.kind === "date" || f.kind === "time" ? (
                    <DateField
                      time={+v[f.key]}
                      change={change}
                      clock={f.kind === "time"}
                    />
                  ) : (
                    <Input
                      value={v[f.key]}
                      placeholder={f.label}
                      change={change}
                      multi={f.kind === "multi"}
                      number={f.kind === "number"}
                    />
                  )}
                </View>
              );
            })}
            {d.preview?.(v)}
          </ScrollView>
          <View style={{ padding: 16, gap: 10 }}>
            {!!error && <T color={p.warn}>{error}</T>}
            {busy ? (
              <ActivityIndicator color={p.green} />
            ) : (
              <Button
                title={
                  typeof d.submit === "function"
                    ? d.submit(v)
                    : (d.submit ?? "Save changes")
                }
                onPress={submit}
              />
            )}
          </View>
        </KeyboardAvoidingView>
      </ModalArea>
    </Modal>
  );
}
