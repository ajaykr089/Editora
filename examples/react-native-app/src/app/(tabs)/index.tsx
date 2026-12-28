import { Chart } from '@editora/react-native-charts';
import { Alert, Heading, Text } from '@editora/react-native-ui';
import { View } from 'react-native';
import { JobRow } from '@/JobRow';
import { Page } from '@/Page';
import { useJobs, WEEK } from '@/data/jobs';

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
      {open.map((job) => <JobRow key={job.id} job={job} />)}
      {open.length ? null : <Alert tone="success" title="Good work">Jobs that are planned for you show up here.</Alert>}
      <Chart type="bar" title="Hours this week" data={WEEK} valueSuffix=" h" height={180} />
    </Page>
  );
}
