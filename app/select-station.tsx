import { useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { LINES, getStationNames, searchStations } from '../src/domain/stations';
import { LedText } from '../src/ui/LedText';
import { theme } from '../src/ui/theme';

/**
 * 노선 → 역 순서로 고르는 선택 화면.
 * returnTo 파라미터로 어느 화면이 불렀는지 구분한다.
 */
export default function SelectStationScreen() {
  const params = useLocalSearchParams<{ returnTo?: string; field?: string }>();
  const [lineId, setLineId] = useState<string>(LINES[0].id);
  const [query, setQuery] = useState('');

  const stations = useMemo(() => {
    if (query.trim()) {
      // 검색할 때는 노선을 가로질러 찾고, 결과에 노선을 함께 보여준다.
      return searchStations(query).flatMap((result) =>
        result.lines.map((line) => ({ lineId: line.id, station: result.station })),
      );
    }
    return getStationNames(lineId).map((station) => ({ lineId, station }));
  }, [lineId, query]);

  const choose = (choice: { lineId: string; station: string }) => {
    const target =
      params.returnTo === 'trip' ? '/trip' : params.returnTo === 'settings' ? '/settings' : '/';
    router.dismissTo({
      pathname: target,
      params: { lineId: choice.lineId, station: choice.station, field: params.field ?? '' },
    });
  };

  return (
    <View style={styles.screen}>
      <TextInput
        value={query}
        onChangeText={setQuery}
        placeholder="역 이름 검색"
        placeholderTextColor={theme.color.textFaint}
        style={styles.search}
        autoCorrect={false}
        returnKeyType="search"
      />

      {query.trim() ? null : (
        <FlatList
          horizontal
          data={LINES}
          keyExtractor={(line) => line.id}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.lineStrip}
          renderItem={({ item }) => {
            const active = item.id === lineId;
            return (
              <Pressable
                onPress={() => setLineId(item.id)}
                style={[
                  styles.lineChip,
                  { borderColor: item.color },
                  active && { backgroundColor: item.color },
                ]}
              >
                <LedText
                  color={active ? item.textColor : theme.color.textDim}
                  size={12}
                  glowRadius={0}
                >
                  {item.name}
                </LedText>
              </Pressable>
            );
          }}
        />
      )}

      <FlatList
        data={stations}
        keyExtractor={(item) => `${item.lineId}-${item.station}`}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => {
          const line = LINES.find((l) => l.id === item.lineId);
          return (
            <Pressable style={styles.row} onPress={() => choose(item)}>
              <View style={[styles.dot, { backgroundColor: line?.color ?? theme.color.ledDim }]} />
              <LedText color={theme.color.text} size={15} glowRadius={0} style={styles.rowName}>
                {item.station}
              </LedText>
              <LedText color={theme.color.textFaint} size={11} glowRadius={0}>
                {line?.name}
              </LedText>
            </Pressable>
          );
        }}
        ListEmptyComponent={
          <View style={styles.empty}>
            <LedText color={theme.color.textDim} size={13} glowRadius={0}>
              검색 결과가 없습니다.
            </LedText>
          </View>
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background, padding: theme.space(3), gap: theme.space(3) },
  search: {
    backgroundColor: theme.color.panel,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    color: theme.color.text,
    paddingHorizontal: theme.space(4),
    paddingVertical: theme.space(3),
    fontSize: 15,
  },
  lineStrip: { gap: theme.space(2), paddingVertical: theme.space(1) },
  lineChip: {
    borderWidth: 1,
    borderRadius: theme.radius.pill,
    paddingVertical: theme.space(2),
    paddingHorizontal: theme.space(3),
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space(3),
    paddingVertical: theme.space(4),
    borderBottomWidth: 1,
    borderBottomColor: theme.color.panel,
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  rowName: { flex: 1 },
  empty: { padding: theme.space(8), alignItems: 'center' },
});
