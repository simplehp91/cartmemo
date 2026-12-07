import { useColorScheme } from 'react-native';

export const light = {
  bg: '#F3EEE4',
  card: '#FFFCF7',
  ink: '#1C1916',
  muted: '#6F675E',
  line: '#E3D7C6',
  green: '#1E6B45',
  greenInk: '#F4FFF8',
  greenSoft: '#E3F2E9',
  chili: '#A33B32',
  chiliSoft: '#F8E6E2',
  amber: '#8A5A12',
  amberSoft: '#F8EFDA',
  white: '#FFFFFF',
};

export const dark = {
  bg: '#141210',
  card: '#241F1A',
  ink: '#F6F1E8',
  muted: '#B7AA9C',
  line: '#3C342C',
  green: '#8FCBAA',
  greenInk: '#102018',
  greenSoft: '#1A3328',
  chili: '#F0A89C',
  chiliSoft: '#3A2420',
  amber: '#E4C48A',
  amberSoft: '#3A2E1A',
  white: '#241F1A',
};

export type Palette = typeof light;

export function useColors(): Palette {
  const scheme = useColorScheme();
  return scheme === 'dark' ? dark : light;
}
