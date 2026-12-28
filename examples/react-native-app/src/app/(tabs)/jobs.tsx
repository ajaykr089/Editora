import { SegmentedControl, Text } from '@editora/react-native-ui';
import { useState } from 'react';
import { JobRow } from '@/JobRow';
import { Page } from '@/Page';
import { STATUS, useJobs, type JobStatus } from '@/data/jobs';

const CHOICES = [{ value: 'all', label: 'All' }, ...(['planned', 'started', 'done'] as const).map((value) => ({ value, label: STATUS[value].name }))] as const;

export default function Jobs() {
  const [shown, setShown] = useState<JobStatus | 'all'>('all');
  const jobs = useJobs().filter((job) => shown === 'all' || job.status === shown);
  return (
    <Page bottom={false}>
      <SegmentedControl<JobStatus | 'all'> label="Which jobs" options={CHOICES} value={shown} onChange={setShown} />
      {jobs.map((job) => <JobRow key={job.id} job={job} />)}
      {jobs.length ? null : <Text tone="muted" style={{ textAlign: 'center', paddingVertical: 32 }}>No jobs here.</Text>}
    </Page>
  );
}
