import { Text, View } from 'react-native';
import { Names, Signed, Tiles } from './capture';
import { useField, useFormContext, type FormContext } from './context';
import { isStill } from './engine';
import { fits } from './fits';
import { bold, Button, nameOf, small, words } from './parts';
import { isAnswered } from './rules';
import { filesOf, textOf } from './text';
import type { FieldState, SignatureAnswer } from './types';

/** Answers that are not a text. */
function drawnOf({ id, field, value }: FieldState, form: FormContext) {
  const files = field.type === 'photo' || field.type === 'file' ? filesOf(value) : [];
  if (files.length) return field.type === 'photo' ? <Tiles files={files} form={form} id={`summary-${id}`} /> : <Names files={files} form={form} id={`summary-${id}`} />;
  // Of an older form, this can be the answer of another kind of field.
  return field.type === 'signature' && fits(field, value) ? <Signed value={value as SignatureAnswer} form={form} /> : null;
}

/** Draws again when the options of a server arrive. */
function Line({ id }: { id: string }) {
  const form = useFormContext();
  const state = useField(id);
  return (
    <View accessible={!['photo', 'signature'].includes(state.field.type)} testID={`summary-${id}`} style={{ gap: 2 }}>
      <Text style={small(form.look)}>{nameOf(state)}</Text>
      {drawnOf(state, form) ?? <Text style={words(form.look)}>{textOf({ ...state, options: state.options ?? form.known?.(state.field) }, form) || form.labels.unanswered}</Text>}
    </View>
  );
}

const isShown = ({ visible, field, value, rows }: FieldState, { onlyAnswered }: FormContext) => visible && !isStill(field) && (!onlyAnswered || (field.type === 'list' ? !!rows?.length : isAnswered(value)));

function Lines({ ids }: { ids: string[] }) {
  const form = useFormContext();
  const { look, engine, labels } = form;
  return (
    <>
      {ids.map((id) => {
        const state = engine.state(id);
        if (!isShown(state, form)) return null;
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

/** All answers, page by page. With `onChange`, before they are sent: each page has a way back to it. */
export function Summary({ onChange }: { onChange?(page: number): void }) {
  const form = useFormContext();
  const { look, engine, labels } = form;
  const pages = engine.pages().map((page, index) => ({ ...page, index })).filter((page) => page.visible && page.ids.some((id) => isShown(engine.state(id), form)));
  return (
    <>
      {pages.map(({ index, title, ids }, at) => (
        <View key={index} style={{ gap: 12, ...((onChange || at < pages.length - 1) && { paddingBottom: 16, marginBottom: 16, borderBottomWidth: 1, borderColor: look.colors.border }) }}>
          {title || onChange ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <Text accessibilityRole="header" style={bold(look, { flexShrink: 1, color: look.colors.text, fontSize: look.fontSize + 2 })}>{title}</Text>
              {onChange ? <Button look={look} testID={`change-${index}`} label={labels.change} spoken={[labels.change, title].filter(Boolean).join(', ')} onPress={() => onChange(index)} /> : null}
            </View>
          ) : null}
          <Lines ids={ids} />
        </View>
      ))}
    </>
  );
}
