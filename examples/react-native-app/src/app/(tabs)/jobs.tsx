import { SegmentedControl, Text, useTheme } from '@editora/react-native-ui';
import { useState } from 'react';
import { View } from 'react-native';
import { JobDetails } from '@/JobDetails';
import { JobRow } from '@/JobRow';
import { Page } from '@/Page';
import { useWide } from '@/wide';
import { STATUS, useJobs, type JobStatus } from '@/data/jobs';

const CHOICES = [{ value: 'all', label: 'All' }, ...(['planned', 'started', 'done'] as const).map((value) => ({ value, label: STATUS[value].name }))] as const;

/** A list on a phone. On a tablet the job that was chosen is beside it. */
export default function Jobs() {
  const [shown, setShown] = useState<JobStatus | 'all'>('all');
  const [chosen, setChosen] = useState<string>();
  const wide = useWide();
  const { colors } = useTheme();
  const jobs = useJobs().filter((job) => shown === 'all' || job.status === shown).sort((a, b) => a.time.localeCompare(b.time));
  const beside = jobs.find(({ id }) => id === chosen) ?? jobs[0];
  const list = (
    <Page bottom={false}>
      <SegmentedControl<JobStatus | 'all'> label="Which jobs" options={CHOICES} value={shown} onChange={setShown} />
      {jobs.map((job) => <JobRow key={job.id} job={job} selected={wide && job === beside} onPress={wide ? () => setChosen(job.id) : undefined} />)}
      {jobs.length ? null : <Text tone="muted" style={{ textAlign: 'center', paddingVertical: 32 }}>No jobs here.</Text>}
    </Page>
  );
  if (!wide) return list;
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ width: 340, borderEndWidth: 1, borderColor: colors.border }}>{list}</View>
      <View style={{ flex: 1 }}>{beside ? <Page key={beside.id} bottom={false}><JobDetails id={beside.id} /></Page> : null}</View>
    </View>
  );
}
