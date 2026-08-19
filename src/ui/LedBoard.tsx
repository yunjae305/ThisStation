import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import type { BoardModel, BoardTrack } from '../domain/board';
import { formatEta } from '../domain/board';
import { LedText } from './LedText';
import { TrainGlyph } from './TrainGlyph';
import { theme } from './theme';

interface LedBoardProps {
  board: BoardModel;
  /** 노선 고유색. 방면 표시에 쓴다. */
  accent?: string;
  compact?: boolean;
}

/**
 * 승강장 전광판을 본뜬 표시판.
 * 위 트랙은 계통 인덱스가 커지는 방향, 아래 트랙은 작아지는 방향이다.
 */
export function LedBoard({ board, accent = theme.color.led, compact = false }: LedBoardProps) {
  return (
    <View style={[styles.panel, compact && styles.panelCompact]}>
      <Track track={board.forward} accent={accent} compact={compact} />
      <View style={styles.divider} />
      <Track track={board.backward} accent={accent} compact={compact} />
    </View>
  );
}

interface TrackProps {
  track: BoardTrack;
  accent: string;
  compact: boolean;
}

function Track({ track, accent, compact }: TrackProps) {
  const slotCount = Math.max(track.slots.length, 1);
  const eta = formatEta(track.nextEtaSeconds);
  const glyphSize = compact ? 13 : 17;

  // 칸 중앙을 백분율로 계산해 열차 아이콘을 얹는다.
  const percentOf = useMemo(
    () => (position: number) => ((position + 0.5) / slotCount) * 100,
    [slotCount],
  );

  const arrow = track.movesRight ? '→' : '←';
  const headline = track.movesRight ? `${track.label} ${arrow}` : `${arrow} ${track.label}`;

  return (
    <View style={styles.track}>
      <View style={[styles.headRow, track.movesRight && styles.headRowRight]}>
        <LedText color={accent} size={compact ? 11 : 13} numberOfLines={1}>
          {headline}
        </LedText>
        {eta ? (
          <LedText color={theme.color.amber} size={compact ? 11 : 13} style={styles.eta}>
            {eta}
          </LedText>
        ) : null}
      </View>

      <View style={[styles.rail, compact && styles.railCompact]}>
        <View style={styles.railLine} />
        {track.slots.map((slot, index) => (
          <View
            key={`${slot.station}-${slot.sequenceIndex}`}
            style={[styles.tick, { left: `${percentOf(index)}%` }]}
          >
            <View
              style={[
                styles.tickDot,
                slot.isCenter && styles.tickDotCenter,
                slot.isCenter && { backgroundColor: accent, shadowColor: accent },
              ]}
            />
          </View>
        ))}
        {track.markers.map((marker) => (
          <View
            key={marker.trainNo}
            style={[
              styles.marker,
              // 아이콘 폭(glyphSize * 1.5)의 절반만큼 당겨 칸 중앙에 맞춘다.
              { left: `${percentOf(marker.position)}%`, marginLeft: (-glyphSize * 1.5) / 2 },
            ]}
          >
            <TrainGlyph
              facingRight={track.movesRight}
              size={glyphSize}
              color={marker.express ? theme.color.amber : theme.color.led}
            />
          </View>
        ))}
      </View>

      <View style={styles.labelRow}>
        {track.slots.map((slot) => (
          <View key={`label-${slot.sequenceIndex}`} style={styles.labelCell}>
            <LedText
              color={slot.isCenter ? theme.color.white : theme.color.ledDim}
              size={compact ? 9 : 11}
              glowRadius={slot.isCenter ? 6 : 0}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {slot.station}
            </LedText>
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: theme.color.panel,
    borderRadius: theme.radius.md,
    borderWidth: 1,
    borderColor: theme.color.panelEdge,
    paddingVertical: theme.space(3),
    paddingHorizontal: theme.space(3),
    gap: theme.space(2),
  },
  panelCompact: {
    paddingVertical: theme.space(2),
    paddingHorizontal: theme.space(2),
    gap: theme.space(1),
  },
  divider: {
    height: 1,
    backgroundColor: theme.color.panelEdge,
  },
  track: {
    gap: theme.space(1),
  },
  headRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space(2),
  },
  headRowRight: {
    justifyContent: 'flex-end',
    flexDirection: 'row-reverse',
  },
  eta: {
    opacity: 0.95,
  },
  rail: {
    height: 26,
    justifyContent: 'center',
  },
  railCompact: {
    height: 20,
  },
  railLine: {
    height: 2,
    backgroundColor: theme.color.ledMuted,
    borderRadius: 1,
  },
  tick: {
    position: 'absolute',
    alignItems: 'center',
    // 점을 칸 중앙에 맞추기 위한 보정
    marginLeft: -3,
  },
  tickDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: theme.color.ledDim,
  },
  tickDotCenter: {
    width: 8,
    height: 8,
    borderRadius: 4,
    shadowOpacity: 1,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  marker: {
    position: 'absolute',
  },
  labelRow: {
    flexDirection: 'row',
  },
  labelCell: {
    flex: 1,
    alignItems: 'center',
  },
});
