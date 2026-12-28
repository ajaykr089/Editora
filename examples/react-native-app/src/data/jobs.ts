import { keep, useKept } from './storage';

export type JobStatus = 'planned' | 'started' | 'done';
export interface Step {
  id: string;
  title: string;
  done: boolean;
}
export interface Job {
  id: string;
  title: string;
  customer: string;
  address: string;
  phone: string;
  /** Hours and minutes of today, such as `08:30`. */
  time: string;
  hours: number;
  status: JobStatus;
  note: string;
  steps: Step[];
}

const steps = (...titles: string[]): Step[] => titles.map((title, index) => ({ id: String(index + 1), title, done: false }));

/** Made up. The numbers are in the ranges set aside for examples. */
const SAMPLE: Job[] = [
  {
    id: '1041', title: 'Boiler service', customer: 'Harbour Bakery', address: '14 Quay Street', phone: '+1 202 555 0141', time: '08:30', hours: 2, status: 'started',
    note: 'The bakery is open. Please use the side door and keep the hall free.',
    steps: steps('Turn off the gas', 'Clean the burner', 'Check the flue', 'Measure the exhaust gas', 'Test the safety valve').map((step, index) => ({ ...step, done: index < 2 })),
  },
  {
    id: '1042', title: 'Water leak in the basement', customer: 'Mei Tanaka', address: '3 Orchard Lane, 2nd floor', phone: '+1 202 555 0172', time: '11:00', hours: 1.5, status: 'planned',
    note: 'Water comes through the wall when it rains.',
    steps: steps('Find where the water comes in', 'Take photos', 'Measure the damp', 'Close the leak'),
  },
  {
    id: '1043', title: 'Yearly fire alarm check', customer: 'Riverside Primary School', address: '200 Mill Road', phone: '+1 202 555 0118', time: '14:00', hours: 3, status: 'planned',
    note: 'After lessons only. Sign in at the front desk.',
    steps: steps('Tell the front desk', 'Test each detector', 'Test the sirens', 'Write down the battery dates', 'Tell the front desk it is over'),
  },
  {
    id: '1040', title: 'New thermostat', customer: 'Omar Haddad', address: '77 Station Road', phone: '+1 202 555 0193', time: '07:30', hours: 0.5, status: 'done',
    note: '',
    steps: steps('Take the old one off', 'Connect the new one', 'Show how it works').map((step) => ({ ...step, done: true })),
  },
];

const isJobs = (stored: unknown): stored is Job[] => Array.isArray(stored) && stored.every((job) => typeof job?.id === 'string' && Array.isArray(job.steps));
const jobs = keep<Job[]>('jobs', (stored) => (isJobs(stored) ? stored : SAMPLE));

export const useJobs = () => useKept(jobs);
export const useJob = (id: string) => useJobs().find((job) => job.id === id);
export const changeJob = (id: string, change: (job: Job) => Job) => jobs.set((all) => all.map((job) => (job.id === id ? change(job) : job)));
/** Gives the ids, for what else is kept of them. */
export function resetJobs(): string[] {
  jobs.set(SAMPLE);
  return SAMPLE.map((job) => job.id);
}

export const STATUS = {
  planned: { name: 'Planned', tone: 'info' },
  started: { name: 'Started', tone: 'warning' },
  done: { name: 'Done', tone: 'success' },
} as const;

/** Hours worked on each day of this week. */
export const WEEK = [
  { label: 'Mon', value: 7.5 },
  { label: 'Tue', value: 6 },
  { label: 'Wed', value: 8.5 },
  { label: 'Thu', value: 7 },
  { label: 'Fri', value: 4 },
];
