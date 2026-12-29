import { Chart } from '@editora/react-native-charts';
import { ColumnsIcon } from '@editora/react-native-icons/icons/columns';
import { TableIcon } from '@editora/react-native-icons/icons/table';
import { WorkflowIcon } from '@editora/react-native-icons/icons/workflow';
import { Alert, Button, Card, ListItem, Separator } from '@editora/react-native-ui';
import { useRouter } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { View } from 'react-native';
import { Page } from '@/Page';
import { Columns } from '@/wide';
import { runs } from '@/data/approval';
import { costOf, daysOf, hoursOf, useHours, useParts, weekday } from '@/data/costs';
import { useJobs } from '@/data/jobs';
import { CREW } from '@/data/people';

const dollars = (value: number) => value.toLocaleString([], { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** For those who plan the work. The charts are made from the rows in "Parts and hours". */
export default function Office() {
  const router = useRouter();
  const jobs = useJobs();
  const hours = useHours();
  const parts = useParts();
  const waiting = useSyncExternalStore(runs.subscribe, runs.get, runs.get).runs.filter(({ outcome }) => outcome === 'waiting').length;
  const days = daysOf(hours);
  const open = jobs.filter((job) => !job.person).length;
  const costs = jobs
    .map((job) => ({ label: job.title, value: costOf(parts.filter((part) => part.jobId === job.id)) }))
    .filter(({ value }) => value)
    .sort((a, b) => b.value - a.value);
  return (
    <Page bottom={false} wide>
      {waiting ? (
        <Alert tone="info" title={waiting === 1 ? 'A report waits for your approval' : `${waiting} reports wait for your approval`} actions={<Button size="sm" onPress={() => router.push({ pathname: '/office/approval', params: { runs: '1' } })}>Look at it</Button>} />
      ) : null}
      <Columns>
        <Card>
          <View>
            <ListItem title="Plan" description={open ? `${open} ${open === 1 ? 'job has' : 'jobs have'} nobody yet` : 'Every job has somebody'} leading={ColumnsIcon} onPress={() => router.push('/office/plan')} />
            <Separator />
            <ListItem title="Parts and hours" description="What it cost, also as an Excel file" leading={TableIcon} onPress={() => router.push('/office/costs')} />
            <Separator />
            <ListItem title="After a report is sent" description="Who approves it, and what happens then" leading={WorkflowIcon} onPress={() => router.push('/office/approval')} />
          </View>
        </Card>
        <Chart type="bar" stacked title="Hours by day" valueSuffix=" h" height={220} series={CREW.map(({ id, label }) => ({ name: label, data: days.map((day) => ({ label: weekday(day), value: hoursOf(hours, id, day) })) }))} />
        <Chart type="donut" title="Jobs of today" data={CREW.map(({ id, label }) => ({ label, value: jobs.filter((job) => job.person === id).length }))} height={200} />
        <Chart type="bar" horizontal title="Parts by job" formatValue={dollars} showValues data={costs} />
      </Columns>
    </Page>
  );
}
