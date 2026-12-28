import { useSyncExternalStore } from 'react';
import { ActivityIndicator, Text, useColorScheme, View } from 'react-native';
import type { FormJob, FormOutbox, SendingForm } from './outbox';
import { bold, box, Button, small } from './parts';
import { createLook, type FormTheme } from './theme';

export interface SendingLabels {
  untitled: string;
  offline: string;
  waiting: string;
  /** While the answers themselves are sent. */
  sending: string;
  photo(number: number, count: number): string;
  notSent: string;
  retry: string;
  change: string;
  remove: string;
}
const LABELS: SendingLabels = {
  untitled: 'Form', offline: 'Waits for a connection', waiting: 'Waits to be sent', sending: 'Sending…', photo: (number, count) => `Sending file ${number} of ${count}`,
  notSent: 'Not sent', retry: 'Try again', change: 'Open', remove: 'Delete',
};

export interface SendingListProps {
  outbox: FormOutbox;
  /** The types of jobs that are forms. Default: all that were added by `sendLater`. */
  types?: string[];
  /** Opens a form that could not be sent, to change it. See `answersOf`. Without it there is no such button. */
  onOpen?: (job: FormJob) => void;
  /** Deletes a form that could not be sent. Ask first: its answers are gone then. Without it there is no such button. */
  onRemove?: (job: FormJob) => void;
  labels?: Partial<SendingLabels>;
  theme?: FormTheme;
  colorScheme?: 'light' | 'dark';
}

const isForm = ({ payload }: FormJob) => Array.isArray((payload as SendingForm | undefined)?.places);

/** The forms that are not sent yet, each with how far it is. Nothing when there are none. */
export function SendingList({ outbox, types, onOpen, onRemove, labels: given, theme, colorScheme }: SendingListProps) {
  const { jobs, online } = useSyncExternalStore(outbox.subscribe, outbox.getState, outbox.getState);
  const system = useColorScheme();
  const look = createLook((colorScheme ?? system) === 'dark', theme);
  const labels = { ...LABELS, ...given };
  const forms = jobs.filter((job) => (types ? types.includes(job.type) : isForm(job)));
  if (!forms.length) return null;
  return (
    <View style={{ gap: 10 }}>
      {forms.map((job) => {
        const { title = labels.untitled, places } = job.payload as SendingForm;
        const running = job.state === 'running';
        const failed = job.state === 'failed';
        const done = running ? job.progress ?? 0 : 0;
        // Rounded to two digits by the outbox, so a little is added before the parts are counted.
        const part = Math.floor(done * (places.length + 1) + 0.01) + 1;
        const status = failed ? [labels.notSent, job.error].filter(Boolean).join(': ') : running ? (part <= places.length ? labels.photo(part, places.length) : labels.sending) : online ? labels.waiting : labels.offline;
        return (
          <View key={job.id} testID={`sending-${job.id}`} style={{ ...box(look, { error: failed }), gap: 6 }}>
            <View accessible accessibilityLabel={`${title}, ${status}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={bold(look)}>{title}</Text>
                <Text accessibilityLiveRegion={failed ? 'polite' : 'none'} style={small(look, failed ? { color: look.colors.dangerText } : undefined)}>{status}</Text>
              </View>
              {running ? <ActivityIndicator color={look.colors.primaryText} /> : null}
            </View>
            {running ? <View style={{ height: 4, borderRadius: 2, overflow: 'hidden', backgroundColor: look.colors.pressed }}><View style={{ height: 4, width: `${Math.round(done * 100)}%`, backgroundColor: look.colors.primaryText }} /></View> : null}
            {failed ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginStart: -12 }}>
                <Button look={look} testID={`retry-${job.id}`} label={labels.retry} spoken={`${labels.retry}, ${title}`} onPress={() => void outbox.retry(job.id)} />
                {onOpen ? <Button look={look} testID={`reopen-${job.id}`} label={labels.change} spoken={`${labels.change}, ${title}`} onPress={() => onOpen(job)} /> : null}
                {onRemove ? <Button look={look} danger testID={`delete-${job.id}`} label={labels.remove} spoken={`${labels.remove}, ${title}`} onPress={() => onRemove(job)} /> : null}
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
