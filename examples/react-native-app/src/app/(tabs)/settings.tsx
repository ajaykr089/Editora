import { LayersIcon } from '@editora/react-native-icons/icons/layers';
import { Card, Heading, ListItem, RadioGroup, SegmentedControl, Separator, Switch, useToast } from '@editora/react-native-ui';
import { reloadAppAsync } from 'expo';
import { useRouter } from 'expo-router';
import { I18nManager, View } from 'react-native';
import { Page } from '@/Page';
import { resetJobs } from '@/data/jobs';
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
        <Switch
          label="Right to left"
          description="As in Arabic and Hebrew. The app starts again."
          checked={I18nManager.isRTL}
          onChange={(on) => {
            I18nManager.allowRTL(on);
            I18nManager.forceRTL(on);
            void reloadAppAsync('The direction of the text was changed');
          }}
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
          onPress={() => {
            resetJobs();
            toast.show({ message: 'The sample jobs are back', tone: 'success' });
          }}
        />
      </View>
    </Page>
  );
}
