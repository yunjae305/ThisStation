import { StyleSheet, Text, type TextProps, type TextStyle } from 'react-native';
import { glow, theme } from './theme';

interface LedTextProps extends TextProps {
  color?: string;
  size?: number;
  bold?: boolean;
  /** 발광 반경. 0이면 발광 없음 */
  glowRadius?: number;
}

/** 전광판 느낌의 발광 텍스트. */
export function LedText({
  color = theme.color.led,
  size = 13,
  bold = true,
  glowRadius = 8,
  style,
  ...rest
}: LedTextProps) {
  const base: TextStyle = {
    color,
    fontSize: size,
    fontFamily: theme.font.mono,
    fontWeight: bold ? '700' : '400',
    letterSpacing: 0.5,
  };
  return <Text {...rest} style={[styles.base, base, glowRadius > 0 && glow(color, glowRadius), style]} />;
}

const styles = StyleSheet.create({
  base: {
    includeFontPadding: false,
  },
});
