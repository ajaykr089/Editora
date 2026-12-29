import { SegmentedControl, useEditoraProps, useTheme } from '@editora/react-native-ui';
import { useWorkflowRuns, WorkflowEditor, WorkflowRunView } from '@editora/react-native-workflow';
import { renderWorkflowIcon } from '@editora/react-native-workflow/svg';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SolidHeader } from '@/SolidHeader';
import { approval, reportArrived, runs, STEPS, useApproval } from '@/data/approval';
import { useJobs } from '@/data/jobs';
import { ME } from '@/data/people';

/** The way of a report through the office. Each report that is sent starts a run, and "Run" tries it with a sample job. */
export default function Approval() {
  const params = useLocalSearchParams<{ runs?: string }>();
  const [shown, setShown] = useState<'steps' | 'runs'>(params.runs ? 'runs' : 'steps');
  const graph = useApproval();
  const jobs = useJobs();
  const { viewProps, show } = useWorkflowRuns(runs, { graph });
  const { colors } = useTheme();
  const { workflow } = useEditoraProps();
  const { bottom, left, right } = useSafeAreaInsets();
  const look = { stepTypes: STEPS, renderIcon: renderWorkflowIcon, insets: { bottom, left, right }, ...workflow };
  const sample = () => {
    reportArrived(jobs.find(({ person }) => person === ME) ?? jobs[0]);
    show(null);
    setShown('runs');
  };
  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <SolidHeader />
      <View style={{ padding: 12, alignSelf: 'center', width: '100%', maxWidth: 480 }}>
        <SegmentedControl label="What to show" options={[{ value: 'steps', label: 'Steps' }, { value: 'runs', label: 'Reports' }]} value={shown} onChange={setShown} />
      </View>
      {/* Stays there behind the reports, so that its Undo is not lost. */}
      <View style={{ flex: 1, display: shown === 'steps' ? 'flex' : 'none' }}>
        <WorkflowEditor
          value={graph}
          onChange={approval.set}
          onRun={sample}
          {...look}
        />
      </View>
      {/* Before the first report there are no values to run again with. */}
      {shown === 'runs' ? <WorkflowRunView {...viewProps} onRerun={viewProps.run ? viewProps.onRerun : sample} onEdit={() => setShown('steps')} {...look} /> : null}
    </View>
  );
}
