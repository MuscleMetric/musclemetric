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
import { Dialog, Form, Button, T, Line, Fill, usePalette, Icon } from "./ui";
import { Today, Clients, Detail, Intake, CheckIn } from "./Clients";
import { History } from "./History";
import { Calendar, Booking } from "./Calendar";
import { Library, Programme, Workout, FormBuilder } from "./Library";
const screens = {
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
  ["Today", "grid-outline"],
  ["Clients", "people-outline"],
  ["Calendar", "calendar-outline"],
  ["Library", "layers-outline"],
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
  const exit = () =>
    lock.current
      ? undefined
      : router.canGoBack()
        ? router.back()
        : router.replace("/(tabs)/user");
  const back = () => {
    // Only the explicit Personal action can leave a loaded workspace.
    if (lock.current || stack.length === 1) return;
    go((s) => (s.length > 1 ? s.slice(0, -1) : s));
  };
  const gesture = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) =>
      Platform.OS === "ios" &&
      stack.length > 1 &&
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
          else router.replace("/(tabs)/user");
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
  const save: Store["save"] = async (next) => {
    if (lock.current) throw Error("Still saving. Please try again.");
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
    open: (next) =>
      go((s) => {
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
      }),
    back,
    update: (c) =>
      save({ ...w, clients: w.clients.map((a) => (a.id === c.id ? c : a)) }),
    run: (promise, after) =>
      void promise
        .then(after)
        .catch((e) => Alert.alert("Couldn’t save", e.message)),
  };
  const Screen = screens[page.screen];
  return (
    <Context.Provider value={store}>
      <SafeAreaView
        edges={["top", "left", "right"]}
        {...gesture.panHandlers}
        style={{ flex: 1, backgroundColor: p.bg }}
      >
        <View style={{ paddingHorizontal: 18, paddingVertical: 4 }}>
          <Line>
            {stack.length > 1 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Back"
                onPress={back}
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
            {stack.length === 1 && (
              <Ionicons name="pulse" size={24} color={p.green} />
            )}
            <Fill>
              <T strong size={17} color={p.green}>
                {page.preview
                  ? "Client preview"
                  : stack.length === 1
                    ? "Coach"
                    : page.screen === "Client"
                      ? "Client profile"
                      : page.screen}
              </T>
            </Fill>
            {busy && <ActivityIndicator color={p.green} />}
            <Pressable
              accessibilityRole="button"
              onPress={exit}
              style={({ pressed }) => ({
                minHeight: 44,
                justifyContent: "center",
                paddingHorizontal: 6,
                opacity: pressed ? 0.5 : 1,
              })}
            >
              <Line>
                <Ionicons name="swap-horizontal" size={16} color={p.green} />
                <T strong color={p.green} size={15}>
                  Personal
                </T>
              </Line>
            </Pressable>
          </Line>
        </View>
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
                paddingTop: 8,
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
