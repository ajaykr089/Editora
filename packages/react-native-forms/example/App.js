// The stage 1 test app: a long form, the same fields without a form as a control, and a form from real life.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, I18nManager, Pressable, ScrollView, StatusBar, Text, TextInput, View } from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { DraftForm, Form } from '@editora/react-native-forms';
import { createDrafts, createMemoryStorage } from '@editora/react-native-drafts';

/** Lives as long as the app. A real one takes AsyncStorage. */
const drafts = createDrafts({ storage: createMemoryStorage() });

const COUNT = 300;
/** Every field hangs on the one before, and every tenth shows up while someone types in the one after it. */
const long = {
  pages: [{
    title: '300 fields',
    fields: Array.from({ length: COUNT }, (_, index) => ({
      name: `q${index}`,
      label: `Question ${index + 1}`,
      ...(index % 10 === 4 ? { type: 'number', min: 0 } : index % 10 === 6 ? { type: 'yesno' } : index % 10 === 8 ? { type: 'choice', options: ['Good', 'Fair', 'Bad'] } : { type: 'text' }),
      ...(index % 10 === 1 && { hint: 'Appears when the next field has an answer', showIf: { [`q${index + 1}`]: { answered: true } } }),
      ...(index % 10 === 3 && { required: { [`q${index - 1}`]: { answered: true } } }),
      ...(index % 10 === 5 && { checks: [{ if: { [`q${index}`]: { is: { field: `q${index - 2}` }, answered: true } }, say: 'Same as two fields before.' }] }),
    })),
  }],
};
const COUNTRIES = 'Austria,Belgium,Bulgaria,Croatia,Cyprus,Czechia,Denmark,Estonia,Finland,France,Germany,Greece,Hungary,Ireland,Italy,Latvia,Lithuania,Luxembourg,Malta,Netherlands,Poland,Portugal,Romania,Slovakia,Slovenia,Spain,Sweden,Türkiye'.split(',');
const inspection = {
  title: 'Vehicle return',
  version: 2,
  pages: [
    { title: 'Vehicle', fields: [
      { name: 'where_is_it', type: 'picture', source: 'https://reactnative.dev/img/tiny_logo.png', description: 'The number plate is at the back', ratio: 4 },
      { name: 'plate', type: 'text', label: 'Number plate', required: true, placeholder: 'B AB 1234' },
      { name: 'country', type: 'choice', label: 'Country', options: COUNTRIES, required: true },
      { name: 'day', type: 'date', label: 'Returned on', min: 'today-14d', max: 'today', default: 'today', required: true },
      { name: 'time', type: 'time', label: 'At', min: '07:00', max: '20:00' },
      { name: 'km', type: 'number', label: 'Kilometers', min: 0, decimals: 0, required: true },
      { name: 'fuel', type: 'slider', label: 'Fuel (%)', min: 0, max: 100, step: 5, lowLabel: 'Empty', highLabel: 'Full', required: true },
      { name: 'damaged', type: 'yesno', label: 'Any damage?', required: true },
    ] },
    { title: 'Damage', showIf: { damaged: true }, fields: [
      { name: 'info', type: 'note', label: 'Before you begin', text: 'Look at the car from all sides. Every scratch longer than 2 cm counts.' },
      { name: 'where', type: 'choices', label: 'Where?', options: ['Front', 'Side', 'Back', 'Roof'], minChoices: 1, maxChoices: 3, required: true },
      { name: 'what', type: 'text', label: 'What happened?', long: true, required: true, minLength: 10 },
      { name: 'parts', type: 'list', label: 'Parts', minRows: 1, maxRows: 5, fields: [
        { name: 'part', type: 'text', label: 'Part', required: true },
        { name: 'count', type: 'number', label: 'Count', min: 1, decimals: 0 },
        { name: 'price', type: 'number', label: 'Price', min: 0, decimals: 2 },
        { name: 'sum', type: 'result', label: 'Sum', value: { multiply: ['count', 'price'] } },
      ] },
      { name: 'total', type: 'result', label: 'Total', value: { round: { sum: 'parts', of: 'sum' }, to: 2 } },
    ] },
    { title: 'Customer', fields: [
      { name: 'born', type: 'date', label: 'Date of birth', max: 'today-18y' },
      { name: 'mail', type: 'text', label: 'Email', format: 'email' },
      { name: 'service', type: 'rating', label: 'How was our service?' },
      { name: 'recommend', type: 'rating', label: 'Would you recommend us?', min: 0, max: 10, lowLabel: 'Not at all', highLabel: 'Surely' },
    ] },
  ],
};

/** The same number of plain fields. Letters should not be slower in the form than here. */
function Plain({ bottom }) {
  return (
    <ScrollView testID="plain" keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ padding: 16, paddingBottom: 360 + bottom, gap: 20 }}>
      <Text style={{ fontSize: 22, fontWeight: '600' }}>300 plain fields</Text>
      {Array.from({ length: COUNT }, (_, index) => (
        <View key={index} style={{ gap: 6 }}>
          <Text style={{ fontSize: 16, fontWeight: '600' }}>{`Question ${index + 1}`}</Text>
          <TextInput testID={`plain-${index}`} style={{ borderWidth: 1, borderColor: '#71717a', borderRadius: 10, minHeight: 48, fontSize: 16, paddingHorizontal: 12, color: '#1f2937' }} />
        </View>
      ))}
    </ScrollView>
  );
}

const PAGES = ['Long form', 'Plain fields', 'Pages'];

function Pages() {
  const insets = useSafeAreaInsets();
  const [page, setPage] = useState(0);
  const [said, setSaid] = useState('');
  const form = useRef(null);
  const started = useRef(0);
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => form.current?.back() ?? false);
    return () => back.remove();
  }, []);
  const open = useCallback((index) => {
    started.current = performance.now();
    setPage(index);
    setSaid('');
    requestAnimationFrame(() => requestAnimationFrame(() => setSaid(`Opened in ${Math.round(performance.now() - started.current)} ms`)));
  }, []);
  const read = useMemo(() => () => {
    // The last field first: the deepest way through the conditions.
    const answers = form.current?.engine.answers() ?? {};
    setSaid(JSON.stringify(answers).slice(0, 300));
  }, []);
  return (
    <View style={{ flex: 1, paddingTop: insets.top, backgroundColor: '#ffffff', direction: I18nManager.isRTL ? 'rtl' : 'ltr' }}>
      <StatusBar barStyle="dark-content" />
      <View style={{ flexDirection: 'row', paddingHorizontal: 8 }}>
        {PAGES.map((name, index) => (
          <Pressable key={name} testID={`tab-${index}`} accessibilityRole="tab" accessibilityState={{ selected: page === index }} onPress={() => open(index)} style={{ flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderColor: page === index ? '#1d4ed8' : 'transparent' }}>
            <Text style={{ color: '#1f2937', fontWeight: page === index ? '600' : '400' }}>{name}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable testID="read" onPress={read}><Text testID="said" numberOfLines={3} style={{ minHeight: 22, paddingHorizontal: 16, paddingVertical: 4, fontSize: 12, color: '#5f6673' }}>{said || 'Tap here to see the answers'}</Text></Pressable>
      {page === 0 ? <Form key="long" ref={form} form={long} bottomInset={insets.bottom} onSubmit={(answers) => setSaid(`Sent ${Object.keys(answers).length} answers`)} />
        : page === 1 ? <Plain bottom={insets.bottom} />
        : <DraftForm key="inspection" ref={form} drafts={drafts} draftKey="return-1" summary form={inspection} onDraftStatus={(status) => setSaid(`Draft: ${status}`)} bottomInset={insets.bottom} onSubmit={async (answers) => {
          await new Promise((done) => setTimeout(done, 500));
          if (answers.plate === 'X') return { errors: { plate: 'This plate is not known.' } };
          setSaid(`Sent: ${JSON.stringify(answers)}`);
        }} />}
    </View>
  );
}

export default () => <SafeAreaProvider><Pages /></SafeAreaProvider>;
