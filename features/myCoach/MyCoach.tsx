import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRouter } from "expo-router";
import { useActiveWorkoutSession } from "@/app/features/workouts/live/session/useActiveWorkoutSession";
import { useAppTheme } from "@/lib/useAppTheme";
import { Card } from "@/ui/cards/Card";
import { Divider } from "@/ui/layout/Divider";
import { SafeScroll } from "@/ui/layout/SafeScroll";
import { Screen } from "@/ui/layout/Screen";
import { layout, typography } from "@/ui/tokens/theme";
import { useMyCoach, type Connection, type Sharing } from "./connection";

const historyOptions = [
  ["connection", "Since connecting"],
  ["four_weeks", "Last 4 weeks"],
  ["three_months", "Last 3 months"],
  ["all", "All time"],
] as const;
const categories = [
  ["strength", "Strength", "Number of sets"],
  ["cardio", "Cardio", "Distance"],
] as const;

function dateLabel(when: number | string, time = true) {
  const date = new Date(when);
  const day = date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return time
    ? day +
        " · " +
        date.toLocaleTimeString(undefined, {
          hour: "numeric",
          minute: "2-digit",
        })
    : day;
}

function Action({
  title,
  onPress,
  primary,
}: {
  title: string;
  onPress: () => void;
  primary?: boolean;
}) {
  const { colors } = useAppTheme();
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        {
          backgroundColor: primary
            ? colors.primary
            : pressed
              ? colors.cardPressed
              : "transparent",
          opacity: pressed ? 0.85 : 1,
        },
      ]}
    >
      <Text
        style={[
          styles.label,
          {
            color: primary ? colors.onPrimary : colors.text,
            textAlign: "center",
          },
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}

function Schedule({
  bookings,
  assignments,
  refresh,
}: Pick<Connection, "bookings" | "assignments"> & { refresh?: () => void }) {
  const { colors } = useAppTheme();
  const [expanded, setExpanded] = useState(false);
  const visits = bookings.map((b) => ({
    when: b.when,
    title: b.service || "Session",
    detail: [dateLabel(b.when), b.minutes + " min", b.location, b.state]
      .filter(Boolean)
      .join(" · "),
  }));
  const tasks = assignments.map((a) => ({
    when: a.when,
    title: a.title,
    detail: "Assigned workout · " + dateLabel(a.when, false),
  }));
  const items = [...visits, ...tasks].sort((a, b) => a.when - b.when);
  // Older assignments shouldn't push the next appointment out of sight.
  const today = new Date().setHours(0, 0, 0, 0);
  const upcoming = items.filter((item) => item.when >= today);
  const nextTask =
    tasks.find((task) => task.when >= today) ?? tasks[tasks.length - 1];
  const preview =
    visits.length && nextTask
      ? [visits[0], nextTask].sort((a, b) => a.when - b.when)
      : upcoming.length
        ? upcoming.slice(0, 2)
        : items.slice(-2);

  return (
    <Card style={styles.group}>
      <View style={styles.row}>
        <Text
          accessibilityRole="header"
          style={[styles.flex, styles.heading, { color: colors.text }]}
        >
          Your training
        </Text>
        {refresh && (
          <Pressable
            accessibilityLabel="Refresh training"
            accessibilityRole="button"
            style={styles.refresh}
            onPress={refresh}
          >
            <Ionicons name="refresh" color={colors.text} size={22} />
          </Pressable>
        )}
      </View>
      {!items.length && (
        <Text style={[styles.body, { color: colors.textMuted }]}>
          No upcoming bookings or assigned workouts.
        </Text>
      )}
      {(expanded ? items : preview).map((item, index) => (
        <View key={index} style={styles.stack}>
          <Divider />
          <Text style={[styles.label, { color: colors.text }]}>
            {item.title}
          </Text>
          <Text style={[styles.detail, { color: colors.textMuted }]}>
            {item.detail}
          </Text>
        </View>
      ))}
      {items.length > preview.length && (
        <Action
          title={
            expanded ? "Show less" : "Show more (" + (items.length - preview.length) + ")"
          }
          onPress={() => setExpanded(!expanded)}
        />
      )}
    </Card>
  );
}

function SharingForm({
  connection,
  submit,
  saving,
  error,
  refresh,
}: {
  connection: Connection;
} & Pick<
  ReturnType<typeof useMyCoach>,
  "submit" | "saving" | "error" | "refresh"
>) {
  const { colors } = useAppTheme();
  const pending = connection.status === "pending";
  const [sharing, setSharing] = useState<Sharing>(
    pending
      ? { strength: false, cardio: false, history: "connection" }
      : connection.sharing,
  );
  const enabled = sharing.strength || sharing.cardio;
  const changed =
    sharing.strength !== connection.sharing.strength ||
    sharing.cardio !== connection.sharing.cardio ||
    (enabled && sharing.history !== connection.sharing.history);
  const primary = { color: colors.text };
  const secondary = { color: colors.textMuted };
  const handle = connection.coach.trim() ? "@" + connection.coach : "";
  const unidentified = pending && !handle;
  const end = () =>
    Alert.alert(
      pending
        ? "Decline invitation?"
        : "Disconnect from " + (handle || "your coach") + "?",
      pending
        ? "You’ll need a new invitation to connect."
        : "Your coach will lose access to your Personal workout summaries. Existing records and bookings stay in place. Arrange any cancellations with your coach.",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: pending ? "Decline" : "Disconnect",
          style: "destructive",
          onPress: () => {
            void submit(pending ? "decline" : "disconnect", connection.sharing);
          },
        },
      ],
    );

  return (
    <>
      <View style={styles.stack}>
        <Text accessibilityRole="header" style={[styles.title, primary]}>
          {handle || (pending ? "Coach invitation" : "Your coach")}
        </Text>
        <Text style={[styles.body, secondary]}>
          {unidentified
            ? "We couldn’t verify your coach’s username. Refresh before accepting."
            : pending
              ? "Check that this is your coach. Accept to see your bookings and assigned workouts."
              : "Connected"}
        </Text>
        {pending && (
          <Text style={[styles.detail, secondary]}>
            Expires {dateLabel(connection.expiresAt)}
          </Text>
        )}
      </View>
      {!pending && (
        <Schedule
          bookings={connection.bookings}
          assignments={connection.assignments}
          refresh={!changed && !saving && !error ? refresh : undefined}
        />
      )}
      {!unidentified && (
        <Card style={styles.group}>
          <Text accessibilityRole="header" style={[styles.heading, primary]}>
            Workout sharing
          </Text>
          <Text style={[styles.body, secondary]}>
            {pending ? "Sharing is optional. " : ""}Your coach can see the date,
            time and title of up to 30 recent workouts that match your choices.
            Notes and GPS routes stay private.
          </Text>
          {categories.map(([key, label, detail]) => (
            <React.Fragment key={key}>
              <Divider />
              <View style={styles.row}>
                <View style={styles.flex}>
                  <Text style={[styles.label, primary]}>{label}</Text>
                  <Text style={[styles.detail, secondary]}>{detail}</Text>
                </View>
                <Switch
                  accessibilityLabel={
                    "Share " + label.toLowerCase() + " summaries"
                  }
                  accessibilityHint={detail + ", workout date, time and title"}
                  disabled={saving}
                  value={sharing[key]}
                  onValueChange={(value) =>
                    setSharing((current) => ({ ...current, [key]: value }))
                  }
                />
              </View>
            </React.Fragment>
          ))}
          {enabled && (
            <>
              <Divider />
              <View>
                <Text
                  accessibilityRole="header"
                  style={[styles.label, primary]}
                >
                  History to share
                </Text>
                {historyOptions.map(([value, label]) => (
                  <Pressable
                    key={value}
                    accessibilityRole="radio"
                    accessibilityLabel={label}
                    accessibilityState={{
                      checked: sharing.history === value,
                      disabled: saving,
                    }}
                    disabled={saving}
                    style={({ pressed }) => [
                      styles.row,
                      pressed && { backgroundColor: colors.cardPressed },
                    ]}
                    onPress={() =>
                      setSharing((current) => ({ ...current, history: value }))
                    }
                  >
                    <Text style={[styles.flex, styles.body, primary]}>
                      {label}
                    </Text>
                    {sharing.history === value && (
                      <Ionicons
                        name="checkmark"
                        color={colors.text}
                        size={22}
                      />
                    )}
                  </Pressable>
                ))}
              </View>
            </>
          )}
        </Card>
      )}
      {!pending && changed && !saving && !error && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.detail, secondary]}
        >
          Your current settings apply until you save.
        </Text>
      )}
      {error && !saving && (
        <View>
          <Text accessibilityRole="alert" style={[styles.body, primary]}>
            Couldn’t confirm your changes. Refresh to check your current
            settings or try again.
          </Text>
          <Action title="Refresh" onPress={refresh} />
        </View>
      )}
      {saving ? (
        <ActivityIndicator accessibilityLabel="Saving" />
      ) : (
        <View style={styles.stack}>
          {unidentified && !error && (
            <Action title="Refresh" onPress={refresh} />
          )}
          {!unidentified && (pending || changed) && (
            <Action
              primary
              title={pending ? "Accept invitation" : "Save sharing"}
              onPress={() =>
                void submit(
                  pending ? "accept" : "update",
                  enabled ? sharing : { ...sharing, history: "connection" },
                )
              }
            />
          )}
          <Action
            title={pending ? "Decline invitation" : "Disconnect coach"}
            onPress={end}
          />
        </View>
      )}
    </>
  );
}

export default function MyCoach() {
  const { colors } = useAppTheme();
  const router = useRouter();
  const { hasActiveWorkout } = useActiveWorkoutSession();
  const { data, loading, error, refresh, saving, submit } = useMyCoach();

  return (
    <Screen edges={["top", "bottom", "left", "right"]}>
      <View style={[styles.row, styles.header]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={[
            styles.back,
            { borderColor: colors.border, backgroundColor: colors.surface },
          ]}
          onPress={() =>
            router.canGoBack() ? router.back() : router.replace("/(tabs)/user")
          }
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <Text
          accessibilityRole="header"
          style={[styles.flex, styles.heading, { color: colors.text }]}
        >
          My Coach
        </Text>
      </View>
      <SafeScroll
        key={data?.status}
        contentPaddingBottom={hasActiveWorkout ? 160 : layout.space.lg}
      >
        {loading && !data ? (
          <ActivityIndicator accessibilityLabel="Loading My Coach" />
        ) : data ? (
          <SharingForm
            key={data.id + ":" + data.status + ":" + data.revision}
            connection={data}
            submit={submit}
            saving={saving || loading}
            error={error}
            refresh={refresh}
          />
        ) : (
          <Card style={styles.group}>
            <Text
              accessibilityRole="header"
              style={[styles.heading, { color: colors.text }]}
            >
              {error ? "Couldn’t load My Coach" : "No coach connected"}
            </Text>
            <Text style={[styles.body, { color: colors.textMuted }]}>
              {error
                ? "Check your connection and try again."
                : "When a coach invites you, you can review the invitation here."}
            </Text>
            <Action
              title={error ? "Try again" : "Check for invitations"}
              onPress={refresh}
              primary={error}
            />
          </Card>
        )}
      </SafeScroll>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  header: {
    paddingHorizontal: layout.space.lg,
    paddingVertical: layout.space.sm,
  },
  row: {
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    gap: layout.space.md,
  },
  refresh: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  back: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  stack: { gap: layout.space.xs },
  group: { gap: layout.space.md },
  title: { fontSize: typography.size.h1, fontWeight: "700" },
  heading: { fontSize: typography.size.h2, fontWeight: "600" },
  label: { fontSize: typography.size.body, fontWeight: "600" },
  body: {
    fontSize: typography.size.body,
    lineHeight: typography.lineHeight.body,
  },
  detail: {
    fontSize: typography.size.sub,
    lineHeight: typography.lineHeight.sub,
  },
  action: {
    minHeight: 52,
    borderRadius: layout.radius.lg,
    justifyContent: "center",
    paddingHorizontal: layout.space.md,
    paddingVertical: layout.space.sm,
  },
});
