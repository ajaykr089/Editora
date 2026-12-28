// An editor for the steps an article goes through. Runs in Expo Go: `npx expo install react-native-svg react-native-safe-area-context`.
import { useState } from 'react';
import { StatusBar, useColorScheme, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { WorkflowEditor } from '@editora/react-native-workflow';
import { renderWorkflowIcon } from '@editora/react-native-workflow/svg';

// Outside of the component: the same list in every render.
const STEPS = [
  { type: 'sent', label: 'Article sent in', description: 'When a writer presses Send', icon: 'bolt', tone: 'amber', kind: 'trigger', group: 'Triggers' },
  { type: 'time', label: 'Every morning', description: 'At 9:00', icon: 'calendar', tone: 'amber', kind: 'trigger', group: 'Triggers' },
  { type: 'check', label: 'Check the text', description: 'Tone, spelling and links', icon: 'sparkles', tone: 'purple', group: 'Text', errorHandling: true },
  { type: 'a11y', label: 'Check pictures', description: 'Each has a text', icon: 'accessibility', tone: 'purple', group: 'Text' },
  { type: 'if', label: 'If', description: 'Two ways to go on', icon: 'branch', tone: 'blue', kind: 'condition', group: 'Flow' },
  { type: 'wait', label: 'Wait', description: 'Hours or days', icon: 'clock', tone: 'gray', group: 'Flow' },
  { type: 'approve', label: 'Ask an editor', description: 'Waits for an answer', icon: 'approval', tone: 'green', group: 'People' },
  { type: 'back', label: 'Back to the writer', description: 'With what to change', icon: 'undo', tone: 'red', group: 'People' },
  { type: 'publish', label: 'Publish', description: 'On the website', icon: 'globe', tone: 'blue', group: 'Results' },
  { type: 'mail', label: 'Send newsletter', description: 'To all readers', icon: 'mail', tone: 'blue', group: 'Results' },
];
const START = {
  nodes: [
    { id: 'sent', type: 'sent', x: 40, y: 40 },
    { id: 'check', type: 'check', x: 40, y: 160, onError: { then: 'branch' } },
    { id: 'good', type: 'if', label: 'Score above 70?', description: 'Yes or no', x: 40, y: 280 },
    { id: 'approve', type: 'approve', x: 40, y: 420 },
    { id: 'back', type: 'back', x: 340, y: 420 },
    { id: 'publish', type: 'publish', x: 40, y: 540 },
    { id: 'mail', type: 'mail', x: 40, y: 660, disabled: true },
  ],
  edges: [
    { id: 'e1', from: 'sent', to: 'check' },
    { id: 'e2', from: 'check', to: 'good' },
    { id: 'e3', from: 'good', to: 'approve', label: 'Yes', tone: 'success' },
    { id: 'e4', from: 'good', to: 'back', label: 'No', tone: 'danger' },
    { id: 'e5', from: 'approve', to: 'publish' },
    { id: 'e6', from: 'publish', to: 'mail', dashed: true },
  ],
  notes: [{ id: 'n1', x: 340, y: 40, text: 'Ask the team which score is good enough.' }],
};

function Editor() {
  const [workflow, setWorkflow] = useState(START);
  const { top, ...insets } = useSafeAreaInsets();
  const isDark = useColorScheme() === 'dark';
  return (
    <View style={{ flex: 1, paddingTop: top, backgroundColor: isDark ? '#111318' : '#f4f5f7' }}>
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <WorkflowEditor value={workflow} onChange={setWorkflow} stepTypes={STEPS} renderIcon={renderWorkflowIcon} insets={insets} />
    </View>
  );
}
export default () => <SafeAreaProvider><Editor /></SafeAreaProvider>;
