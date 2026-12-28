import { Badge, Card, Text, useTheme } from '@editora/react-native-ui';
import { MapPinIcon } from '@editora/react-native-icons/icons/map-pin';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { STATUS, type Job } from '@/data/jobs';

/** `onPress` in place of opening the job on a screen of its own. */
export function JobRow({ job, selected, onPress }: { job: Job; selected?: boolean; onPress?: () => void }) {
  const router = useRouter();
  const { colors } = useTheme();
  const { name, tone } = STATUS[job.status];
  return (
    <Card onPress={onPress ?? (() => router.push({ pathname: '/job/[id]', params: { id: job.id } }))} label={`${job.time}, ${job.title}, ${job.customer}, ${name}`} style={selected ? { borderColor: colors.primary } : undefined}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text tone="muted" size="sm" style={{ flex: 1 }}>{job.time}</Text>
        <Badge tone={tone}>{name}</Badge>
      </View>
      <View style={{ gap: 2 }}>
        <Text weight="bold" size="lg">{job.title}</Text>
        <Text>{job.customer}</Text>
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <MapPinIcon size={16} />
        <Text tone="muted" size="sm" style={{ flex: 1 }}>{job.address}</Text>
      </View>
    </Card>
  );
}
