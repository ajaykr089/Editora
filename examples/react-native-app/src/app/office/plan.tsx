import { SortableBoard, useSortableActions, type SortableColumn } from '@editora/react-native-sortable';
import { Badge, Text, useTheme, useToast } from '@editora/react-native-ui';
import { useRouter } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SolidHeader } from '@/SolidHeader';
import { planJobs, STATUS, useJobs, type Job } from '@/data/jobs';
import { CREW } from '@/data/people';

type Column = SortableColumn<Job> & { title: string };
/** More than this is not a day. */
const DAY = 8;

/** Hold a job to give it to somebody else, or to change the order. A job that is done stays where it is. */
export default function Plan() {
  const jobs = useJobs();
  const router = useRouter();
  const toast = useToast();
  const { colors, radius } = useTheme();
  const { bottom, left, right } = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const columns = useMemo<Column[]>(
    () => [{ id: 'nobody', label: 'Nobody yet' }, ...CREW].map(({ id, label }) => ({ id, title: label, items: jobs.filter((job) => (job.person ?? 'nobody') === id) })),
    [jobs],
  );
  // All four beside each other where they fit, or a part of the next one, which says that there is more.
  const room = width - left - right - 32 - 3 * 12;
  const columnWidth = room / 4 >= 185 ? room / 4 : Math.min(300, width * 0.78);

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SolidHeader />
      <SortableBoard
        columns={columns}
        keyExtractor={(job) => job.id}
        getLabel={(job) => `${job.time}, ${job.title}`}
        canDrag={(job) => job.status !== 'done'}
        isFixed={(job) => job.status === 'done'}
        onChange={(next, move) => {
          const before = jobs;
          planJobs(next.flatMap((column) => column.items.map((job) => ({ ...job, person: column.id === 'nobody' ? null : column.id }))));
          const to = next.find(({ id }) => id === move.to.list);
          if (move.from.list !== move.to.list && to) toast.show({ message: `${move.item.title}: ${to.title}`, tone: 'success', action: { label: 'Undo', onPress: () => planJobs(before) } });
        }}
        columnWidth={columnWidth}
        columnStyle={{ padding: 10, borderRadius: radius + 4, backgroundColor: colors.fill }}
        scrollProps={{ contentContainerStyle: { padding: 16, paddingBottom: 16 + bottom } }}
        renderColumnHeader={(column) => {
          const hours = column.items.reduce((sum, job) => sum + job.hours, 0);
          return (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 4, paddingBottom: 10 }}>
              <Text weight="bold" numberOfLines={1} accessibilityRole="header" style={{ flex: 1 }}>{column.title}</Text>
              <Badge tone={column.id !== 'nobody' && hours > DAY ? 'warning' : 'neutral'}>{`${hours} h`}</Badge>
            </View>
          );
        }}
        renderEmpty={() => <Text tone="muted" style={{ padding: 16, textAlign: 'center' }}>Put a job here</Text>}
        renderItem={({ item: job, held }) => (
          <Card job={job} held={held} onPress={() => router.push({ pathname: '/job/[id]', params: { id: job.id } })} />
        )}
      />
    </View>
  );
}

function Card({ job, held, onPress }: { job: Job; held: boolean; onPress: () => void }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[job.time, job.title, job.customer, STATUS[job.status].name].join(', ')}
      // To move it with a screen reader, which finds only this button.
      {...useSortableActions()}
      style={{ gap: 4, padding: 12, borderRadius: radius, borderWidth: 1, borderColor: held ? colors.primary : colors.border, backgroundColor: colors.surface }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text size="sm" tone="muted" style={{ flex: 1 }}>{`${job.time}, ${job.hours} h`}</Text>
        <Badge tone={STATUS[job.status].tone}>{STATUS[job.status].name}</Badge>
      </View>
      <Text weight="bold">{job.title}</Text>
      <Text size="sm" tone="muted">{job.customer}</Text>
    </Pressable>
  );
}
