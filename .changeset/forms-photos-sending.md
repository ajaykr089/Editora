---
"@editora/react-native-forms": minor
---

Forms with photos, files, signatures and locations, that can wait for a connection.

- New fields `photo`, `file`, `signature` and `location`. `scan` on a text field reads bar codes and QR codes
- `device` says what a form may use. `expoDevice` from `@editora/react-native-forms/expo` makes it from the Expo modules of your app
- Drafts keep their photos when the app is closed, and photos taken when Android closed the app during its camera
- `sendLater`, `formSender` and `<SendingList />` send forms with their photos through the outbox of `@editora/react-native-drafts`, and `answersOf` opens one again that your server did not take
- `filesIn` and `mapFiles` find and change the files in answers, on your server too
