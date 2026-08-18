import { Platform } from 'react-native';

/** 역 전광판을 본뜬 어두운 색 팔레트. */
export const theme = {
  color: {
    background: '#080C0A',
    panel: '#0D1410',
    panelEdge: '#1C2A22',
    card: '#111A15',
    led: '#39FF7A',
    ledDim: '#1C7A3C',
    ledMuted: '#0F3D20',
    amber: '#FFB627',
    amberDim: '#7A5410',
    red: '#FF4D4D',
    text: '#E8F5EC',
    textDim: '#7C9086',
    textFaint: '#4A5A52',
    white: '#FFFFFF',
  },
  radius: { sm: 6, md: 12, lg: 18, pill: 999 },
  space: (n: number) => n * 4,
  font: {
    mono: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) as string,
  },
} as const;

/** LED 글자에 쓰는 발광 효과. */
export function glow(color: string, radius = 8) {
  return {
    textShadowColor: color,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: radius,
  } as const;
}
