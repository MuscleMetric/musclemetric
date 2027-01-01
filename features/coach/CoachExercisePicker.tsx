import { cardioExercise } from "./cardio";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { supabase } from "@/lib/supabase";
import { feedback, useReducedMotion } from "./feedback";
import { blankExercise, uid, type Exercise } from "./model";
import { useCoach } from "./store";
import {
  Button,
  Fill,
  Input,
  Line,
  ModalArea,
  Tabs,
  T,
  usePalette,
  type Icon,
} from "./ui";

type Entry = Exercise & { catalogueId: string };
type Props = {
  existing?: Exercise[];
  onClose: () => void;
  onAdd: (items: Exercise[]) => void | Promise<void>;
};

function trimmed(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

// The Personal picker includes private exercises, favourites and usage.
// Keep this projection at the RPC boundary and store Coach edits in its workspace.
async function loadPublic(): Promise<Entry[]> {
  const { data, error } = await supabase
    .rpc("get_exercise_picker_data", { p_include_private: false })
    .select("id,name,type,equipment,muscle_names");
  if (error || !Array.isArray(data)) throw Error("Catalogue unavailable");
  return data.flatMap((row) => {
    const name = trimmed(row?.name),
      catalogueId = trimmed(row?.id);
    if (!catalogueId || !name) return [];
    const muscles = Array.isArray(row.muscle_names)
      ? row.muscle_names.map(trimmed).filter(Boolean)
      : [];
    return [
      {
        ...blankExercise(),
        catalogueId,
        ...(trimmed(row.type).toLowerCase() === "cardio" ||
        cardioExercise({ name })
          ? { logging: "cardio" as const, sets: "1", reps: "" }
          : {}),
        name,
        equipment: trimmed(row.equipment),
        muscles,
      },
    ];
  });
}

function Tool({
  label,
  icon,
  active = false,
  disabled = false,
  onPress,
}: {
  label: string;
  icon: Icon;
  active?: boolean;
  disabled?: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        width: 44,
        minHeight: 44,
        alignItems: "center",
        justifyContent: "center",
        opacity: disabled ? 0.35 : pressed ? 0.6 : 1,
      })}
    >
      <Ionicons name={icon} size={22} color={active ? p.green : p.sub} />
    </Pressable>
  );
}
function Filter({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  const p = usePalette();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={onPress}
      style={({ pressed }) => ({
        justifyContent: "center",
        minHeight: 44,
        paddingHorizontal: 12,
        backgroundColor: active ? p.soft : p.panel,
        borderRadius: 12,
        opacity: pressed ? 0.6 : 1,
      })}
    >
      <T strong size={14} color={active ? p.green : p.ink}>
        {label}
      </T>
    </Pressable>
  );
}

export function CoachExercisePicker({ existing = [], onClose, onAdd }: Props) {
  const { w, save, busy } = useCoach(),
    p = usePalette(),
    reduced = useReducedMotion();
  const [catalogue, setCatalogue] = useState<Entry[]>([]);
  const [load, setLoad] = useState<"loading" | "ready" | "failed">("loading");
  const [retry, reload] = useState(0);
  const [query, search] = useState(""),
    [muscle, setMuscle] = useState(""),
    [equipment, setEquipment] = useState("");
  const [menu, showMenu] = useState<"muscle" | "equipment" | null>(null);
  const [cardioOnly, filterCardio] = useState(false);
  const [onlyFavourites, showFavourites] = useState(false);
  const [picked, select] = useState<Entry[]>([]);
  const [mode, show] = useState<"list" | "order" | "create">("list");
  const [kind, chooseKind] = useState("Strength");
  const [custom, edit] = useState({
    name: "",
    equipment: "",
    muscles: "",
    cues: "",
  });
  const [error, fail] = useState(""),
    [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const disabled = busy || saving;
  useEffect(() => {
    let current = true;
    setLoad("loading");
    loadPublic().then(
      (rows) => {
        if (current) {
          setCatalogue(rows);
          setLoad("ready");
        }
      },
      () => {
        if (current) setLoad("failed");
      },
    );
    return () => {
      current = false;
    };
  }, [retry]);
  const favourites = useMemo(
    () => new Set(w.coachFavourites),
    [w.coachFavourites],
  );
  const entries = useMemo(() => {
    const own = (w.coachExercises ?? []).filter(
      (x): x is Entry => !!x.catalogueId,
    );
    return [...own, ...catalogue].sort((a, b) => a.name.localeCompare(b.name));
  }, [w.coachExercises, catalogue]);
  const options = useMemo(
    () => ({
      muscle: [...new Set(entries.flatMap((e) => e.muscles ?? []))].sort(),
      equipment: [
        ...new Set(entries.map((e) => e.equipment || "").filter(Boolean)),
      ].sort(),
    }),
    [entries],
  );
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter(
      (e) =>
        (!cardioOnly || cardioExercise(e)) &&
        (!onlyFavourites || favourites.has(e.catalogueId)) &&
        (!muscle || e.muscles?.includes(muscle)) &&
        (!equipment || equipment === e.equipment) &&
        (!q ||
          [e.name, e.equipment, ...(e.muscles ?? [])]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    );
  }, [
    entries,
    query,
    cardioOnly,
    onlyFavourites,
    favourites,
    muscle,
    equipment,
  ]);
  const locked = new Set(existing.map((e) => e.catalogueId));
  const chosen = new Map(picked.map((e, i) => [e.catalogueId, i + 1]));
  const ordering = mode === "order",
    creating = mode === "create";
  function switchTo(m: typeof mode) {
    Keyboard.dismiss();
    showMenu(null);
    fail("");
    show(m);
  }
  function close() {
    if (lock.current || busy) return;
    if (mode === "list") onClose();
    else switchTo("list");
  }
  function reset() {
    search("");
    setMuscle("");
    setEquipment("");
    showFavourites(false);
    filterCardio(false);
    showMenu(null);
  }
  function toggle(item: Entry) {
    feedback("selection");
    fail("");
    select((old) =>
      old.some((e) => e.catalogueId === item.catalogueId)
        ? old.filter((e) => e.catalogueId !== item.catalogueId)
        : [...old, item],
    );
  }
  function move(index: number, delta: number) {
    const next = [...picked];
    next.splice(index + delta, 0, ...next.splice(index, 1));
    select(next);
    feedback("selection");
  }
  async function run(action: () => void | Promise<void>) {
    if (lock.current || busy) return;
    lock.current = true;
    setSaving(true);
    fail("");
    Keyboard.dismiss();
    try {
      await action();
    } catch (e) {
      fail(e instanceof Error ? e.message : "Couldn’t save. Try again.");
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }
  function favourite(id: string) {
    const next = new Set(favourites);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    void run(() => save({ ...w, coachFavourites: [...next] }));
  }
  function create() {
    const name = custom.name.trim();
    if (!name) return fail("Enter an exercise name.");
    if (entries.some((e) => e.name.toLowerCase() === name.toLowerCase()))
      return fail("This exercise name is already in the catalogue.");
    const item = {
      ...blankExercise(),
      catalogueId: "coach-" + uid(),
      ...(kind === "Cardio"
        ? { logging: "cardio" as const, sets: "1", reps: "" }
        : { logging: "strength" as const }),
      name,
      equipment: custom.equipment.trim(),
      muscles: [
        ...new Set(custom.muscles.split(",").map(trimmed).filter(Boolean)),
      ],
      cues: custom.cues.trim(),
    };
    void run(async () => {
      await save({ ...w, coachExercises: [item, ...(w.coachExercises ?? [])] });
      select((old) => [...old, item]);
      edit({ name: "", equipment: "", muscles: "", cues: "" });
      reset();
      switchTo("list");
    });
  }
  const filters = (
    <>
      <Input value={query} change={search} placeholder="Search exercises" />
      <ScrollView
        horizontal
        keyboardShouldPersistTaps="handled"
        showsHorizontalScrollIndicator={false}
        style={styles.rail}
        contentContainerStyle={styles.filters}
      >
        <Filter
          label="Favourites"
          active={onlyFavourites}
          onPress={() => {
            Keyboard.dismiss();
            showFavourites(!onlyFavourites);
            showMenu(null);
          }}
        />
        <Filter
          label="Cardio"
          active={cardioOnly}
          onPress={() => {
            Keyboard.dismiss();
            filterCardio(!cardioOnly);
            showMenu(null);
          }}
        />
        <Filter
          label={muscle || "Muscle"}
          active={!!muscle || menu === "muscle"}
          onPress={() => {
            Keyboard.dismiss();
            showMenu(menu === "muscle" ? null : "muscle");
          }}
        />
        <Filter
          label={equipment || "Equipment"}
          active={!!equipment || menu === "equipment"}
          onPress={() => {
            Keyboard.dismiss();
            showMenu(menu === "equipment" ? null : "equipment");
          }}
        />
      </ScrollView>
      {menu && (
        <ScrollView
          horizontal
          keyboardShouldPersistTaps="handled"
          style={styles.rail}
          contentContainerStyle={styles.filters}
        >
          {["", ...options[menu]].map((value) => (
            <Filter
              key={value}
              label={
                value || (menu === "muscle" ? "All muscles" : "All equipment")
              }
              active={value === (menu === "muscle" ? muscle : equipment)}
              onPress={() => {
                if (menu === "muscle") setMuscle(value);
                else setEquipment(value);
                showMenu(null);
              }}
            />
          ))}
        </ScrollView>
      )}
      {load === "loading" && (
        <ActivityIndicator
          accessibilityLabel="Loading exercises"
          color={p.green}
        />
      )}
      {load === "failed" && (
        <Line>
          <Fill>
            <T size={15} color={p.warn}>
              Couldn’t load public exercises.
            </T>
          </Fill>
          <Button
            secondary
            title="Retry"
            onPress={() => reload((n) => n + 1)}
          />
        </Line>
      )}
    </>
  );
  return (
    <Modal
      visible
      onRequestClose={close}
      animationType={reduced ? "none" : "slide"}
      presentationStyle="fullScreen"
    >
      <ModalArea>
        <KeyboardAvoidingView
          style={styles.body}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Line>
            <Tool
              icon={mode === "list" ? "close" : "chevron-back"}
              label={
                mode === "list"
                  ? "Close exercise picker"
                  : "Back to exercise selection"
              }
              onPress={close}
              disabled={disabled}
            />
            <Fill>
              <T strong size={21}>
                {creating
                  ? "New exercise"
                  : ordering
                    ? "Selection order"
                    : "Add exercises"}
              </T>
            </Fill>
            {saving && (
              <ActivityIndicator
                accessibilityLabel="Saving selection"
                color={p.green}
              />
            )}
            {mode === "list" && !saving && (
              <Pressable
                accessibilityRole="button"
                disabled={disabled}
                onPress={() => {
                  if (!custom.name) edit({ ...custom, name: query });
                  chooseKind(
                    cardioOnly || cardioExercise({ name: custom.name || query })
                      ? "Cardio"
                      : "Strength",
                  );
                  switchTo("create");
                }}
                style={styles.textButton}
              >
                <T strong color={p.green}>
                  Create
                </T>
              </Pressable>
            )}
          </Line>
          {creating ? (
            <ScrollView
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ gap: 12 }}
            >
              <T muted size={15}>
                Save this exercise in Coach and select it for this workout.
              </T>
              <Input
                placeholder="Exercise name"
                value={custom.name}
                change={(name) => edit({ ...custom, name })}
              />
              <Tabs
                items={["Strength", "Cardio"]}
                value={kind}
                select={chooseKind}
              />
              <Input
                placeholder="Equipment (optional)"
                value={custom.equipment}
                change={(equipment) => edit({ ...custom, equipment })}
              />
              <Input
                placeholder="Muscles, separated by commas"
                value={custom.muscles}
                change={(muscles) => edit({ ...custom, muscles })}
              />
              <Input
                placeholder="Coaching cues (optional)"
                multi
                value={custom.cues}
                change={(cues) => edit({ ...custom, cues })}
              />
            </ScrollView>
          ) : (
            <>
              {ordering ? (
                <T muted size={14}>
                  Use the arrows to reorder. Tap an exercise to remove it from
                  the selection.
                </T>
              ) : (
                filters
              )}
              <FlatList
                key={mode}
                data={ordering ? picked : rows}
                keyExtractor={(item) => item.catalogueId}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
                ListEmptyComponent={
                  load === "ready" || ordering ? (
                    <View style={{ gap: 12, paddingVertical: 20 }}>
                      <T muted>
                        {ordering
                          ? "Choose exercises to arrange them."
                          : onlyFavourites && !favourites.size
                            ? "Star an exercise to save it here."
                            : "No matching exercises."}
                      </T>
                      <Button
                        title={ordering ? "Browse exercises" : "Clear filters"}
                        secondary
                        onPress={() => (ordering ? switchTo("list") : reset())}
                      />
                    </View>
                  ) : null
                }
                renderItem={({ item, index }) => {
                  const id = item.catalogueId,
                    added = locked.has(id),
                    order = chosen.get(id),
                    fav = favourites.has(id);
                  const detail = [
                    cardioExercise(item) && "Cardio",
                    item.equipment,
                    ...(item.muscles ?? []),
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <View style={[styles.row, { borderColor: p.line }]}>
                      <Pressable
                        accessibilityRole="checkbox"
                        accessibilityState={{
                          checked: added || !!order,
                          disabled: added || disabled,
                        }}
                        accessibilityLabel={[
                          item.name,
                          added ? "Already added" : detail,
                          order ? "Selection " + order : "",
                        ]
                          .filter(Boolean)
                          .join(", ")}
                        disabled={added || disabled}
                        onPress={() => toggle(item)}
                        style={({ pressed }) => [
                          styles.pick,
                          { opacity: added ? 0.6 : pressed ? 0.7 : 1 },
                        ]}
                      >
                        <View
                          style={[
                            styles.number,
                            {
                              borderColor: order ? p.green : p.sub,
                              backgroundColor: order ? p.green : p.panel,
                            },
                          ]}
                        >
                          {order ? (
                            <T strong size={14} color={p.button}>
                              {order}
                            </T>
                          ) : added ? (
                            <Ionicons
                              name="checkmark"
                              color={p.sub}
                              size={16}
                            />
                          ) : null}
                        </View>
                        <Fill>
                          <T strong size={16}>
                            {item.name}
                          </T>
                          {added || detail ? (
                            <T muted size={13}>
                              {added ? "Already added" : detail}
                            </T>
                          ) : null}
                        </Fill>
                      </Pressable>
                      {ordering ? (
                        <>
                          <Tool
                            label={"Move " + item.name + " up"}
                            icon="chevron-up"
                            disabled={disabled || !index}
                            onPress={() => move(index, -1)}
                          />
                          <Tool
                            label={"Move " + item.name + " down"}
                            icon="chevron-down"
                            disabled={disabled || index === picked.length - 1}
                            onPress={() => move(index, 1)}
                          />
                        </>
                      ) : (
                        <Tool
                          label={
                            (fav ? "Unfavourite " : "Favourite ") + item.name
                          }
                          icon={fav ? "star" : "star-outline"}
                          active={fav}
                          disabled={disabled}
                          onPress={() => favourite(id)}
                        />
                      )}
                    </View>
                  );
                }}
              />
            </>
          )}
          {!!error && (
            <View accessibilityRole="alert">
              <T color={p.warn} size={15}>
                {error}
              </T>
            </View>
          )}
          {creating ? (
            <Button
              title="Save and select"
              onPress={create}
              disabled={disabled}
            />
          ) : (
            <Line>
              <Fill>
                <Pressable
                  accessibilityRole="button"
                  disabled={disabled || (!picked.length && !ordering)}
                  style={styles.textButton}
                  onPress={() => switchTo(ordering ? "list" : "order")}
                >
                  <T strong color={picked.length || ordering ? p.green : p.sub}>
                    {ordering
                      ? "Browse exercises"
                      : picked.length
                        ? "Review order"
                        : "None selected"}
                  </T>
                </Pressable>
              </Fill>
              <Button
                title={"Add (" + picked.length + ")"}
                disabled={disabled || !picked.length}
                onPress={() => void run(() => onAdd(picked))}
              />
            </Line>
          )}
        </KeyboardAvoidingView>
      </ModalArea>
    </Modal>
  );
}
const styles = StyleSheet.create({
  body: { flex: 1, paddingHorizontal: 16, gap: 10, paddingBottom: 8 },
  rail: { flexGrow: 0, flexShrink: 0 },
  filters: { gap: 6 },
  textButton: { minHeight: 44, justifyContent: "center" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pick: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    flex: 1,
    paddingVertical: 14,
    minHeight: 58,
  },
  number: {
    borderRadius: 16,
    minWidth: 28,
    minHeight: 28,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
});
