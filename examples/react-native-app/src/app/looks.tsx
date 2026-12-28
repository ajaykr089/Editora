import { EditoraToolbar, EditoraView, useEditora } from '@editora/react-native';
import { AIReviewModal, type AIProvider } from '@editora/react-native-ai-review';
import { Chart } from '@editora/react-native-charts';
import { Composer } from '@editora/react-native-composer';
import { applyChanges, DataGrid, type DataGridColumn } from '@editora/react-native-data-grid';
import { DocumentPreview } from '@editora/react-native-document-preview';
import { toMarkdown } from '@editora/react-native-documents/markdown';
import { createDrafts, useDraft } from '@editora/react-native-drafts';
import { BellIcon } from '@editora/react-native-icons/icons/bell';
import { CameraIcon } from '@editora/react-native-icons/icons/camera';
import { StarIcon } from '@editora/react-native-icons/icons/star';
import { Markdown } from '@editora/react-native-markdown';
import { SignatureField, type Drawing } from '@editora/react-native-signature';
import { SortableList } from '@editora/react-native-sortable';
import { Badge, Button, Heading, SegmentedControl, Switch, Text, TextField, useEditoraProps, useTheme } from '@editora/react-native-ui';
import { EditoraContent } from '@editora/react-native-viewer';
import { WorkflowEditor, type WorkflowGraph, type WorkflowStepType } from '@editora/react-native-workflow';
import { renderWorkflowIcon } from '@editora/react-native-workflow/svg';
import Storage from 'expo-sqlite/kv-store';
import { useState, type ReactNode } from 'react';
import { Modal, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Page } from '@/Page';
import { BRANDS, changeSettings, useSettings, type Brand } from '@/data/settings';

/** Every package once. A color that is chosen here has to show in each of them. */
export default function Looks() {
  const { brand } = useSettings();
  const { mode } = useTheme();
  return (
    <Page sorts>
      <SegmentedControl<Brand> label="Color of the app" options={(Object.keys(BRANDS) as Brand[]).map((value) => ({ value, label: BRANDS[value].name }))} value={brand} onChange={(next) => changeSettings({ brand: next })} />
      <Switch label="Dark" checked={mode === 'dark'} onChange={(dark) => changeSettings({ mode: dark ? 'dark' : 'light' })} />
      <Sample name="ui"><Kit /></Sample>
      <Sample name="icons"><Icons /></Sample>
      <Sample name="react-native"><Editor /></Sample>
      <Sample name="viewer"><Viewer /></Sample>
      <Sample name="markdown"><Answer /></Sample>
      <Sample name="composer"><Message /></Sample>
      <Sample name="drafts"><Kept /></Sample>
      <Sample name="charts"><Chart type="line" title="Jobs done" data={[{ label: 'Jan', value: 31 }, { label: 'Feb', value: 38 }, { label: 'Mar', value: 35 }, { label: 'Apr', value: 47 }]} height={160} /></Sample>
      <Sample name="sortable"><Order /></Sample>
      <Sample name="data-grid"><Parts /></Sample>
      <Sample name="signature"><Sign /></Sample>
      <Sample name="document-preview"><Preview /></Sample>
      <Sample name="documents"><Export /></Sample>
      <Sample name="ai-review"><Review /></Sample>
      <Sample name="workflow"><Approval /></Sample>
    </Page>
  );
}

function Sample({ name, children }: { name: string; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Heading level={3}>{name}</Heading>
      {children}
    </View>
  );
}

/** For what fills its parent. The review and the preview are made for a whole screen, so they open one. */
function Frame({ height, children }: { height: number; children: ReactNode }) {
  const { colors, radius } = useTheme();
  return <View style={{ height, borderWidth: 1, borderColor: colors.border, borderRadius: radius, overflow: 'hidden' }}>{children}</View>;
}

const TEXT = '<h2>Boiler service</h2><p>The burner is <strong>clean</strong>. See the <a href="https://example.com">manual</a>, or ask <span class="rte-mention" data-mention="true" data-mention-id="mei" contenteditable="false">@Mei</span>.</p><ul data-type="checklist"><li data-type="checklist-item" data-checked="true"><p>Gas is off</p></li><li data-type="checklist-item"><p>Flue is checked</p></li></ul>';

function Kit() {
  const [name, setName] = useState('');
  return (
    <>
      <TextField label="Name" value={name} onChangeText={setName} />
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Button>Save</Button>
        <Button variant="soft">Later</Button>
        <Button variant="outline">Cancel</Button>
        <Badge tone="primary">New</Badge>
      </View>
    </>
  );
}

function Icons() {
  const { tones } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 16 }}>
      <BellIcon />
      <CameraIcon variant="duotone" color={tones.primary.text} />
      <StarIcon variant="solid" color={tones.primary.text} />
    </View>
  );
}

function Editor() {
  const editor = useEditora({ ...useEditoraProps().editor, initialHTML: TEXT, placeholder: 'Write the report' });
  return (
    <Frame height={320}>
      <EditoraView editor={editor} />
      <EditoraToolbar editor={editor} />
    </Frame>
  );
}

const Viewer = () => <EditoraContent html={TEXT} {...useEditoraProps().viewer} />;
const Answer = () => <Markdown text={'The pressure is **1.5 bar**. See [the table](https://example.com):\n\n| Part | Value |\n|---|---|\n| Burner | `ok` |\n| Flue | clean |'} {...useEditoraProps().markdown} />;
const Message = () => <Composer {...useEditoraProps().composer} placeholder="Message to the office" onSend={() => undefined} />;

const drafts = createDrafts<string>({ storage: Storage, name: 'looks' });
function Kept() {
  const draft = useDraft(drafts, 'note');
  const [text, setText] = useState('');
  return (
    <>
      <TextField label="Kept on this phone" value={text} onChangeText={(next) => { setText(next); draft.save(next); }} />
      <Text tone="muted" size="sm">{`Draft: ${draft.status}${draft.found ? `, found "${draft.found.value}"` : ''}`}</Text>
    </>
  );
}

function Order() {
  const { colors, radius } = useTheme();
  const [parts, setParts] = useState(['Burner', 'Flue', 'Valve']);
  return (
    <SortableList
      data={parts}
      keyExtractor={(part) => part}
      getLabel={(part) => part}
      onChange={(next) => setParts(next)}
      gap={8}
      scrollEnabled={false}
      renderItem={({ item, held }) => <Text style={{ padding: 14, borderRadius: radius, overflow: 'hidden', backgroundColor: held ? colors.fill : colors.surface }}>{item}</Text>}
    />
  );
}

interface Part {
  id: string;
  part: string;
  count: number;
  price: number;
}
const COLUMNS: DataGridColumn<Part>[] = [
  { id: 'part', title: 'Part', width: 140, pin: 'start', editable: true },
  { id: 'count', title: 'Count', type: 'number', width: 100, editable: true, total: 'sum' },
  { id: 'price', title: 'Price', type: 'number', width: 120, format: { currency: 'EUR' }, editable: true, total: 'sum' },
];
function Parts() {
  const [rows, setRows] = useState<Part[]>([{ id: '1', part: 'Seal', count: 4, price: 3.2 }, { id: '2', part: 'Valve', count: 1, price: 48 }, { id: '3', part: 'Filter', count: 2, price: 12.5 }]);
  return <Frame height={300}><DataGrid columns={COLUMNS} rows={rows} onChange={(changes) => setRows((before) => applyChanges(before, changes))} toolbar={false} bottomInset={0} {...useEditoraProps().dataGrid} /></Frame>;
}

function Sign() {
  const [signature, setSignature] = useState<Drawing | null>(null);
  return <SignatureField label="Signature of the customer" value={signature} onChange={setSignature} {...useEditoraProps().signature} />;
}

const MANUAL = { data: '# Manual\n\n1. Turn off the gas\n2. Wait **ten minutes**\n\nSee [the maker](https://example.com).', name: 'manual.md' };
function Preview() {
  const [open, setOpen] = useState(false);
  const { documentPreview } = useEditoraProps();
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="soft" onPress={() => setOpen(true)}>Open the manual</Button>
      <Modal visible={open} animationType="slide" onRequestClose={close}>
        <DocumentPreview source={MANUAL} onClose={close} insets={useSafeAreaInsets()} {...documentPreview} />
      </Modal>
    </>
  );
}

function Export() {
  const [text, setText] = useState('');
  return (
    <>
      <Button variant="soft" onPress={() => setText(toMarkdown(TEXT).markdown)}>Report as Markdown</Button>
      {text ? <Text size="sm">{text}</Text> : null}
    </>
  );
}

const provider: AIProvider = {
  id: 'sample',
  async *stream() {
    yield 'This sample has no AI service.';
  },
};
function Review() {
  const [open, setOpen] = useState(false);
  const { aiReview } = useEditoraProps();
  const close = () => setOpen(false);
  return (
    <>
      <Button variant="soft" onPress={() => setOpen(true)}>Correct with AI</Button>
      <AIReviewModal visible={open} html={TEXT} provider={provider} notice="Sample: nothing is sent." onApply={close} onClose={close} insets={useSafeAreaInsets()} {...aiReview} />
    </>
  );
}

const STEPS: WorkflowStepType[] = [
  { type: 'sent', label: 'Report sent', kind: 'trigger', icon: 'bolt', tone: 'amber', group: 'Start' },
  { type: 'approve', label: 'Office approves', icon: 'approval', tone: 'blue', group: 'Steps' },
  { type: 'mail', label: 'Mail to the customer', icon: 'mail', tone: 'green', group: 'Steps' },
];
function Approval() {
  const [graph, setGraph] = useState<WorkflowGraph>({
    nodes: [{ id: 'a', type: 'sent', x: 0, y: 0 }, { id: 'b', type: 'approve', x: 0, y: 130 }, { id: 'c', type: 'mail', x: 0, y: 260 }],
    edges: [{ id: 'ab', from: 'a', to: 'b' }, { id: 'bc', from: 'b', to: 'c' }],
  });
  return <Frame height={420}><WorkflowEditor value={graph} onChange={setGraph} stepTypes={STEPS} renderIcon={renderWorkflowIcon} {...useEditoraProps().workflow} /></Frame>;
}
