import { FlexWidget, TextWidget } from 'react-native-android-widget';
import type { WidgetSnapshot, WidgetTrack } from './snapshot';

const BG = '#080C0A';
const LED = '#39FF7A';
const LED_DIM = '#1C7A3C';
const AMBER = '#FFB627';
const WHITE = '#FFFFFF';
const FAINT = '#4A5A52';

/** 위젯 스타일은 리터럴 형태의 색상만 받는다. */
function hex(color: string): `#${string}` {
  return (color.startsWith('#') ? color : `#${color}`) as `#${string}`;
}

interface BoardWidgetProps {
  snapshot: WidgetSnapshot | null;
  message?: string;
}

/** 홈 화면 위젯에 그려지는 전광판. */
export function BoardWidget({ snapshot, message }: BoardWidgetProps) {
  if (!snapshot) {
    return (
      <FlexWidget
        style={{
          height: 'match_parent',
          width: 'match_parent',
          backgroundColor: BG,
          borderRadius: 16,
          justifyContent: 'center',
          alignItems: 'center',
          padding: 12,
        }}
        clickAction="OPEN_APP"
      >
        <TextWidget text={message ?? '앱에서 역을 선택해주세요'} style={{ fontSize: 13, color: LED_DIM }} />
      </FlexWidget>
    );
  }

  return (
    <FlexWidget
      style={{
        height: 'match_parent',
        width: 'match_parent',
        backgroundColor: BG,
        borderRadius: 16,
        flexDirection: 'column',
        padding: 10,
      }}
      clickAction="OPEN_APP"
    >
      <FlexWidget
        style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: 'match_parent' }}
      >
        <TextWidget text={snapshot.station} style={{ fontSize: 15, color: WHITE, fontWeight: 'bold' }} />
        <TextWidget text={snapshot.lineName} style={{ fontSize: 10, color: hex(snapshot.color) }} />
      </FlexWidget>

      <Track track={snapshot.forward} />
      <FlexWidget style={{ height: 1, width: 'match_parent', backgroundColor: '#1C2A22', marginTop: 6, marginBottom: 6 }} />
      <Track track={snapshot.backward} />

      <FlexWidget style={{ flexDirection: 'row', justifyContent: 'space-between', width: 'match_parent', marginTop: 4 }}>
        <TextWidget text={formatClock(snapshot.updatedAt)} style={{ fontSize: 9, color: FAINT }} />
        <TextWidget text="새로고침" style={{ fontSize: 9, color: LED_DIM }} clickAction="REFRESH" />
      </FlexWidget>
    </FlexWidget>
  );
}

function Track({ track }: { track: WidgetTrack }) {
  const arrow = track.movesRight ? '→' : '←';
  const next = track.trains[0];
  return (
    <FlexWidget style={{ flexDirection: 'column', width: 'match_parent', marginTop: 4 }}>
      <FlexWidget
        style={{ flexDirection: 'row', width: 'match_parent', justifyContent: 'space-between', alignItems: 'center' }}
      >
        <TextWidget
          text={track.movesRight ? `${track.label} ${arrow}` : `${arrow} ${track.label}`}
          style={{ fontSize: 10, color: LED }}
        />
        <TextWidget text={etaLabel(next?.etaSeconds ?? null)} style={{ fontSize: 10, color: AMBER }} />
      </FlexWidget>

      <FlexWidget style={{ flexDirection: 'row', width: 'match_parent', marginTop: 3 }}>
        {track.stations.map((station, index) => {
          const here = track.trains.some((t) => t.slotIndex === index);
          const isCenter = index === track.centerSlot;
          return (
            <FlexWidget
              key={`${station}-${index}`}
              style={{ flex: 1, flexDirection: 'column', alignItems: 'center' }}
            >
              <TextWidget
                text={here ? '▮' : '·'}
                style={{ fontSize: here ? 11 : 10, color: here ? LED : '#0F3D20' }}
              />
              <TextWidget
                text={station}
                style={{ fontSize: 9, color: isCenter ? WHITE : LED_DIM }}
                maxLines={1}
              />
            </FlexWidget>
          );
        })}
      </FlexWidget>
    </FlexWidget>
  );
}

function etaLabel(seconds: number | null): string {
  if (seconds === null) return '';
  if (seconds <= 30) return '곧 도착';
  return `${Math.round(seconds / 60)}분`;
}

function formatClock(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => `${n}`.padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())} 기준`;
}
