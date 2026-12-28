import { Chart } from '@editora/react-native-charts';
import { useOutbox } from '@editora/react-native-drafts';
import { Alert, Button, Heading, Text } from '@editora/react-native-ui';
import { View } from 'react-native';
import { JobRow } from '@/JobRow';
import { Page } from '@/Page';
import { useJobs, WEEK } from '@/data/jobs';
import { outbox } from '@/data/outbox';

export default function Today() {
  const jobs = useJobs();
  const open = jobs.filter((job) => job.status !== 'done').sort((a, b) => a.time.localeCompare(b.time));
  const hours = open.reduce((sum, job) => sum + job.hours, 0);
  return (
    <Page bottom={false}>
      <View style={{ gap: 4 }}>
        <Heading level={1}>{open.length ? 'Your day' : 'All done'}</Heading>
        <Text tone="muted">{open.length ? `${open.length} ${open.length === 1 ? 'job' : 'jobs'} left, about ${hours} hours` : 'Nothing is left for today.'}</Text>
      </View>
      <Waiting />
      {open.map((job) => <JobRow key={job.id} job={job} />)}
      {open.length ? null : <Alert tone="success" title="Good work">Jobs that are planned for you show up here.</Alert>}
      <Chart type="bar" title="Hours this week" data={WEEK} valueSuffix=" h" height={180} />
    </Page>
  );
}

/** Reports that are not sent yet. Nobody should have to look for them. */
function Waiting() {
  const { jobs: all, online } = useOutbox(outbox);
  const jobs = all.filter((job) => job.type === 'sendReport');
  const failed = jobs.filter((job) => job.state === 'failed').length;
  if (failed) return <Alert tone="danger" title={failed === 1 ? 'A report could not be sent' : `${failed} reports could not be sent`} actions={<Button size="sm" onPress={() => outbox.retry()}>Try again</Button>} />;
  if (!jobs.length) return null;
  const what = jobs.length === 1 ? 'One report' : `${jobs.length} reports`;
  return <Alert tone={online ? 'info' : 'warning'}>{online ? `${what} on the way` : `${what} kept on this phone, and sent when there is a connection`}</Alert>;
}
