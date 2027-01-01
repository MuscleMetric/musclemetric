import React, { useState, useRef, useEffect } from "react";
import {
  View,
  ScrollView,
  Pressable,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  BackHandler,
  Animated,
  Easing,
  PanResponder,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { templateDraft } from "./templateDraft";
import { feedback, useReducedMotion } from "./feedback";
import { useAuth } from "@/lib/authContext";
import {
  Context,
  Page,
  Snapshot,
  loadWorkspace,
  persist,
  Store,
} from "./store";
import {
  Dialog,
  Form,
  Button,
  T,
  Line,
  Fill,
  PageTitle,
  usePalette,
  Icon,
} from "./ui";
import { Today, Insights } from "./Today";
import { Clock, Live } from "./Live";
import { useCoachActivity } from "./useCoachActivity";
import { useDraft } from "./liveDraft";
import { validateWorkspace } from "./validate";
import { alreadySaved, checkDraft, startDraft } from "./liveModel";
import { loadLiveDraftForUser } from "@/app/features/workouts/live/persist/local";
import { isLiveDraftCompleted } from "@/lib/workoutSaveIdentity";
import { ModeSwitch } from "./ModeSwitch";
import { AddClient, Clients, Detail, Intake, CheckIn } from "./Clients";
import { History } from "./History";
import { AddBooking, Calendar, Booking } from "./Calendar";
import { Library, Programme, Workout, FormBuilder } from "./Library";
const screens = {
  Insights,
  Today,
  Clients,
  Calendar,
  Library,
  Client: Detail,
  Workout,
  History,
  Booking,
  Programme,
  Form: FormBuilder,
  "Check-in": CheckIn,
  Intake,
};
const nav = [
  ["Today", "sunny-outline"],
  ["Clients", "people-outline"],
  ["Calendar", "calendar-outline"],
  ["Library", "layers-outline"],
  ["Insights", "stats-chart-outline"],
] as const;
export default function Coach() {
  const { session } = useAuth();
  return session?.user.id ? (
    <Workspace key={session.user.id} id={session.user.id} />
  ) : null;
}
function Workspace({ id }: { id: string }) {
  const router = useRouter(),
    p = usePalette();
  const [snapshot, set] = useState<Snapshot>(),
    [error, fail] = useState(""),
    [attempt, retry] = useState(0),
    [dialog, edit] = useState<Dialog>(),
    [busy, wait] = useState(false),
    lock = useRef(false);
  const {
    draft,
    status,
    change,
    latest,
    retry: retryDraft,
  } = useDraft(id, snapshot?.workspace);
  useCoachActivity(
    id,
    draft,
    snapshot?.workspace.clients.find((c) => c.id === draft?.client),
    status === "ready" || status === "unsaved",
  );
  const [logging, showLive] = useState(false);
  const starting = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const [stack, go] = useState<Page[]>([{ screen: "Today" }]),
    page = stack[stack.length - 1];
  const scroll = useRef<ScrollView>(null);
  const savedTabs = useRef(new Map<string, Page[]>());
  const reduced = useReducedMotion(),
    transition = useRef(new Animated.Value(1)).current;
  const routeKey = [
    stack.length,
    page.screen,
    page.client,
    page.id,
    page.preview,
  ].join("/");
  useEffect(() => {
    if (reduced) return;
    if (stack.length === 1) {
      transition.setValue(1);
      return;
    }
    transition.setValue(0);
    const animation = Animated.timing(transition, {
      toValue: 1,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [routeKey, stack.length, transition, reduced]);
  function changeTab(screen: Page["screen"]) {
    if (lock.current) return;
    const current = stack[0].screen;
    if (current === screen && stack.length === 1)
      scroll.current?.scrollTo({ y: 0, animated: !reduced });
    savedTabs.current.set(current, stack);
    feedback("selection");
    go(
      current === screen
        ? [{ screen }]
        : (savedTabs.current.get(screen) ?? [{ screen }]),
    );
  }
  const leave = () =>
    lock.current
      ? undefined
      : router.canGoBack()
        ? router.back()
        : router.replace("/(tabs)");
  function exit() {
    if (lock.current) return;
    const pending = latest.current;
    if (!draft || !pending) {
      leave();
      return;
    }
    void pending.then(
      () => {
        if (mounted.current && latest.current === pending) leave();
      },
      () =>
        Alert.alert(
          "Draft not saved",
          "Keep Coach open and retry before switching to Personal.",
          [
            { text: "Stay here", style: "cancel" },
            { text: "Retry", onPress: () => change(draft) },
          ],
        ),
    );
  }
  const back = () => {
    // Only the explicit Personal action can leave a loaded workspace.
    if (lock.current) return;
    if (logging) {
      showLive(false);
      return;
    }
    if (stack.length === 1) return;
    go((s) => (s.length > 1 ? s.slice(0, -1) : s));
  };
  const gesture = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      Platform.OS === "ios" &&
      (logging || stack.length > 1) &&
      g.x0 < 24 &&
      g.dx > 8 &&
      g.dx > Math.abs(g.dy) * 2,
    onPanResponderRelease: (_, g) => {
      if (g.dx > 68 || (g.dx > 25 && g.vx > 0.55)) back();
    },
  });
  useEffect(() => {
    let active = true;
    loadWorkspace(id)
      .then((value) => {
        if (active) {
          if (value) set(value);
          else router.replace("/(tabs)");
        }
      })
      .catch((e) => {
        if (active) fail(e.message);
      });
    return () => {
      active = false;
    };
  }, [id, attempt, router]);
  useEffect(() => {
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (!busy) back();
      return true;
    });
    return () => sub.remove();
  });
  if (!snapshot)
    return (
      <SafeAreaView
        style={{
          flex: 1,
          backgroundColor: p.bg,
          justifyContent: "center",
          padding: 24,
          gap: 16,
        }}
      >
        {error ? (
          <>
            <T>{error}</T>
            <Button
              title="Retry"
              onPress={() => {
                fail("");
                retry((n) => n + 1);
              }}
            />
          </>
        ) : (
          <ActivityIndicator color={p.green} />
        )}
        <Button secondary title="Back to Personal" onPress={exit} />
      </SafeAreaView>
    );
  const w = snapshot.workspace;
  function resume() {
    if (draft)
      void begin({
        screen: "Live",
        client: draft.client,
        id: draft.slotId,
        assignment: draft.assignment,
      });
  }
  async function begin(next: Page) {
    if (lock.current || starting.current) return;
    if (status === "loading" || status === "error" || status === "invalid") {
      Alert.alert(
        "Checking your session",
        "Wait for draft recovery or retry from the bar below.",
      );
      return;
    }
    if (draft) {
      if (!(
        draft.client === next.client &&
        draft.slotId === next.id &&
        (draft.slotId || draft.assignment === next.assignment)
      )) {
        Alert.alert(
          "Session already in progress",
          "Finish or discard the current session before starting another.",
          [
            { text: "Cancel", style: "cancel" },
            { text: "Resume", onPress: resume },
          ],
        );
        return;
      }
    }
    starting.current = true;
    try {
      if (next.client === "self") {
        const own = await loadLiveDraftForUser(id);
        if (own && !(await isLiveDraftCompleted(own, id))) {
          if (mounted.current)
            Alert.alert(
              "Personal workout in progress",
              "Resume your workout in Personal before coaching yourself.",
              [
                { text: "Stay in Coach" },
                { text: "Return to Personal", onPress: exit },
              ],
            );
          return;
        }
      }
      if (!mounted.current) return;
      if (!draft) change(startDraft(w, next));
      showLive(true);
      feedback("selection");
    } catch (e) {
      if (mounted.current)
        Alert.alert(
          "Couldn’t start",
          e instanceof Error ? e.message : "Please try again.",
        );
    } finally {
      starting.current = false;
    }
  }
  const save: Store["save"] = async (next) => {
    if (lock.current) throw Error("Still saving. Please try again.");
    if (draft && !alreadySaved(next, draft)) {
      try {
        checkDraft(next, draft);
      } catch {
        throw Error(
          "Finish or discard the live session before changing its client, appointment or workout.",
        );
      }
    }
    try {
      validateWorkspace(next);
    } catch {
      throw Error(
        "This change would leave your Coach data incomplete, so it wasn’t saved.",
      );
    }
    lock.current = true;
    wait(true);
    try {
      const saved = await persist(id, snapshot.revision, next);
      // Retire any outstanding intake, review or training routes on every tab
      // only after the archive and its cancellations have committed.
      const former = new Set(
        next.clients.filter((c) => c.status === "Former").map((c) => c.id),
      );
      const removed = w.clients.find(
        (c) => c.status !== "Former" && former.has(c.id),
      );
      if (removed) {
        const unwind = (pages: Page[]) => {
          const index = pages.findIndex((item) => item.client === removed.id);
          return index > 0 ? pages.slice(0, index) : pages;
        };
        for (const [tab, pages] of savedTabs.current)
          savedTabs.current.set(tab, unwind(pages));
        go(unwind);
      }
      set(saved);
      feedback("saved");
    } finally {
      lock.current = false;
      wait(false);
    }
  };
  const store: Store = {
    ownerId: id,
    liveSlotId: draft?.slotId,
    w,
    page,
    busy,
    save,
    edit: (dialog) => {
      if (!lock.current)
        edit(
          dialog.templateKey
            ? {
                ...dialog,
                draft: templateDraft(id, snapshot.revision, dialog.templateKey),
              }
            : dialog,
        );
    },
    remember: (values) =>
      go((s) => [...s.slice(0, -1), { ...s[s.length - 1], ...values }]),
    open: (next) => {
      return next.screen === "Live"
        ? void begin(next)
        : go((s) => {
            if (lock.current) return s;
            const top = s[s.length - 1];
            if (
              top.screen === next.screen &&
              top.id === next.id &&
              top.client === next.client &&
              top.preview === next.preview &&
              top.assignment === next.assignment
            )
              return s;
            if (page.screen === "Intake" && page.client === next.client) {
              const previous = s[s.length - 2];
              if (
                previous?.screen === next.screen &&
                previous.client === next.client
              )
                return s.slice(0, -1);
              return [...s.slice(0, -1), next];
            }
            return [...s, next];
          });
    },
    back,
    update: (c) =>
      save({ ...w, clients: w.clients.map((a) => (a.id === c.id ? c : a)) }),
    run: (promise, after) =>
      void promise
        .then(after)
        .catch((e) => Alert.alert("Couldn’t save", e.message)),
  };
  if (logging && draft)
    return (
      <Context.Provider value={store}>
        <SafeAreaView
          edges={["top"]}
          style={{ flex: 1, backgroundColor: p.bg }}
          {...gesture.panHandlers}
        >
          <Live
            draft={draft}
            change={change}
            unsaved={status === "unsaved"}
            close={(sessionId) => {
              if (lock.current) return;
              showLive(false);
              if (sessionId)
                store.open({
                  screen: "Workout",
                  client: draft.client,
                  id: sessionId,
                });
            }}
          />
        </SafeAreaView>
      </Context.Provider>
    );
  const Screen = page.screen === "Live" ? Today : screens[page.screen];
  return (
    <Context.Provider value={store}>
      <SafeAreaView
        edges={["top", "left", "right"]}
        {...gesture.panHandlers}
        style={{ flex: 1, backgroundColor: p.bg }}
      >
        <PageTitle
          title={
            page.preview
              ? "Client preview"
              : page.screen === "Client"
                ? "Client profile"
                : page.screen === "Booking"
                  ? "Appointment"
                  : page.screen
          }
          onBack={stack.length > 1 ? back : undefined}
        >
          {busy && <ActivityIndicator color={p.green} />}
          {stack.length === 1 && page.screen === "Today" && (
            <ModeSwitch
              label="Personal mode"
              color={p.green}
              background={p.soft}
              onPress={exit}
              disabled={busy}
            />
          )}
          {page.screen === "Clients" && <AddClient />}
          {page.screen === "Calendar" && <AddBooking />}
        </PageTitle>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Animated.View
            style={{
              flex: 1,
              opacity: reduced
                ? 1
                : transition.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.7, 1],
                  }),
              transform: [
                {
                  translateX: reduced
                    ? 0
                    : transition.interpolate({
                        inputRange: [0, 1],
                        outputRange: [14, 0],
                      }),
                },
              ],
            }}
          >
            <ScrollView
              ref={scroll}
              key={routeKey}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{
                padding: 18,
                paddingTop: 14,
                gap: 13,
                paddingBottom: 48,
                maxWidth: 700,
                width: "100%",
                alignSelf: "center",
              }}
            >
              <Screen />
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
        {!page.preview && draft && (
          <Pressable
            accessibilityRole="button"
            onPress={resume}
            disabled={busy}
            style={{
              minHeight: 50,
              justifyContent: "center",
              paddingHorizontal: 18,
              backgroundColor: p.soft,
            }}
          >
            <Line>
              <Ionicons name="play" color={p.green} size={17} />
              <Fill>
                <T color={p.green} strong size={15}>
                  Resume ·{" "}
                  {w.clients.find((c) => c.id === draft.client)?.name ??
                    "Session"}
                </T>
                {status === "unsaved" && <T size={13}>Draft not saved</T>}
              </Fill>
              <Clock
                started={draft.started}
                ended={draft.finishAttempt}
                small
              />
            </Line>
          </Pressable>
        )}
        {status === "invalid" && (
          <Button
            title="Unreadable draft · Options"
            secondary
            onPress={() =>
              Alert.alert(
                "Can't read local session",
                "Retry or discard this device's unreadable session. Saved workouts stay intact.",
                [
                  { text: "Cancel", style: "cancel" },
                  { text: "Retry", onPress: retryDraft },
                  {
                    text: "Discard draft",
                    style: "destructive",
                    onPress: () => change(null),
                  },
                ],
              )
            }
          />
        )}
        {(status === "error" || (!draft && status === "unsaved")) && (
          <Button
            secondary
            title="Session recovery failed · Retry"
            onPress={retryDraft}
          />
        )}
        <SafeAreaView
          edges={["bottom"]}
          style={{
            flexDirection: "row",
            borderTopWidth: StyleSheet.hairlineWidth,
            backgroundColor: p.panel,
            borderColor: p.line,
            paddingTop: 9,
          }}
        >
          {nav.map(([screen, icon]) => {
            const active = stack[0].screen === screen,
              color = active ? p.green : p.sub;
            return (
              <Pressable
                key={screen}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
                onPress={() => changeTab(screen)}
                style={{
                  flex: 1,
                  alignItems: "center",
                  gap: 3,
                  paddingBottom: 5,
                }}
              >
                <Ionicons
                  name={(active ? icon.replace("-outline", "") : icon) as Icon}
                  color={color}
                  size={23}
                />
                <T color={color} strong size={12}>
                  {screen}
                </T>
              </Pressable>
            );
          })}
        </SafeAreaView>
        {dialog && <Form dialog={dialog} close={() => edit(undefined)} />}
      </SafeAreaView>
    </Context.Provider>
  );
}
