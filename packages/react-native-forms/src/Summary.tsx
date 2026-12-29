import { Text, View } from 'react-native';
import { useField, useFormContext, type FormContext } from './context';
import { isStill } from './engine';
import { Names, placeText, Signed, Tiles } from './capture';
import { bold, Button, nameOf, small, words } from './parts';
import type { FileAnswer, LocationAnswer, SignatureAnswer } from './types';

/** An answer as people read it. */
function textOf(id: string, form: FormContext): string {
  const { field, value, options } = form.engine.state(id);
  if (value === undefined) return '';
  if (field.type === 'yesno') return value ? form.labels.yes : form.labels.no;
  if (field.type === 'choice' || field.type === 'choices') {
    const chosen = Array.isArray(value) ? value : [value];
    return !options ? chosen.join(', ') : options.filter((option) => chosen.includes(option.value)).map((option) => option.label).join(', ');
  }
  if (field.type === 'location') return placeText(value as LocationAnswer, form);
  if (field.type === 'date') return form.writeDay(value as string);
  if (field.type === 'time') return form.writeTime(value as string);
  if (field.type === 'rating') return form.labels.rated(form.write(value), form.write(field.max ?? 5));
  return typeof value === 'number' ? form.write(value) : String(value);
}

/** Answers that are not a text. */
function drawnOf(id: string, form: FormContext) {
  const { field, value } = form.engine.state(id);
  if (!value) return null;
  if (field.type === 'photo') return <Tiles files={value as FileAnswer[]} form={form} id={`summary-${id}`} />;
  if (field.type === 'file') return <Names files={value as FileAnswer[]} form={form} id={`summary-${id}`} />;
  return field.type === 'signature' ? <Signed value={value as SignatureAnswer} form={form} /> : null;
}

/** Draws again when the options of a server arrive. */
function Line({ id }: { id: string }) {
  const form = useFormContext();
  const state = useField(id);
  return (
    <View accessible={!['photo', 'signature'].includes(state.field.type)} testID={`summary-${id}`} style={{ gap: 2 }}>
      <Text style={small(form.look)}>{nameOf(state)}</Text>
      {drawnOf(id, form) ?? <Text style={words(form.look)}>{textOf(id, form) || form.labels.unanswered}</Text>}
    </View>
  );
}

function Lines({ ids }: { ids: string[] }) {
  const form = useFormContext();
  const { look, engine, labels } = form;
  return (
    <>
      {ids.map((id) => {
        const state = engine.state(id);
        if (!state.visible || isStill(state.field)) return null;
        if (state.field.type === 'list') {
          return (
            <View key={id} style={{ gap: 8 }}>
              <Text style={small(look)}>{nameOf(state)}</Text>
              {state.rows?.length ? state.rows.map((row, index) => (
                <View key={row} accessibilityLabel={labels.row(nameOf(state), index + 1)} style={{ gap: 10, borderStartWidth: 3, borderColor: look.colors.border, paddingStart: 12 }}>
                  <Lines ids={engine.fieldsOf(id, row)} />
                </View>
              )) : <Text style={words(look)}>{labels.unanswered}</Text>}
            </View>
          );
        }
        return <Line key={id} id={id} />;
      })}
    </>
  );
}

/** All answers before they are sent, each page with a way back to it. */
export function Summary({ onChange }: { onChange(page: number): void }) {
  const { look, engine, labels } = useFormContext();
  return (
    <>
      {engine.pages().map((page, index) => (page.visible && page.ids.some((id) => engine.state(id).visible && !isStill(engine.state(id).field)) ? (
        <View key={index} style={{ gap: 12, paddingBottom: 16, marginBottom: 16, borderBottomWidth: 1, borderColor: look.colors.border }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <Text accessibilityRole="header" style={bold(look, { flexShrink: 1, color: look.colors.text, fontSize: look.fontSize + 2 })}>{page.title}</Text>
            <Button look={look} testID={`change-${index}`} label={labels.change} spoken={[labels.change, page.title].filter(Boolean).join(', ')} onPress={() => onChange(index)} />
          </View>
          <Lines ids={page.ids} />
        </View>
      ) : null))}
    </>
  );
}
