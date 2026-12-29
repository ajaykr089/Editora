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
  /** Who does it, or `null` while the office has not planned it. */
  person: string | null;
}

const steps = (...titles: string[]): Step[] => titles.map((title, index) => ({ id: String(index + 1), title, done: false }));

/** Made up. The numbers are in the ranges set aside for examples. */
const SAMPLE: Job[] = [
  {
    id: '1041', person: 'jose', title: 'Boiler service', customer: 'Harbour Bakery', address: '14 Quay Street', phone: '+1 202 555 0141', time: '08:30', hours: 2, status: 'started',
    note: 'The bakery is open. Please use the side door and keep the hall free.',
    steps: steps('Turn off the gas', 'Clean the burner', 'Check the flue', 'Measure the exhaust gas', 'Test the safety valve').map((step, index) => ({ ...step, done: index < 2 })),
  },
  {
    id: '1042', person: 'jose', title: 'Water leak in the basement', customer: 'Mei Tanaka', address: '3 Orchard Lane, 2nd floor', phone: '+1 202 555 0172', time: '11:00', hours: 1.5, status: 'planned',
    note: 'Water comes through the wall when it rains.',
    steps: steps('Find where the water comes in', 'Take photos', 'Measure the damp', 'Close the leak'),
  },
  {
    id: '1043', person: 'jose', title: 'Yearly fire alarm check', customer: 'Riverside Primary School', address: '200 Mill Road', phone: '+1 202 555 0118', time: '14:00', hours: 3, status: 'planned',
    note: 'After lessons only. Sign in at the front desk.',
    steps: steps('Tell the front desk', 'Test each detector', 'Test the sirens', 'Write down the battery dates', 'Tell the front desk it is over'),
  },
  {
    id: '1040', person: 'jose', title: 'New thermostat', customer: 'Omar Haddad', address: '77 Station Road', phone: '+1 202 555 0193', time: '07:30', hours: 0.5, status: 'done',
    note: '',
    steps: steps('Take the old one off', 'Connect the new one', 'Show how it works').map((step) => ({ ...step, done: true })),
  },
  {
    id: '1044', person: 'priya', title: 'New water heater', customer: 'Lena Novak', address: '9 Mill Road', phone: '+1 202 555 0126', time: '08:00', hours: 4, status: 'started',
    note: '', steps: steps('Drain the old heater', 'Connect the new one', 'Test for leaks'),
  },
  {
    id: '1045', person: 'priya', title: 'Blocked drain', customer: 'Corner Café', address: '31 Station Road', phone: '+1 202 555 0157', time: '13:30', hours: 1, status: 'planned',
    note: 'The café closes at three.', steps: steps('Clear the drain', 'Check the trap'),
  },
  {
    id: '1046', person: 'sam', title: 'Lights in the stairwell', customer: 'Hill House', address: '5 Hill Street', phone: '+1 202 555 0164', time: '09:00', hours: 2.5, status: 'planned',
    note: '', steps: steps('Turn off the power', 'Change the lamps', 'Set the timer'),
  },
  {
    id: '1047', person: null, title: 'Radiator stays cold', customer: 'Amara Okafor', address: '18 Garden Way', phone: '+1 202 555 0139', time: '15:00', hours: 1, status: 'planned',
    note: 'Third floor, no lift.', steps: steps('Let the air out', 'Check the valve'),
  },
  {
    id: '1048', person: null, title: 'Yearly boiler service', customer: 'Riverside Library', address: '1 Quay Street', phone: '+1 202 555 0181', time: '10:00', hours: 2, status: 'planned',
    note: '', steps: steps('Clean the burner', 'Change the seal', 'Check the flue'),
  },
];

const isJobs = (stored: unknown): stored is Job[] => Array.isArray(stored) && stored.every((job) => typeof job?.id === 'string' && Array.isArray(job.steps));
/** An older version of the app did not know who does a job, and had fewer of them. */
const complete = (stored: Job[]) => [
  ...stored.map((job) => ({ ...job, person: job.person === undefined ? (SAMPLE.find(({ id }) => id === job.id)?.person ?? null) : job.person })),
  ...SAMPLE.filter(({ id }) => !stored.some((job) => job.id === id)),
];
const jobs = keep<Job[]>('jobs', (stored) => (isJobs(stored) ? complete(stored) : SAMPLE));

export const useJobs = () => useKept(jobs);
export const useJob = (id: string) => useJobs().find((job) => job.id === id);
export const getJob = (id: string) => jobs.get().find((job) => job.id === id);
export const changeJob = (id: string, change: (job: Job) => Job) => jobs.set((all) => all.map((job) => (job.id === id ? change(job) : job)));
/** All jobs again, as the board of the office gives them. */
export const planJobs = (planned: Job[]) => jobs.set(planned);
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
