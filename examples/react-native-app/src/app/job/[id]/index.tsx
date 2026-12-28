import { MapPinIcon } from '@editora/react-native-icons/icons/map-pin';
import { MessageCircleIcon } from '@editora/react-native-icons/icons/message-circle';
import { PhoneIcon } from '@editora/react-native-icons/icons/phone';
import { Alert, Badge, Button, Card, Checkbox, Heading, ListItem, Progress, Separator, Text, useToast } from '@editora/react-native-ui';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Linking, View } from 'react-native';
import { FilesCard } from '@/FilesCard';
import { Page } from '@/Page';
import { ReportCard } from '@/ReportCard';
import { changeJob, STATUS, useJob } from '@/data/jobs';
import { takeBack } from '@/data/outbox';
import { changeReport, getReport } from '@/data/reports';

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const job = useJob(id);
  const toast = useToast();
  const router = useRouter();
  if (!job) return <Page><Alert tone="warning" title="This job is not there any more" /></Page>;

  const done = job.steps.filter((step) => step.done).length;
  const { name, tone } = STATUS[job.status];
  const open = (url: string) => Linking.openURL(url).catch(() => toast.show({ message: 'No app on this phone can open it', tone: 'warning' }));
  const tick = (id: string, done: boolean) => {
    changeJob(job.id, (before) => ({ ...before, status: 'started', steps: before.steps.map((step) => (step.id === id ? { ...step, done } : step)) }));
    // The customer signed the list as it was.
    if (getReport(job.id).signature) changeReport(job.id, { signature: null });
  };

  return (
    <Page>
      <Stack.Screen options={{ title: `Job ${job.id}` }} />
      <View style={{ gap: 8, alignItems: 'flex-start' }}>
        <Badge tone={tone}>{name}</Badge>
        <Heading level={1}>{job.title}</Heading>
        <Text tone="muted">{`${job.time}, about ${job.hours} ${job.hours === 1 ? 'hour' : 'hours'}`}</Text>
      </View>
      {job.note ? <Alert tone="info">{job.note}</Alert> : null}
      <Card>
        <Heading level={3}>{job.customer}</Heading>
        <View>
          <ListItem title={job.address} leading={MapPinIcon} onPress={() => open(`https://maps.google.com/?q=${encodeURIComponent(job.address)}`)} />
          <Separator />
          <ListItem title={job.phone} leading={PhoneIcon} onPress={() => open(`tel:${job.phone.replace(/ /g, '')}`)} />
        </View>
      </Card>
      <Card>
        <Heading level={3}>Checklist</Heading>
        <Progress value={done / job.steps.length} label={`${done} of ${job.steps.length} done`} />
        {job.steps.map((step) => (
          <Checkbox
            key={step.id}
            label={step.title}
            checked={step.done}
            disabled={job.status === 'done'}
            onChange={(checked) => tick(step.id, checked)}
          />
        ))}
      </Card>
      <ReportCard jobId={job.id} />
      <FilesCard jobId={job.id} />
      <Button variant="soft" icon={MessageCircleIcon} onPress={() => router.push({ pathname: '/job/[id]/chat', params: { id: job.id } })}>Write to the office</Button>
      {job.status === 'done' ? (
        <Button
          variant="ghost"
          onPress={async () => {
            await takeBack(job.id);
            changeReport(job.id, { sentAt: null });
            changeJob(job.id, (before) => ({ ...before, status: 'started' }));
          }}
        >
          Open the job again
        </Button>
      ) : null}
    </Page>
  );
}
