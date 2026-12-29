# @editora/react-native-signature

## 0.2.0

### Minor Changes

- 9c86e87: `SignatureField` and `Signature` have `toPng()` on their ref. It also paints a typed name, for which there was no way to get a picture out of a form.

### Patch Changes

- 4779236: The cursor and the selected text in its text fields have the color of the theme.
- 9ef569d: The question before a signature is discarded and the keyboard follow the light or dark mode that was set, not that of the phone.
- 9242a56: The keyboard of another field no longer comes back over the form after a signature on Android.
- 281cf40: The guide tells how to keep the swipe back of iOS 26 from taking a drag.

## 0.1.0

### Minor Changes

- 47f7288: First release: a signature pad and drawing area for React Native and Expo, without a WebView. Pen, marker and eraser, undo and redo, colors, typed names, a pad turned a quarter for the long side of the phone, a form field that opens a pad as large as the screen, and drawing on photos with one picture of both. The page and the tabs around the pad stay still while someone signs, and a swipe from the edge of an Android screen does not leave the page. Drawings are plain data that survive turning the phone, and become PNG or SVG files of any size, also on a server.
