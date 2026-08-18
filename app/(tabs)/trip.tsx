import { useCallback, useEffect, useState } from 'react';
import { Alert, AppState, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { getLine, getLinesForStation, findPath } from '../../src/domain/stations';
import { TripRouteError, createTrip, resolveProgress, type TripProgress } from '../../src/domain/trip';
import { registerTripTask, unregisterTripTask } from '../../src/notifications/backgroundTask';
import { runTripTick, startTrip, stopTrip } from '../../src/notifications/tripTracker';
import { loadTrip, type StoredTrip } from '../../src/storage/prefs';
import { useSettings } from '../../src/storage/SettingsContext';
import { LedText } from '../../src/ui/LedText';
import { theme } from '../../src/ui/theme';

/** 승차 중에는 화면이 열려 있는 동안 짧은 주기로 위치를 확인한다. */
const FOREGROUND_TICK_MS = 15_000;

export default function TripScreen() {
  const { settings } = useSettings();
  const params = useLocalSearchParams<{ lineId?: string; station?: string; field?: string }>();

  const [origin, setOrigin] = useState<{ lineId: string; station: string } | null>(null);
  const [destination, setDestination] = useState<{ lineId: string; station: string } | null>(null);
  const [trip, setTrip] = useState<StoredTrip | null>(null);
  const [progress, setProgress] = useState<TripProgress | null>(null);
  const [stale, setStale] = useState(false);

  // 역 선택 화면이 돌려준 값을 출발/도착 칸에 채운다.
  useEffect(() => {
    if (!params.lineId || !params.station) return;
    const picked = { lineId: params.lineId, station: params.station };
    if (params.field === 'destination') setDestination(picked);
    else setOrigin(picked);
  }, [params.lineId, params.station, params.field]);

  useEffect(() => {
    void loadTrip().then(setTrip);
  }, []);

  const tick = useCallback(async () => {
    const outcome = await runTripTick();
    setTrip(outcome.trip);
    setProgress(outcome.trip ? outcome.progress : null);
    setStale(outcome.stale);
    if (outcome.alerts.some((a) => a.critical) && settings.haptics) {
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    }
  }, [settings.haptics]);

  // 승차 중일 때만 폴링한다.
  useEffect(() => {
    if (!trip) return;
    void tick();
    const timer = setInterval(() => void tick(), FOREGROUND_TICK_MS);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void tick();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [trip?.plan.id, tick]);

  const begin = async () => {
    if (!origin || !destination) return;
    // 두 역이 함께 있는 노선을 찾는다. 출발역 기준 노선을 먼저 시도한다.
    const candidateLines = [
      origin.lineId,
      ...getLinesForStation(origin.station).map((l) => l.id),
    ];
    const lineId = candidateLines.find((id) => findPath(id, origin.station, destination.station));
    if (!lineId) {
      Alert.alert(
        '경로를 찾을 수 없어요',
        '아직 환승 경로는 지원하지 않습니다. 같은 노선의 두 역을 골라주세요.',
      );
      return;
    }
    try {
      const plan = createTrip({
        lineId,
        origin: origin.station,
        destination: destination.station,
        alertBeforeStops: settings.alertBeforeStops,
      });
      const started = await startTrip(plan);
      await registerTripTask();
      setTrip(started);
      setProgress(resolveProgress(plan, null));
      void tick();
    } catch (err) {
      Alert.alert('알림을 시작할 수 없어요', err instanceof TripRouteError ? err.message : '다시 시도해주세요.');
    }
  };

  const end = async () => {
    await stopTrip();
    await unregisterTripTask();
    setTrip(null);
    setProgress(null);
  };

  if (trip) {
    return <ActiveTrip trip={trip} progress={progress} stale={stale} onStop={end} onRefresh={tick} />;
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <LedText color={theme.color.white} size={20}>
        내릴 역을 알려드릴게요
      </LedText>
      <LedText color={theme.color.textDim} size={13} glowRadius={0}>
        출발역과 도착역을 정하면 현재 역과 남은 정거장을 알림으로 알려드려요.
        도착 {settings.alertBeforeStops}정거장 전과 한 정거장 전에 미리 알려드립니다.
      </LedText>

      <StationField label="출발역" value={origin} field="origin" />
      <StationField label="도착역" value={destination} field="destination" />

      <Pressable
        style={[styles.primary, (!origin || !destination) && styles.primaryDisabled]}
        disabled={!origin || !destination}
        onPress={begin}
      >
        <LedText color={origin && destination ? theme.color.background : theme.color.textFaint} size={15}>
          하차 알림 시작
        </LedText>
      </Pressable>
    </ScrollView>
  );
}

function StationField({
  label,
  value,
  field,
}: {
  label: string;
  value: { lineId: string; station: string } | null;
  field: string;
}) {
  const line = value ? getLine(value.lineId) : undefined;
  return (
    <Link href={{ pathname: '/select-station', params: { returnTo: 'trip', field } }} asChild>
      <Pressable style={styles.field}>
        <LedText color={theme.color.textDim} size={11} glowRadius={0}>
          {label}
        </LedText>
        <View style={styles.fieldValue}>
          {line ? <View style={[styles.dot, { backgroundColor: line.color }]} /> : null}
          <LedText color={value ? theme.color.white : theme.color.textFaint} size={17} glowRadius={0}>
            {value ? value.station : '역 선택'}
          </LedText>
          {line ? (
            <LedText color={theme.color.textFaint} size={11} glowRadius={0}>
              {line.name}
            </LedText>
          ) : null}
        </View>
      </Pressable>
    </Link>
  );
}

function ActiveTrip({
  trip,
  progress,
  stale,
  onStop,
  onRefresh,
}: {
  trip: StoredTrip;
  progress: TripProgress | null;
  stale: boolean;
  onStop: () => void;
  onRefresh: () => void;
}) {
  const { plan } = trip;
  const line = getLine(plan.lineId);
  const remaining = progress?.remainingStops ?? null;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.tripHeader}>
        <LedText color={theme.color.textDim} size={12} glowRadius={0}>
          {line?.name} · {plan.origin} → {plan.destination}
        </LedText>
      </View>

      <View style={styles.bigCard}>
        <LedText color={theme.color.textDim} size={12} glowRadius={0}>
          이번 역
        </LedText>
        <LedText color={theme.color.white} size={32} glowRadius={12}>
          {progress?.currentStation ?? '확인 중'}
        </LedText>
        {progress?.nextStation ? (
          <LedText color={theme.color.ledDim} size={13} glowRadius={0}>
            다음 역 {progress.nextStation}
          </LedText>
        ) : null}
      </View>

      <View style={styles.bigCard}>
        <LedText color={theme.color.textDim} size={12} glowRadius={0}>
          {plan.destination}까지
        </LedText>
        <LedText
          color={remaining !== null && remaining <= 1 ? theme.color.amber : theme.color.led}
          size={44}
        >
          {remaining !== null ? `${remaining}` : '—'}
          <LedText color={theme.color.textDim} size={18} glowRadius={0}>
            {' '}
            정거장
          </LedText>
        </LedText>
        {remaining === 0 ? (
          <LedText color={theme.color.amber} size={15}>
            이번 역에서 내리세요!
          </LedText>
        ) : remaining === 1 ? (
          <LedText color={theme.color.amber} size={15}>
            다음 역에서 내리세요
          </LedText>
        ) : null}
      </View>

      {stale ? (
        <LedText color={theme.color.textFaint} size={11} glowRadius={0}>
          열차 위치를 잠시 놓쳤어요. 마지막으로 확인된 위치를 표시하고 있습니다.
        </LedText>
      ) : null}

      <View style={styles.pathCard}>
        {plan.path.map((station, index) => {
          const passed = progress ? index < progress.pathIndex : false;
          const current = progress ? index === progress.pathIndex : false;
          return (
            <View key={station} style={styles.pathRow}>
              <View
                style={[
                  styles.pathDot,
                  { backgroundColor: current ? theme.color.led : passed ? theme.color.ledMuted : theme.color.panelEdge },
                ]}
              />
              <LedText
                color={current ? theme.color.white : passed ? theme.color.textFaint : theme.color.textDim}
                size={13}
                glowRadius={current ? 8 : 0}
              >
                {station}
              </LedText>
            </View>
          );
        })}
      </View>

      <Pressable style={styles.secondary} onPress={onRefresh}>
        <LedText color={theme.color.led} size={13}>
          지금 새로고침
        </LedText>
      </Pressable>
      <Pressable style={styles.secondary} onPress={onStop}>
        <LedText color={theme.color.red} size={13}>
          알림 끄기
        </LedText>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  content: { padding: theme.space(4), gap: theme.space(3), paddingBottom: theme.space(10) },
  field: {
    backgroundColor: theme.color.card,
    borderRadius: theme.radius.md,
    padding: theme.space(4),
    gap: theme.space(2),
  },
  fieldValue: { flexDirection: 'row', alignItems: 'center', gap: theme.space(2) },
  dot: { width: 10, height: 10, borderRadius: 5 },
  primary: {
    backgroundColor: theme.color.led,
    borderRadius: theme.radius.md,
    paddingVertical: theme.space(4),
    alignItems: 'center',
    marginTop: theme.space(2),
  },
  primaryDisabled: { backgroundColor: theme.color.panel },
  secondary: {
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    borderRadius: theme.radius.md,
    paddingVertical: theme.space(3),
    alignItems: 'center',
  },
  tripHeader: { alignItems: 'center' },
  bigCard: {
    backgroundColor: theme.color.panel,
    borderRadius: theme.radius.lg,
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    padding: theme.space(5),
    gap: theme.space(2),
    alignItems: 'center',
  },
  pathCard: {
    backgroundColor: theme.color.card,
    borderRadius: theme.radius.md,
    padding: theme.space(4),
    gap: theme.space(3),
  },
  pathRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space(3) },
  pathDot: { width: 8, height: 8, borderRadius: 4 },
});
