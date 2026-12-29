# @editora/react-native-document-preview

## 0.1.3

### Patch Changes

- 1e85bc1: The keyboard follows the light or dark mode that was set, not that of the phone.
- c4484c3: The README shows a `Modal` without an empty strip above the title bar on Android.
- 40272de: An app that uses the preview starts faster: what reads PDF files (2.6 MB) and Word files is loaded with the first such file and not with the app.

## 0.1.2

### Patch Changes

- Updated dependencies [47ed6bc]
  - @editora/react-native-documents@0.2.0

## 0.1.1

### Patch Changes

- 3da895b: A PDF page that takes more than half a second to draw no longer stays blank now and then in WebKit. It is shown once it is drawn, with a small loading sign in its place until then.

## 0.1.0

### Minor Changes

- dbd9652: Shows documents inside a React Native or Expo app: PDF with zoom, search, contents, page numbers and passwords, and Word, Markdown, HTML, CSV tables, code, text and pictures as native views. Files are opened on the phone, without a server, also in Expo Go.

### Patch Changes

- Updated dependencies [17c6bdd]
- Updated dependencies [40b5805]
  - @editora/react-native-documents@0.1.3
  - @editora/react-native-viewer@0.2.1
  - @editora/react-native-markdown@0.2.0
