import type { WorkflowRunStatus } from './run';
import type { WorkflowTone } from './types';

export interface WorkflowTheme {
  canvas: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  line: string;
  accent: string;
  /** On `accent`, and on the tones. */
  onAccent: string;
  success: string;
  danger: string;
  warning: string;
  note: string;
  noteText: string;
  tones: Record<WorkflowTone, string>;
}
export const LIGHT: WorkflowTheme = {
  canvas: '#f4f5f7',
  card: '#ffffff',
  border: '#c9ced6',
  text: '#16181d',
  muted: '#5a6270',
  line: '#7d8695',
  accent: '#2457d6',
  onAccent: '#ffffff',
  success: '#1c7a45',
  danger: '#c0322b',
  warning: '#9a5200',
  note: '#fff3c4',
  noteText: '#4a3b00',
  tones: { amber: '#a65400', blue: '#2457d6', purple: '#7a3fd1', green: '#1c7a45', red: '#c0322b', gray: '#5a6270' },
};
export const DARK: WorkflowTheme = {
  canvas: '#111318',
  card: '#1d2027',
  border: '#424957',
  text: '#f2f4f8',
  muted: '#a9b1bf',
  line: '#8e97a7',
  accent: '#86a9ff',
  onAccent: '#10131a',
  success: '#63c98c',
  danger: '#ff8f87',
  warning: '#f0b05a',
  note: '#3d3517',
  noteText: '#f6e7ae',
  tones: { amber: '#f0b05a', blue: '#86a9ff', purple: '#c09bff', green: '#63c98c', red: '#ff8f87', gray: '#a9b1bf' },
};
/** A theme by name or your own: `{ ...lightTheme, accent: '#0a7' }`. */
export type WorkflowThemeProp = 'light' | 'dark' | WorkflowTheme;
export const themeOf = (theme: WorkflowThemeProp | undefined, scheme: string | null | undefined): WorkflowTheme =>
  typeof theme === 'object' ? theme : (theme ?? scheme) === 'dark' ? DARK : LIGHT;

export const statusColor = (status: WorkflowRunStatus, theme: WorkflowTheme): string =>
  status === 'success' ? theme.success : status === 'error' ? theme.danger : status === 'warning' || status === 'waiting' ? theme.warning : status === 'running' ? theme.accent : theme.muted;
