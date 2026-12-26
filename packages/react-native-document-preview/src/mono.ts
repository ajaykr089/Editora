import { I18nManager, Platform } from 'react-native';

export const resolveMono = Platform.OS === 'ios' || Platform.OS === 'macos' ? 'Menlo' : 'monospace';

/** The first letter that is read in one direction, and whether that is from the right. */
const READ_FROM_RIGHT = /^[^A-Za-z\u00c0-\u058f\u0900-\u1fff\u3040-\ufb1c]*[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufefc]/;
/**
 * The side a line starts at: that of its own script, as in every editor. React Native swaps left and
 * right in an app that is read from the right.
 */
export const sideOf = (text: string): 'left' | 'right' => (READ_FROM_RIGHT.test(text) !== I18nManager.isRTL ? 'right' : 'left');
