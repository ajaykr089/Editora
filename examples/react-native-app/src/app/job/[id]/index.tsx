import { Stack, useLocalSearchParams } from 'expo-router';
import { JobDetails } from '@/JobDetails';
import { Page } from '@/Page';

export default function JobScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Page>
      <Stack.Screen options={{ title: `Job ${id}` }} />
      <JobDetails id={id} />
    </Page>
  );
}
