import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { useThemeColors } from "../../hooks/useThemeColors";
import { useSetFieldFocus } from "../../hooks/useSetFieldFocus";
import { setFieldKey, type SetField } from "../../lib/set-field-order";
import type { SetSuggestion } from "../../lib/previous-sets";
import {
  formatDuration,
  hasTimer,
  isTimedSet,
  parseDuration,
  pauseTimer,
  shownSpeed,
  startTimer,
  stopTimer,
  storedSpeedUnit,
  timedUpdate,
  timerElapsedMs,
  timerRunning,
  type SpeedUnit,
} from "../../lib/timed";
import type { StoredSet } from "../../services/storage";

const INPUT_HEIGHT = 40;
const CHECK_SIZE = 36;
const TIMER_SIZE = 32;

/** Column titles for a timed exercise (treadmill walks and the like). */
export function TimedHeader({ speedUnit }: { speedUnit: string }) {
  const cls = "flex-1 text-center text-xs font-bold uppercase text-zinc-400 dark:text-zinc-500";
  return (
    <View testID="timed-header" className="mb-1 flex-row items-center gap-2 px-2">
      <Text className="w-8 text-center text-xs font-bold uppercase text-zinc-400 dark:text-zinc-500">
        Set
      </Text>
      <Text className={cls}>Time</Text>
      <Text className={cls} numberOfLines={1}>
        Speed {speedUnit}
      </Text>
      <Text className={cls}>Incline %</Text>
      <View style={{ width: TIMER_SIZE }} />
      <View style={{ width: CHECK_SIZE }} />
    </View>
  );
}

/** A field that registers with the Prev/Next bar and keeps half-typed text ("10:", "3."). */
function Field({
  shown,
  onText,
  fieldKey,
  inputRef,
  ...props
}: Omit<TextInputProps, "value" | "onChangeText"> & {
  shown: string;
  onText: (text: string) => void;
  fieldKey: string;
  inputRef?: { current: TextInput | null };
}) {
  const navigator = useSetFieldFocus();
  const [draft, setDraft] = useState<string | null>(null);
  const register = useCallback(
    (input: TextInput | null) => {
      if (inputRef) inputRef.current = input;
      navigator?.register(fieldKey, input);
    },
    [navigator, fieldKey, inputRef],
  );
  return (
    <TextInput
      {...props}
      ref={register}
      keyboardType="decimal-pad"
      value={draft ?? shown}
      onChangeText={(text) => {
        if (!/^[\d.,:]*$/.test(text)) return;
        setDraft(text);
        onText(text);
      }}
      onFocus={(e) => {
        navigator?.focused(fieldKey);
        props.onFocus?.(e);
      }}
      onBlur={(e) => {
        setDraft(null);
        navigator?.blurred(fieldKey);
        props.onBlur?.(e);
      }}
    />
  );
}

const numberOf = (text: string) => {
  const t = text.replace(",", ".");
  return t === "" || t === "." || !Number.isFinite(Number(t)) ? undefined : Number(t);
};
const show = (n?: number) => (n == null ? "" : String(n));

/** Re-renders every quarter second while a timer runs; the time itself comes from timestamps. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!running) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [running]);
  return running ? now : Date.now();
}

/** The running (or paused) set timer under its row: the clock, Pause/Resume and Stop. */
function TimerBar({
  set,
  onPauseResume,
  onStop,
}: {
  set: StoredSet;
  onPauseResume: () => void;
  onStop: () => void;
}) {
  const colors = useThemeColors();
  const running = timerRunning(set);
  const now = useNow(running);
  const elapsed = formatDuration(Math.floor(timerElapsedMs(set, now) / 1000));
  const button =
    "flex-row items-center gap-1 rounded-full border border-zinc-300 dark:border-zinc-600 px-3 py-1.5 active:opacity-50";
  return (
    <View testID="set-timer" className="mb-1 flex-row items-center gap-3 px-2 pl-12">
      <Text
        testID="set-timer-clock"
        className={`flex-1 text-2xl font-bold ${running ? "text-orange-500" : "text-zinc-400 dark:text-zinc-500"}`}
        style={{ fontVariant: ["tabular-nums"] }}
      >
        {elapsed}
        {running ? "" : "  paused"}
      </Text>
      <Pressable
        testID={running ? "set-timer-pause" : "set-timer-resume"}
        accessibilityRole="button"
        accessibilityLabel={running ? "Pause the timer" : "Resume the timer"}
        onPress={onPauseResume}
        hitSlop={6}
        className={button}
      >
        <Ionicons name={running ? "pause" : "play"} size={14} color={colors.accentIcon} />
        <Text className="text-sm font-semibold dark:text-zinc-100">
          {running ? "Pause" : "Resume"}
        </Text>
      </Pressable>
      <Pressable
        testID="set-timer-stop"
        accessibilityRole="button"
        accessibilityLabel={`Stop the timer and log ${elapsed}`}
        onPress={onStop}
        hitSlop={6}
        className={button}
      >
        <Ionicons name="stop" size={14} color={colors.accentIcon} />
        <Text className="text-sm font-semibold dark:text-zinc-100">Stop</Text>
      </Pressable>
    </View>
  );
}

/**
 * One timed set: time (mm:ss, or plain minutes), speed and incline. A ghost row shows
 * last time's values as placeholders; typing or the check makes it real.
 */
export default function TimedSetRow({
  set,
  setNumber,
  ghost,
  suggestion,
  speedUnit,
  onChange,
  onMakeReal,
  onBlur,
}: {
  set: StoredSet;
  setNumber: number;
  ghost: boolean;
  suggestion: SetSuggestion;
  /** The speed setting: typed and shown in this unit whatever the set was logged in. */
  speedUnit: SpeedUnit;
  onChange: (updates: Partial<StoredSet>) => void;
  /** Fills a ghost from last time or the set above; false when there was nothing. */
  onMakeReal: () => boolean;
  onBlur?: () => void;
}) {
  const colors = useThemeColors();
  const timeRef = useRef<TextInput | null>(null);
  const done = isTimedSet(set);
  const timing = hasTimer(set);
  const faded = ghost && !timing;
  const canAccept = !done && suggestion.durationSeconds != null;
  // A typed speed is stored in the setting's unit. An untouched one keeps the unit it was
  // logged in, so editing the time never rewrites a speed.
  const write = (patch: { d?: number | null; s?: number | null; i?: number | null }) =>
    onChange(
      timedUpdate(
        patch.d === undefined ? set.durationSeconds : (patch.d ?? undefined),
        patch.s === undefined ? set.speed : (patch.s ?? undefined),
        patch.s === undefined ? storedSpeedUnit(set.speedUnit) : speedUnit,
        patch.i === undefined ? set.incline : (patch.i ?? undefined),
      ),
    );
  const toggleTimer = () => {
    const now = Date.now();
    onChange(timerRunning(set) ? pauseTimer(set, now) : startTimer(set, now));
  };
  const stop = () => onChange(stopTimer(set, Date.now()));
  const key = (f: SetField) => setFieldKey(set.id, f);
  // Same rule as weight rows: the row never loses its styles, or Fabric flattens it and
  // the focused field drops the keyboard on the first keystroke.
  const fieldStyle = {
    height: INPUT_HEIGHT,
    fontSize: 16,
    textAlignVertical: "center" as const,
    borderStyle: faded ? ("dashed" as const) : ("solid" as const),
  };
  const fieldClass =
    "rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-1 text-center font-semibold dark:text-zinc-100";
  const sugSpeed =
    suggestion.speed != null
      ? shownSpeed(suggestion.speed, suggestion.speedUnit, speedUnit)
      : undefined;

  return (
    <View collapsable={false}>
      <View
        testID={ghost ? "ghost-row" : "set-row"}
        collapsable={false}
        className="mb-1 flex-row items-center gap-2 px-2 py-1"
        style={{ opacity: faded ? 0.55 : 1 }}
      >
        <Pressable
          testID={ghost ? "make-real" : "timed-set-number"}
          accessibilityLabel={
            ghost
              ? `Set ${setNumber}, not logged yet. Tap to fill it from last time`
              : `Set ${setNumber}`
          }
          disabled={!ghost}
          onPress={() => void (onMakeReal() || timeRef.current?.focus())}
          hitSlop={6}
          className="w-8 items-center active:opacity-50"
        >
          <Text className="text-center text-sm font-medium text-zinc-400 dark:text-zinc-500">
            {setNumber}
          </Text>
        </Pressable>
        <View className="flex-1">
          <Field
            testID="timed-duration"
            fieldKey={key("reps")}
            inputRef={timeRef}
            shown={set.durationSeconds ? formatDuration(set.durationSeconds) : ""}
            onText={(t) => write({ d: parseDuration(t) ?? null })}
            placeholder={
              suggestion.durationSeconds ? formatDuration(suggestion.durationSeconds) : "mm:ss"
            }
            placeholderTextColor={colors.placeholder}
            selectionColor={colors.caret}
            onBlur={onBlur}
            className={fieldClass}
            style={fieldStyle}
            selectTextOnFocus
          />
        </View>
        <View className="flex-1">
          <Field
            testID="timed-speed"
            fieldKey={key("weight")}
            shown={set.speed != null ? shownSpeed(set.speed, set.speedUnit, speedUnit) : ""}
            onText={(t) => write({ s: numberOf(t) ?? null })}
            placeholder={sugSpeed ?? "–"}
            placeholderTextColor={colors.placeholder}
            selectionColor={colors.caret}
            onBlur={onBlur}
            className={fieldClass}
            style={fieldStyle}
            selectTextOnFocus
          />
        </View>
        <View className="flex-1">
          <Field
            testID="timed-incline"
            fieldKey={key("incline")}
            shown={show(set.incline)}
            onText={(t) => write({ i: numberOf(t) ?? null })}
            placeholder={suggestion.incline != null ? show(suggestion.incline) : "–"}
            placeholderTextColor={colors.placeholder}
            selectionColor={colors.caret}
            onBlur={onBlur}
            className={fieldClass}
            style={fieldStyle}
            selectTextOnFocus
          />
        </View>
        <Pressable
          testID="set-timer-start"
          accessibilityRole="button"
          accessibilityLabel={
            timing ? `Set ${setNumber} timer is on` : `Start a timer for set ${setNumber}`
          }
          disabled={timing}
          onPress={toggleTimer}
          hitSlop={4}
          className="items-center justify-center active:opacity-50"
          style={{ width: TIMER_SIZE, height: CHECK_SIZE, opacity: timing ? 0.3 : 1 }}
        >
          <Ionicons name="stopwatch-outline" size={22} color={colors.accentIcon} />
        </Pressable>
        <Pressable
          testID="accept-suggestion"
          accessibilityRole="button"
          accessibilityLabel={
            done
              ? `Set ${setNumber} logged`
              : canAccept
                ? `Use last time's ${formatDuration(suggestion.durationSeconds!)}`
                : "No previous set to copy"
          }
          disabled={!canAccept}
          onPress={() =>
            canAccept &&
            onChange(
              timedUpdate(
                suggestion.durationSeconds,
                suggestion.speed,
                storedSpeedUnit(suggestion.speedUnit),
                suggestion.incline,
              ),
            )
          }
          hitSlop={6}
          className={`items-center justify-center rounded-full ${
            done
              ? "bg-green-500/15"
              : canAccept
                ? "border border-zinc-300 dark:border-zinc-600"
                : "opacity-30"
          }`}
          style={{ width: CHECK_SIZE, height: CHECK_SIZE }}
        >
          <Ionicons
            name="checkmark"
            size={20}
            color={done ? colors.successIcon : colors.placeholder}
          />
        </Pressable>
      </View>
      {timing && <TimerBar set={set} onPauseResume={toggleTimer} onStop={stop} />}
    </View>
  );
}
