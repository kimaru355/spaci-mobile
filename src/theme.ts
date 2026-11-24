import { useColorScheme } from 'react-native';

export type Theme = {
  bg: string;
  card: string;
  text: string;
  muted: string;
  border: string;
  primary: string;
  onPrimary: string;
  danger: string;
  track: string;
  chip: string;
  warnBg: string;
  dark: boolean;
};

const light: Theme = {
  bg: '#f4f6fa',
  card: '#ffffff',
  text: '#13161c',
  muted: '#667085',
  border: '#e4e7ec',
  primary: '#2f6bff',
  onPrimary: '#ffffff',
  danger: '#d92d20',
  track: '#e9edf5',
  chip: '#e9edf5',
  warnBg: '#fff6e5',
  dark: false,
};

const dark: Theme = {
  bg: '#0e1116',
  card: '#181c24',
  text: '#f2f4f7',
  muted: '#98a2b3',
  border: '#272d38',
  primary: '#5b8cff',
  onPrimary: '#0b1020',
  danger: '#f97066',
  track: '#262c38',
  chip: '#262c38',
  warnBg: '#3a2f14',
  dark: true,
};

export function useTheme(): Theme {
  return useColorScheme() === 'dark' ? dark : light;
}
