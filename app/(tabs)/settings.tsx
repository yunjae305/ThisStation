import { useEffect, useState } from 'react';
import { Alert, Linking, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { requestPinWidget } from 'react-native-android-widget';
import { Link, useLocalSearchParams } from 'expo-router';
import { DATA_VERSION, getLine } from '../../src/domain/stations';
import { useSettings } from '../../src/storage/SettingsContext';
import { WIDGET_NAME } from '../../src/widget/androidHandler';
import { LedText } from '../../src/ui/LedText';
import { theme } from '../../src/ui/theme';

const API_PORTAL = 'https://data.seoul.go.kr/dataList/OA-12764/F/1/datasetView.do';

const REFRESH_CHOICES = [10, 20, 30, 60];
const ALERT_CHOICES = [1, 2, 3, 4];

export default function SettingsScreen() {
  const { settings, update } = useSettings();
  const params = useLocalSearchParams<{ lineId?: string; station?: string }>();
  const [apiKey, setApiKey] = useState(settings.apiKey);

  useEffect(() => setApiKey(settings.apiKey), [settings.apiKey]);

  useEffect(() => {
    if (params.lineId && params.station) {
      update({ home: { lineId: params.lineId, station: params.station } });
    }
  }, [params.lineId, params.station]);

  const homeLine = settings.home ? getLine(settings.home.lineId) : undefined;

  const addWidget = async () => {
    const accepted = await requestPinWidget({ widgetName: WIDGET_NAME }).catch(() => false);
    if (!accepted) {
      Alert.alert(
        '위젯을 자동으로 추가할 수 없어요',
        '홈 화면을 길게 누른 뒤 위젯 목록에서 "지하철 전광판"을 골라 추가해주세요.',
      );
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Section title="기본 역">
        <Link href={{ pathname: '/select-station', params: { returnTo: 'settings' } }} asChild>
          <Pressable style={styles.row}>
            <LedText color={theme.color.text} size={14} glowRadius={0}>
              앱을 열면 보이는 역
            </LedText>
            <LedText color={theme.color.textDim} size={13} glowRadius={0}>
              {settings.home ? `${settings.home.station} · ${homeLine?.name ?? ''}` : '선택 안 됨'}
            </LedText>
          </Pressable>
        </Link>
      </Section>

      <Section title="하차 알림">
        <View style={styles.row}>
          <LedText color={theme.color.text} size={14} glowRadius={0}>
            미리 알림
          </LedText>
          <View style={styles.choices}>
            {ALERT_CHOICES.map((value) => (
              <Pressable
                key={value}
                onPress={() => update({ alertBeforeStops: value })}
                style={[styles.choice, settings.alertBeforeStops === value && styles.choiceActive]}
              >
                <LedText
                  color={settings.alertBeforeStops === value ? theme.color.background : theme.color.textDim}
                  size={12}
                  glowRadius={0}
                >
                  {value}정거장 전
                </LedText>
              </Pressable>
            ))}
          </View>
        </View>
        <View style={styles.row}>
          <LedText color={theme.color.text} size={14} glowRadius={0}>
            진동 알림
          </LedText>
          <Switch
            value={settings.haptics}
            onValueChange={(haptics) => update({ haptics })}
            trackColor={{ true: theme.color.ledDim, false: theme.color.panelEdge }}
            thumbColor={settings.haptics ? theme.color.led : theme.color.textFaint}
          />
        </View>
      </Section>

      <Section title="전광판">
        <View style={styles.row}>
          <LedText color={theme.color.text} size={14} glowRadius={0}>
            새로고침 주기
          </LedText>
          <View style={styles.choices}>
            {REFRESH_CHOICES.map((value) => (
              <Pressable
                key={value}
                onPress={() => update({ refreshSeconds: value })}
                style={[styles.choice, settings.refreshSeconds === value && styles.choiceActive]}
              >
                <LedText
                  color={settings.refreshSeconds === value ? theme.color.background : theme.color.textDim}
                  size={12}
                  glowRadius={0}
                >
                  {value}초
                </LedText>
              </Pressable>
            ))}
          </View>
        </View>
      </Section>

      <Section title="홈 화면 위젯">
        <LedText color={theme.color.textDim} size={12} glowRadius={0}>
          {Platform.OS === 'ios'
            ? '홈 화면을 길게 눌러 위젯을 추가하면 기본 역의 전광판이 표시됩니다.'
            : '홈 화면에 전광판 위젯을 추가하면 앱을 열지 않고도 열차 위치를 볼 수 있어요.'}
        </LedText>
        {Platform.OS === 'android' ? (
          <Pressable onPress={() => void addWidget()} style={styles.widgetButton}>
            <LedText color={theme.color.led} size={13}>
              홈 화면에 위젯 추가
            </LedText>
          </Pressable>
        ) : null}
      </Section>

      <Section title="실시간 API 키">
        <LedText color={theme.color.textDim} size={12} glowRadius={0}>
          서울열린데이터광장에서 무료로 발급받은 키를 넣으면 조회 제한 없이 쓸 수 있어요.
          비워두면 포털이 제공하는 sample 키로 동작하며, 한 번에 5건까지만 조회됩니다.
        </LedText>
        <TextInput
          value={apiKey}
          onChangeText={setApiKey}
          onBlur={() => update({ apiKey: apiKey.trim() })}
          placeholder="발급받은 인증키"
          placeholderTextColor={theme.color.textFaint}
          autoCapitalize="none"
          autoCorrect={false}
          style={styles.input}
        />
        <Pressable onPress={() => Linking.openURL(API_PORTAL)}>
          <LedText color={theme.color.led} size={12}>
            인증키 발급 페이지 열기
          </LedText>
        </Pressable>
      </Section>

      <Section title="정보">
        <View style={styles.row}>
          <LedText color={theme.color.textDim} size={12} glowRadius={0}>
            역 데이터 기준일
          </LedText>
          <LedText color={theme.color.textDim} size={12} glowRadius={0}>
            {DATA_VERSION}
          </LedText>
        </View>
        <LedText color={theme.color.textFaint} size={11} glowRadius={0}>
          실시간 정보는 서울교통공사·서울시 제공 데이터를 사용하며 실제 운행과 차이가 있을 수 있습니다.
        </LedText>
      </Section>
    </ScrollView>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <LedText color={theme.color.led} size={12} style={styles.sectionTitle}>
        {title}
      </LedText>
      <View style={styles.sectionBody}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: theme.color.background },
  content: { padding: theme.space(4), gap: theme.space(5), paddingBottom: theme.space(10) },
  section: { gap: theme.space(2) },
  sectionTitle: { marginLeft: theme.space(1) },
  sectionBody: {
    backgroundColor: theme.color.card,
    borderRadius: theme.radius.md,
    padding: theme.space(4),
    gap: theme.space(3),
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space(3) },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.space(1), justifyContent: 'flex-end' },
  choice: {
    borderRadius: theme.radius.pill,
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    paddingVertical: theme.space(1),
    paddingHorizontal: theme.space(2),
  },
  choiceActive: { backgroundColor: theme.color.led, borderColor: theme.color.led },
  widgetButton: {
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    borderRadius: theme.radius.md,
    paddingVertical: theme.space(3),
    alignItems: 'center',
  },
  input: {
    backgroundColor: theme.color.panel,
    borderRadius: theme.radius.sm,
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    color: theme.color.text,
    paddingHorizontal: theme.space(3),
    paddingVertical: theme.space(3),
    fontSize: 14,
  },
});
