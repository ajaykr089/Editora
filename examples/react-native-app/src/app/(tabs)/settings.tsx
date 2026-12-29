import { LayersIcon } from '@editora/react-native-icons/icons/layers';
import { Card, Heading, ListItem, RadioGroup, SegmentedControl, Separator, useToast } from '@editora/react-native-ui';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { Page } from '@/Page';
import { resetApproval } from '@/data/approval';
import { resetChats } from '@/data/chat';
import { resetCosts } from '@/data/costs';
import { resetJobs } from '@/data/jobs';
import { outbox } from '@/data/outbox';
import { resetReports } from '@/data/reports';
import { BRANDS, changeSettings, useSettings, type Brand, type Mode } from '@/data/settings';

const MODES = [{ value: 'system', label: 'As the phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }] as const;

export default function Settings() {
  const { mode, brand } = useSettings();
  const router = useRouter();
  const toast = useToast();
  return (
    <Page bottom={false}>
      <Card>
        <Heading level={3}>Look</Heading>
        <SegmentedControl<Mode> label="Light or dark" options={MODES} value={mode} onChange={(next) => changeSettings({ mode: next })} />
        <RadioGroup<Brand>
          label="Color of the app"
          options={(Object.keys(BRANDS) as Brand[]).map((value) => ({ value, label: BRANDS[value].name }))}
          value={brand}
          onChange={(next) => changeSettings({ brand: next })}
        />
      </Card>
      <View>
        <ListItem title="All packages" description="Each package once, in the look chosen here" leading={LayersIcon} onPress={() => router.push('/looks')} />
        <Separator />
        <ListItem
          title="Start again with the sample jobs"
          description="What you ticked and changed is lost"
          tone="danger"
          trailing={null}
          onPress={async () => {
            await outbox.clear();
            const ids = resetJobs();
            await resetReports(ids);
            resetChats(ids);
            resetCosts();
            resetApproval();
            toast.show({ message: 'The sample jobs are back', tone: 'success' });
          }}
        />
      </View>
    </Page>
  );
}
