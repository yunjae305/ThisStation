import { useMemo } from 'react';
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { Link, useLocalSearchParams } from 'expo-router';
import { formatEta } from '../../src/domain/board';
import { getLine } from '../../src/domain/stations';
import { useRealtimeBoard } from '../../src/hooks/useRealtimeBoard';
import { sameStation, type StationRef } from '../../src/storage/prefs';
import { useSettings } from '../../src/storage/SettingsContext';
import { LedBoard } from '../../src/ui/LedBoard';
import { LedText } from '../../src/ui/LedText';
import { theme } from '../../src/ui/theme';

export default function BoardScreen() {
  const { settings, favorites, ready, update, toggleFavoriteStation } = useSettings();
  const params = useLocalSearchParams<{ lineId?: string; station?: string }>();

  // 역 선택 화면에서 돌아온 값이 있으면 그것을 우선 보여준다.
  const target: StationRef | null = useMemo(() => {
    if (params.lineId && params.station) {
      return { lineId: params.lineId, station: params.station };
    }
    return settings.home;
  }, [params.lineId, params.station, settings.home]);

  const line = target ? getLine(target.lineId) : undefined;
  const { board, loading, error, updatedAt, refresh } = useRealtimeBoard(target, {
    apiKey: settings.apiKey,
    refreshSeconds: settings.refreshSeconds,
    enabled: ready,
  });

  const isFavorite = favorites.some((f) => sameStation(f, target));
  const isHome = sameStation(settings.home, target);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={
        <RefreshControl refreshing={loading} onRefresh={refresh} tintColor={theme.color.led} />
      }
    >
      {!target ? (
        <EmptyState />
      ) : (
        <>
          <View style={styles.header}>
            <View style={styles.headerText}>
              <View style={styles.lineRow}>
                <View style={[styles.lineChip, { backgroundColor: line?.color ?? theme.color.ledDim }]}>
                  <LedText color={line?.textColor ?? theme.color.white} size={11} glowRadius={0}>
                    {line?.short ?? '?'}
                  </LedText>
                </View>
                <LedText color={theme.color.textDim} size={12} glowRadius={0}>
                  {line?.name ?? target.lineId}
                </LedText>
              </View>
              <LedText color={theme.color.white} size={26} glowRadius={10}>
                {target.station}
              </LedText>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={isFavorite ? '즐겨찾기 해제' : '즐겨찾기 추가'}
              onPress={() => target && toggleFavoriteStation(target)}
              style={styles.starButton}
            >
              <LedText color={isFavorite ? theme.color.amber : theme.color.textFaint} size={22}>
                {isFavorite ? '★' : '☆'}
              </LedText>
            </Pressable>
          </View>

          {board ? (
            <LedBoard board={board} accent={line?.color ?? theme.color.led} />
          ) : (
            <View style={styles.placeholder}>
              <ActivityIndicator color={theme.color.led} />
            </View>
          )}

          <View style={styles.metaRow}>
            <LedText color={theme.color.textFaint} size={11} glowRadius={0}>
              {updatedAt ? `${new Date(updatedAt).toLocaleTimeString('ko-KR')} 기준` : '불러오는 중'}
            </LedText>
            <LedText color={theme.color.textFaint} size={11} glowRadius={0}>
              {settings.refreshSeconds}초마다 갱신
            </LedText>
          </View>

          {error ? (
            <View style={styles.errorBox}>
              <LedText color={theme.color.red} size={12} glowRadius={0}>
                {error}
              </LedText>
            </View>
          ) : null}

          {board ? <ArrivalList board={board} /> : null}

          <View style={styles.actions}>
            <Link
              href={{ pathname: '/select-station', params: { returnTo: 'board' } }}
              asChild
            >
              <Pressable style={styles.action}>
                <LedText color={theme.color.led} size={13}>
                  다른 역 보기
                </LedText>
              </Pressable>
            </Link>
            <Pressable
              style={styles.action}
              onPress={() => target && update({ home: target })}
              disabled={isHome}
            >
              <LedText color={isHome ? theme.color.textFaint : theme.color.led} size={13}>
                {isHome ? '기본 역으로 설정됨' : '기본 역으로 설정'}
              </LedText>
            </Pressable>
          </View>

          {favorites.length > 0 ? <FavoriteRow favorites={favorites} current={target} /> : null}
        </>
      )}
    </ScrollView>
  );
}

function ArrivalList({ board }: { board: NonNullable<ReturnType<typeof useRealtimeBoard>['board']> }) {
  const rows = [board.forward, board.backward].flatMap((track) =>
    track.markers.slice(0, 3).map((marker) => ({
      key: `${track.sign}-${marker.trainNo}`,
      direction: track.label,
      marker,
    })),
  );
  if (rows.length === 0) {
    return (
      <View style={styles.card}>
        <LedText color={theme.color.textDim} size={12} glowRadius={0}>
          이 구간에 접근 중인 열차가 없습니다. 운행 시간이 아닐 수 있어요.
        </LedText>
      </View>
    );
  }
  return (
    <View style={styles.card}>
      {rows.map(({ key, direction, marker }) => (
        <View key={key} style={styles.arrivalRow}>
          <LedText
            color={marker.express ? theme.color.amber : theme.color.led}
            size={12}
            style={styles.arrivalDirection}
            numberOfLines={1}
          >
            {marker.express ? '급행 ' : ''}
            {direction}
          </LedText>
          <LedText color={theme.color.textDim} size={12} glowRadius={0}>
            {marker.stopsAway === 0 ? '이번 역' : `${marker.stopsAway}정거장 전`}
          </LedText>
          <LedText color={theme.color.white} size={12}>
            {formatEta(marker.etaSeconds) || statusLabel(marker.status)}
          </LedText>
        </View>
      ))}
    </View>
  );
}

function statusLabel(status: string): string {
  switch (status) {
    case 'arrived':
      return '도착';
    case 'approaching':
      return '진입';
    case 'departed':
      return '출발';
    case 'leftPrevious':
      return '전역출발';
    default:
      return '운행중';
  }
}

function FavoriteRow({ favorites, current }: { favorites: StationRef[]; current: StationRef | null }) {
  return (
    <View style={styles.card}>
      <LedText color={theme.color.textDim} size={11} glowRadius={0} style={styles.cardTitle}>
        즐겨찾는 역
      </LedText>
      <View style={styles.chipWrap}>
        {favorites.map((favorite) => {
          const line = getLine(favorite.lineId);
          const active = sameStation(favorite, current);
          return (
            <Link
              key={`${favorite.lineId}-${favorite.station}`}
              href={{ pathname: '/', params: { lineId: favorite.lineId, station: favorite.station } }}
              asChild
            >
              <Pressable
                style={[
                  styles.chip,
                  { borderColor: line?.color ?? theme.color.panelEdge },
                  active && styles.chipActive,
                ]}
              >
                <LedText color={active ? theme.color.white : theme.color.textDim} size={12} glowRadius={0}>
                  {favorite.station}
                </LedText>
              </Pressable>
            </Link>
          );
        })}
      </View>
    </View>
  );
}

function EmptyState() {
  return (
    <View style={styles.empty}>
      <LedText color={theme.color.led} size={18}>
        전광판에 띄울 역을 골라주세요
      </LedText>
      <LedText color={theme.color.textDim} size={12} glowRadius={0} style={styles.emptyBody}>
        노선과 역을 고르면 실시간 열차 위치가 승강장 전광판처럼 표시됩니다.
      </LedText>
      <Link href="/select-station" asChild>
        <Pressable style={styles.action}>
          <LedText color={theme.color.led} size={13}>
            역 선택하기
          </LedText>
        </Pressable>
      </Link>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  content: { padding: theme.space(4), gap: theme.space(3), paddingBottom: theme.space(10) },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  headerText: { gap: theme.space(1), flex: 1 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: theme.space(2) },
  lineChip: {
    minWidth: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space(2),
  },
  starButton: { padding: theme.space(2) },
  placeholder: {
    height: 160,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.panel,
    borderRadius: theme.radius.md,
  },
  metaRow: { flexDirection: 'row', justifyContent: 'space-between' },
  errorBox: {
    backgroundColor: '#2A1414',
    borderRadius: theme.radius.sm,
    padding: theme.space(3),
  },
  card: {
    backgroundColor: theme.color.card,
    borderRadius: theme.radius.md,
    padding: theme.space(3),
    gap: theme.space(2),
  },
  cardTitle: { marginBottom: theme.space(1) },
  arrivalRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space(2) },
  arrivalDirection: { flex: 1 },
  actions: { gap: theme.space(2) },
  action: {
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    borderRadius: theme.radius.md,
    paddingVertical: theme.space(3),
    alignItems: 'center',
  },
  chipWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(2) },
  chip: {
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingVertical: theme.space(2),
    paddingHorizontal: theme.space(3),
  },
  chipActive: { backgroundColor: theme.color.panel },
  empty: { gap: theme.space(3), paddingTop: theme.space(12), alignItems: 'center' },
  emptyBody: { textAlign: 'center' },
});
