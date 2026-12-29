import { useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Image, Linking, Modal, Pressable, Text, View } from 'react-native';
import type { FormContext } from './context';
import { isNoAccess } from './device';
import { MOST_FILES } from './files';
import { box, Button, small, spoken, words, type Part } from './parts';
import { readableOn } from './color';
import type { FileAnswer, LocationAnswer, SignatureAnswer } from './types';

/** For a field whose part of the phone the app does not offer, such as an older app that shows a newer form. */
export const NotHere = ({ form: { look, labels } }: { form: FormContext }) => <Text style={small(look)}>{labels.notHere}</Text>;

/** Something of the phone that takes a while and can fail. */
function useAsking(form: FormContext, id: string) {
  const [asking, setAsking] = useState(false);
  const [trouble, setTrouble] = useState<'access' | 'failed' | null>(null);
  const busy = useRef(false);
  const fail = (error: unknown) => {
    const kind = isNoAccess(error) ? 'access' : 'failed';
    if (kind === 'failed') console.warn(`The field "${id}" could not be filled in.`, error);
    setTrouble(kind);
    AccessibilityInfo.announceForAccessibility?.(kind === 'access' ? form.labels.noAccess : form.labels.failed);
  };
  const ask = async (work: () => Promise<void>) => {
    // A second press while the camera is still opening.
    if (busy.current) return;
    busy.current = true;
    setAsking(true);
    setTrouble(null);
    try {
      await work();
    } catch (error) {
      fail(error);
    } finally {
      busy.current = false;
      setAsking(false);
    }
  };
  return { asking, ask, fail, note: trouble && <Trouble form={form} id={id} access={trouble === 'access'} />, clear: () => setTrouble(null) };
}

function Trouble({ form: { look, labels }, id, access }: { form: FormContext; id: string; access: boolean }) {
  return (
    <View style={{ gap: 4, alignItems: 'flex-start' }}>
      <Text testID={`trouble-${id}`} accessibilityLiveRegion="polite" style={small(look, { color: look.colors.dangerText })}>{access ? labels.noAccess : labels.failed}</Text>
      {access ? <Button look={look} testID={`settings-${id}`} label={labels.openSettings} onPress={() => void Linking.openSettings()} /> : null}
    </View>
  );
}

const TILE = 96;
const cover = { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 };

/** A small picture, or a word in its place when the phone cannot show it. */
function Tile({ file, form: { look, labels } }: { file: FileAnswer; form: FormContext }) {
  const [failed, setFailed] = useState(false);
  return failed
    ? <View style={{ flex: 1, padding: 6, justifyContent: 'center' }}><Text numberOfLines={3} style={small(look, { fontSize: look.fontSize - 4, textAlign: 'center' })}>{labels.noPreview}</Text></View>
    // On Android a photo of the camera would otherwise be read in its full size for each tile.
    : <Image source={{ uri: file.uri }} resizeMode="cover" resizeMethod="resize" onError={() => setFailed(true)} style={{ flex: 1 }} />;
}

export function Tiles({ files, form, id, onRemove }: { files: FileAnswer[]; form: FormContext; id: string; onRemove?(index: number): void }) {
  const { look, labels } = form;
  const [open, setOpen] = useState<number | null>(null);
  const shown = open === null ? undefined : files[open];
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {files.map((file, index) => {
          const name = labels.photo(index + 1, files.length);
          return (
            <View key={file.uri} style={{ width: TILE, height: TILE }}>
              <Pressable testID={`${id}-photo-${index}`} accessibilityRole="imagebutton" accessibilityLabel={name} onPress={() => setOpen(index)} style={{ flex: 1, borderRadius: look.radius, overflow: 'hidden', borderWidth: 1, borderColor: look.colors.border, backgroundColor: look.colors.pressed }}>
                <Tile file={file} form={form} />
              </Pressable>
              {onRemove ? (
                <Pressable testID={`${id}-remove-${index}`} accessibilityRole="button" accessibilityLabel={`${labels.remove}, ${name}`} onPress={() => onRemove(index)} style={{ position: 'absolute', top: 0, end: 0, width: 44, height: 44, alignItems: 'flex-end', padding: 6 }}>
                  <Cross color="#ffffff" back="rgba(0,0,0,0.65)" />
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
      <Modal visible={!!shown} transparent animationType="fade" statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']} onRequestClose={() => setOpen(null)}>
        <View accessibilityViewIsModal onAccessibilityEscape={() => setOpen(null)} style={{ flex: 1, backgroundColor: '#000000' }}>
          {shown ? <Image source={{ uri: shown.uri }} resizeMode="contain" resizeMethod="resize" accessible accessibilityRole="image" accessibilityLabel={labels.photo(open! + 1, files.length)} style={{ flex: 1 }} /> : null}
          <CloseOver form={form} testID="photo-close" onPress={() => setOpen(null)} />
        </View>
      </Modal>
    </>
  );
}

/** A cross out of two lines, so no font or picture is needed for it. */
function Cross({ color, back }: { color: string; back: string }) {
  const line = { position: 'absolute', width: 12, height: 2, borderRadius: 1, backgroundColor: color };
  return (
    <View style={{ width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: back }}>
      <View style={[line, { transform: [{ rotate: '45deg' }] }]} />
      <View style={[line, { transform: [{ rotate: '-45deg' }] }]} />
    </View>
  );
}

/** Below the clock and the camera of any phone, on top of a picture. */
const CloseOver = ({ form, testID, onPress }: { form: FormContext; testID: string; onPress(): void }) => (
  <View style={{ position: 'absolute', top: 56, end: 16, borderRadius: form.look.radius, backgroundColor: form.look.colors.surface }}>
    <Button look={form.look} testID={testID} label={form.labels.close} onPress={onPress} />
  </View>
);

const sizeOf = (bytes: number, write: (value: unknown) => string) => (bytes < 1024 * 1024 ? `${write(Math.max(1, Math.round(bytes / 1024)))} KB` : `${write(Math.round(bytes / 1024 / 102.4) / 10)} MB`);

export function Names({ files, form, id, onRemove }: { files: FileAnswer[]; form: FormContext; id: string; onRemove?(index: number): void }) {
  const { look, labels, write } = form;
  return (
    <>
      {files.map((file, index) => (
        <View key={file.uri} testID={`${id}-file-${index}`} style={{ ...box(look, {}), paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View accessible style={{ flex: 1, paddingVertical: 6 }}>
            <Text numberOfLines={2} style={words(look)}>{file.name}</Text>
            {file.size ? <Text style={small(look)}>{sizeOf(file.size, write)}</Text> : null}
          </View>
          {onRemove ? <Pressable testID={`${id}-remove-${index}`} accessibilityRole="button" accessibilityLabel={`${labels.remove}, ${file.name}`} onPress={() => onRemove(index)} style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Cross color={look.colors.mutedText} back="transparent" /></Pressable> : null}
        </View>
      ))}
    </>
  );
}

/** Photos and files. */
export function Files({ state, form }: Part) {
  const { id, field, value, readOnly } = state;
  const { look, labels, engine } = form;
  const { asking, ask, note } = useAsking(form, id);
  if (field.type !== 'photo' && field.type !== 'file') return null;
  const photos = field.type === 'photo';
  const device = form.device();
  const files = (value as FileAnswer[] | undefined) ?? [];
  const limit = (field.max ?? MOST_FILES) - files.length;
  const buttons = photos
    ? [
      field.from !== 'gallery' && device.takePhoto && { name: 'take', label: labels.takePhoto, get: () => device.takePhoto!() },
      field.from !== 'camera' && device.choosePhotos && { name: 'choose', label: labels.choosePhotos, get: () => device.choosePhotos!({ limit }) },
    ]
    : [device.chooseFiles && { name: 'choose', label: labels.chooseFiles, get: () => device.chooseFiles!({ limit, types: field.types }) }];
  const there = buttons.filter((button) => !!button);
  const remove = readOnly ? undefined : (index: number) => { engine.set(id, files.filter((_, at) => at !== index)); engine.leave(id); };
  return (
    <View accessibilityLabel={spoken(state, form)} style={{ gap: 10 }}>
      {files.length ? (photos ? <Tiles files={files} form={form} id={id} onRemove={remove} /> : <Names files={files} form={form} id={id} onRemove={remove} />) : null}
      {readOnly ? (files.length ? null : <Text style={small(look)}>{labels.unanswered}</Text>) : !there.length ? <NotHere form={form} /> : limit > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {there.map(({ name, label, get }) => (
            <View key={name} style={{ borderWidth: 1, borderRadius: look.radius, borderColor: state.error ? look.colors.dangerText : look.colors.fieldBorder, backgroundColor: look.colors.surface }}>
              <Button look={look} testID={`${id}-${name}`} label={label} spoken={spoken(state, form, label)} disabled={asking} onPress={() => void ask(() => form.fetchFiles(id, get))} />
            </View>
          ))}
          {asking ? <ActivityIndicator color={look.colors.primaryText} /> : null}
        </View>
      ) : null}
      {note}
    </View>
  );
}

export function Sign({ state, form }: Part) {
  const { id, field, value, readOnly, error } = state;
  const { look, labels, engine } = form;
  const { signature } = form.device();
  if (!signature) return <NotHere form={form} />;
  if (readOnly) return value ? <Signed value={value as SignatureAnswer} form={form} /> : <Text style={small(look)}>{labels.unanswered}</Text>;
  return (
    <signature.SignatureField
      testID={`sign-${id}`}
      value={value ?? null}
      onChange={(drawing: SignatureAnswer | null) => { engine.set(id, drawing ?? undefined); engine.leave(id); }}
      error={error ?? undefined}
      controls={field.type === 'signature' && field.typing === false ? ['undo', 'clear'] : ['type', 'undo', 'clear']}
      mode={look.dark ? 'dark' : 'light'}
      theme={inkOf(form)}
      labels={{ ...labels.signature, pad: spoken(state, form) }}
    />
  );
}

const inkOf = ({ look: { colors, radius, font } }: FormContext) => ({
  background: colors.surface, border: colors.fieldBorder, ink: colors.text, text: colors.text, mutedText: colors.mutedText,
  accent: colors.primaryText, accentText: readableOn(colors.primaryText), danger: colors.dangerText, radius, ...font,
});

export function Signed({ value, form }: { value: SignatureAnswer; form: FormContext }) {
  const { signature } = form.device();
  return signature
    ? <signature.Signature drawing={value} trim mode={form.look.dark ? 'dark' : 'light'} theme={inkOf(form)} accessibilityLabel={value.typed?.text ?? form.labels.signed} style={{ height: 80, alignSelf: 'flex-start' }} />
    : <Text style={words(form.look)}>{value.typed?.text ?? form.labels.signed}</Text>;
}

/** Five digits are about a meter. */
export const placeText = ({ latitude, longitude, accuracy }: LocationAnswer, { write, labels }: FormContext) => {
  const round = (value: number) => write(Math.round(value * 1e5) / 1e5);
  return [`${round(latitude)}; ${round(longitude)}`, accuracy !== undefined && labels.within(write(accuracy))].filter(Boolean).join(' ');
};

export function Where({ state, form }: Part) {
  const { id, value, readOnly } = state;
  const { look, labels, engine } = form;
  const { asking, ask, note } = useAsking(form, id);
  const { locate } = form.device();
  if (!locate && !readOnly) return <NotHere form={form} />;
  return (
    <View style={{ gap: 8 }}>
      {value || readOnly ? <Text testID={`value-${id}`} style={words(look)}>{value ? placeText(value as LocationAnswer, form) : labels.unanswered}</Text> : null}
      {readOnly ? null : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <View style={{ borderWidth: 1, borderRadius: look.radius, borderColor: state.error ? look.colors.dangerText : look.colors.fieldBorder, backgroundColor: look.colors.surface }}>
            <Button
              look={look}
              testID={`locate-${id}`}
              busy={asking}
              label={asking ? labels.locating : value ? labels.locateAgain : labels.locate}
              spoken={spoken(state, form, asking ? labels.locating : value ? labels.locateAgain : labels.locate)}
              onPress={() => void ask(async () => {
                const found = await locate!();
                // The row of a list can be gone by now.
                if (!found || !engine.has(id)) return;
                engine.set(id, found);
                engine.leave(id);
              })}
            />
          </View>
          {value && !state.required && !asking ? <Button look={look} testID={`clear-${id}`} label={labels.clear} spoken={spoken(state, form, labels.clear)} onPress={() => { engine.set(id, undefined); engine.leave(id); }} /> : null}
        </View>
      )}
      {note}
    </View>
  );
}

/** The button beside a text field that reads a code into it. */
export function Scan({ state, form }: Part) {
  const { id, field } = state;
  const { look, labels, engine } = form;
  const [open, setOpen] = useState(false);
  const { fail, note, clear } = useAsking(form, id);
  const { Scanner } = form.device();
  if (!Scanner || field.type !== 'text' || !field.scan) return null;
  return (
    <>
      <View style={{ alignItems: 'flex-start' }}><Button look={look} testID={`scan-${id}`} label={labels.scan} spoken={spoken(state, form, labels.scan)} onPress={() => { clear(); setOpen(true); }} /></View>
      {note}
      <Modal visible={open} animationType="slide" statusBarTranslucent navigationBarTranslucent supportedOrientations={['portrait', 'landscape']} onRequestClose={() => setOpen(false)}>
        <View accessibilityViewIsModal onAccessibilityEscape={() => setOpen(false)} style={{ flex: 1, backgroundColor: '#000000' }}>
          <View style={cover}>
            <Scanner
              kinds={Array.isArray(field.scan) ? field.scan : undefined}
              onCode={(text) => {
                // The camera reads the same code many times a second.
                if (!open) return;
                setOpen(false);
                engine.set(id, text);
                engine.leave(id);
                AccessibilityInfo.announceForAccessibility?.(text);
              }}
              onError={(error) => { setOpen(false); fail(error); }}
            />
          </View>
          <View pointerEvents="none" style={{ position: 'absolute', left: 16, right: 16, bottom: 48 + form.bottomInset, alignItems: 'center' }}>
            <View style={{ borderRadius: look.radius, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: look.colors.surface }}><Text style={words(look, { textAlign: 'center' })}>{labels.scanHint}</Text></View>
          </View>
          <CloseOver form={form} testID="scan-close" onPress={() => setOpen(false)} />
        </View>
      </Modal>
    </>
  );
}
