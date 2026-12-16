import type { ImageSourcePropType } from 'react-native';
import type { AppIconId } from './app-icon';

/** Tijori's mark in each icon theme (drawn by scripts/app-icons.py). */
export const MARKS: Record<AppIconId, ImageSourcePropType> = {
  gold: require('../assets/icons/gold-mark.png'),
  emerald: require('../assets/icons/emerald-mark.png'),
  rose: require('../assets/icons/rose-mark.png'),
  platinum: require('../assets/icons/platinum-mark.png'),
  midnight: require('../assets/icons/midnight-mark.png'),
  royal: require('../assets/icons/royal-mark.png'),
};
