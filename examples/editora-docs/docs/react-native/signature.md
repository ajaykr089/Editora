---
title: "@editora/react-native-signature"
sidebar_label: Signature
sidebar_position: 12
description: "Signature pad and drawing for React Native and Expo without a WebView: pen, marker, eraser, typed names, and export to PNG and SVG."
keywords: [react native signature, expo signature pad, react-native-signature-canvas alternative, signature capture, drawing, sketch, e-signature]
---

# @editora/react-native-signature

A signature pad and drawing area for React Native and Expo. It draws with native SVG, not in a WebView, and keeps what was drawn as plain data: a signature survives turning the phone, can be saved as JSON, and becomes a PNG or SVG of any size.

- Lines that get thinner the faster they are drawn, like ink
- **Pen, marker and eraser**, undo and redo, a choice of colors
- **Export** to PNG and SVG in any size, trimmed to the ink if you like, with or without a background
- **Typed names** for people who can't draw with a finger or don't want to
- Works inside a scrolling page: the page stays still from the first touch, also on a slow phone
- `rotated`, to sign along the long side of a phone that is held upright
- Draw on a photo or a form: put it inside the pad
- Tells a signature from an accidental tap
- Dark mode, your own colors and words, screen readers
- No native code of its own: works in Expo Go. The export also runs on a server

## Install

```sh
npx expo install react-native-svg
npm install @editora/react-native-signature
```

Without Expo: `npm install react-native-svg @editora/react-native-signature`, then `npx pod-install`.

## Get a signature

```tsx
import { useState } from 'react';
import { Image, View } from 'react-native';
import { SignaturePad, toPng } from '@editora/react-native-signature';

export default function SignScreen() {
  const [picture, setPicture] = useState<string | null>(null);

  return (
    <View style={{ padding: 16, gap: 16 }}>
      <SignaturePad onDone={(drawing) => setPicture(toPng(drawing, { trim: true }))} />
      {picture ? <Image source={{ uri: picture }} resizeMode="contain" style={{ height: 80 }} /> : null}
    </View>
  );
}
```

`onDone` adds a "Done" button. It can be pressed once there is more than a dot. For a typed name, use `toPng` of the pad (see [Typed names](#typed-names)).

## Keep it

A drawing is a plain object. Save it as JSON, and show it again with `<Signature />`, which is sharp at every size:

```tsx
import { useState } from 'react';
import { Signature, SignaturePad, readDrawing, type Drawing } from '@editora/react-native-signature';

export function SavedSignature({ json, onSave }: { json: string | null; onSave: (json: string) => void }) {
  const [drawing, setDrawing] = useState<Drawing | null>(() => readDrawing(json));

  return (
    <>
      <SignaturePad value={drawing} onChange={setDrawing} onDone={(done) => onSave(JSON.stringify(done))} />
      <Signature drawing={drawing} trim style={{ width: 160 }} />
    </>
  );
}
```

`readDrawing` checks what it gets and returns `null` for anything that is not a drawing. Pass `value={null}` to empty the pad.

`onChange` is called after each stroke, not while the finger moves.

## Put it in a document

The PNG goes into the HTML of the [editor](./editor.md) or into a [PDF or Word file](./documents.md):

```ts
import { exportPdf } from '@editora/react-native-documents/pdf';
import { toPng, type Drawing } from '@editora/react-native-signature';

export function signedContract(html: string, drawing: Drawing) {
  const picture = toPng(drawing, { trim: true });
  return exportPdf(`${html}<p><img src="${picture}" alt="Signature" width="180"></p>`);
}
```

This puts a picture of a signature into the file. It is not a digital signature with a certificate, and this package gives no legal advice. Each point keeps the time it was drawn, in case you need to store how it was signed.

## Tools

```tsx
import { SignaturePad } from '@editora/react-native-signature';

export function Sketch() {
  return (
    <SignaturePad
      height={360}
      guide={false}
      colors={['#111827', '#dc2626', '#1d4ed8']}
      controls={['pen', 'marker', 'eraser', 'undo', 'redo', 'clear']}
    />
  );
}
```

`guide={false}` hides the line to sign on. With `eraseStrokes`, the eraser takes away the whole stroke it touches. A marker that is cut stays one even color.

For buttons of your own, pass `controls={[]}` and use a ref: `clear()`, `undo()`, `redo()`, `setTool(tool)`, `setColor(color)`, `isEmpty()`, `getDrawing()`, `toSvg(options)` and `toPng(options)`.

## Draw on a photo

Whatever is inside the pad lies under the ink:

```tsx
import { Image } from 'react-native';
import { SignaturePad } from '@editora/react-native-signature';

export function MarkUp({ uri }: { uri: string }) {
  return (
    <SignaturePad height={300} guide={false} penColor="#dc2626">
      <Image source={{ uri }} resizeMode="cover" style={{ width: '100%', height: '100%' }} />
    </SignaturePad>
  );
}
```

The export holds the ink, not the photo. Without `trim` it has the shape of the pad, so you can lay it over the photo again.

## Typed names

Not everyone can draw with a finger. Add `'type'` to the controls, and a name can be written with the keyboard instead:

```tsx
import { useRef } from 'react';
import { SignaturePad, type SignaturePadHandle } from '@editora/react-native-signature';

export function DrawOrType({ onPicture }: { onPicture: (png: string | null) => void }) {
  const pad = useRef<SignaturePadHandle>(null);
  return (
    <SignaturePad
      ref={pad}
      controls={['type', 'undo', 'clear']}
      onDone={async () => onPicture((await pad.current?.toPng({ width: 600 })) ?? null)}
    />
  );
}
```

`toPng()` of the pad paints drawn and typed signatures. The function `toPng(drawing)` throws for a typed name, because it needs the fonts of the phone. The picture has the shape of the whole pad; `trim` does nothing here. The name is written in Snell Roundhand on iOS and in the phone's handwriting font on Android; set `theme.signatureFont` for one of your own.

## Along the long side

```tsx
import { SignaturePad } from '@editora/react-native-signature';

export const Wide = () => <SignaturePad rotated style={{ flex: 1 }} onDone={(drawing) => console.log(drawing.width, drawing.height)} />;
```

The pad is turned a quarter, so the signature can be as long as the screen without turning the phone. The drawing comes out the right way up. Typing is not offered here.

## Export

| | `toPng(drawing, options)` | `toSvg(drawing, options)` |
| --- | --- | --- |
| Returns | A `data:` address, or `null` when it is empty. `toPngBytes` returns the bytes | The text of the file |
| `trim`, `padding` | Cuts off the empty space, and leaves `padding` around the ink (4) | The same |
| `background` | Default: transparent | The same |
| `ink` | For strokes without a color of their own. Default: black | The same |
| `width`, `height` | Pixels. With one, the other follows | |
| `scale` | Pixels for each point, without a width and height. Default: 3 | |

On a dark screen the ink is light. In files it is black, unless you say otherwise.

Colors can be hex, `rgb()`, `rgba()` and a few names. Other colors are drawn on the screen, but the export throws an error for them.

`@editora/react-native-signature/drawing` has the export and the helpers without React Native, for a server:

```js
import { readDrawing, toPngBytes } from '@editora/react-native-signature/drawing';
import { writeFileSync } from 'node:fs';

const drawing = readDrawing('{"width":300,"height":200,"strokes":[{"points":[20,90,3,0,120,60,2,90,280,110,3,210]}]}');
if (drawing) writeFileSync('signature.png', toPngBytes(drawing, { width: 1200, background: '#ffffff' }));
```

## Props of SignaturePad

| Prop | |
| --- | --- |
| `value`, `defaultValue` | The drawing on the pad |
| `onChange`, `onBegin`, `onEnd`, `onDone` | See above |
| `controls` | Any of `pen`, `marker`, `eraser`, `undo`, `redo`, `clear`, `type`. Default: `['undo', 'clear']` |
| `colors`, `penColor` | Colors to choose from, or one color. Default: the ink of the theme |
| `penWidth` | One number, or the thinnest and thickest. Default: `[1.4, 3.6]` |
| `markerWidth`, `eraserWidth` | Default: 16 and 24 |
| `eraseStrokes` | The eraser takes whole strokes |
| `rotated`, `guide`, `disabled` | |
| `height` | Of the area to draw on. Default: 200. With `style={{ flex: 1 }}` it fills the space |
| `mode`, `theme` | `'light'` or `'dark'` (default: as the phone is set), and your own colors |
| `labels` | All words, for other languages |

## Helpers

- `isEmpty(drawing)`, and `isSigned(drawing, minLength)`, which is false for a tap or a tiny line
- `recolor(drawing, color)`: all of it in one color
- `fitTo(drawing, width, height)`: for a pad of another size
- `boundsOf(drawing)`: the box around the ink

## Coming from react-native-signature-canvas

| There | Here |
| --- | --- |
| `onOK={(image) => …}` with `readSignature()` | `onDone={(drawing) => toPng(drawing)}`, or `ref.current.toPng()` at any time |
| `dataURL` to show a saved picture | `value` with the saved drawing. A picture alone can be shown under the ink, as a child |
| `minWidth`, `maxWidth` | `penWidth={[min, max]}` |
| `trimWhitespace` | `toPng(drawing, { trim: true })` |
| `scrollEnabled` switched in `onBegin` and `onEnd` | Not needed |
| `webStyle`, `customHtml` | `style`, `theme`, `controls` |
| JPEG | Not available: PNG or SVG |

## Good to know

- An Android phone with gesture navigation takes a swipe that starts at the very edge of the screen as "back". Leave some space at the sides.
- On Android, tabs or pages that you swipe sideways can take the first moment of a line that goes sideways. Turn their swiping off while someone signs, with `onBegin` and `onEnd`, or on the screen with the pad.
- The pressure of a pen is not used. The width follows the speed.
- Very large pictures take time: they are painted in JavaScript. A signature of 900 by 450 pixels is a normal size.
