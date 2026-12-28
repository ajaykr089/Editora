---
"@editora/react-native-document-preview": patch
---

A PDF page that takes more than half a second to draw no longer stays blank now and then in WebKit. It is shown once it is drawn, with a small loading sign in its place until then.
