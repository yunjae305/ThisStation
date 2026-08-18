import { View, StyleSheet } from 'react-native';
import { theme } from './theme';

interface TrainGlyphProps {
  color?: string;
  /** 오른쪽으로 진행 중인지 */
  facingRight: boolean;
  size?: number;
}

/** 전광판의 열차 아이콘. 진행 방향으로 앞머리에 전조등이 켜진다. */
export function TrainGlyph({ color = theme.color.led, facingRight, size = 18 }: TrainGlyphProps) {
  const width = size * 1.5;
  return (
    <View
      accessibilityElementsHidden
      style={[
        styles.body,
        {
          width,
          height: size,
          borderColor: color,
          shadowColor: color,
          flexDirection: facingRight ? 'row' : 'row-reverse',
        },
      ]}
    >
      <View style={[styles.window, { backgroundColor: color, height: size * 0.28, width: size * 0.3 }]} />
      <View style={[styles.window, { backgroundColor: color, height: size * 0.28, width: size * 0.3 }]} />
      <View style={[styles.light, { backgroundColor: color, height: size * 0.5, width: size * 0.18 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  body: {
    borderWidth: 1.5,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'space-evenly',
    shadowOpacity: 0.9,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 0 },
  },
  window: {
    borderRadius: 1,
    opacity: 0.85,
  },
  light: {
    borderRadius: 1,
  },
});
