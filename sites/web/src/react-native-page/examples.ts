// The code shown on the page. Complete files, so each one can be pasted into an app and run.
export const editorCode = `import { KeyboardAvoidingView } from "react-native";
import { EditoraReviewBar, EditoraToolbar, EditoraView, useEditora } from "@editora/react-native";

export function Note({ html, save }: { html: string; save: (html: string) => void }) {
  const editor = useEditora({
    initialHTML: html,
    placeholder: "Write something",
    theme: "auto",
    onChange: save,
  });
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
      <EditoraView editor={editor} />
      <EditoraReviewBar editor={editor} />
      <EditoraToolbar editor={editor} />
    </KeyboardAvoidingView>
  );
}
`;

export const viewerCode = `import { ScrollView } from "react-native";
import { EditoraContent } from "@editora/react-native-viewer";

export function Post({ html }: { html: string }) {
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <EditoraContent html={html} />
    </ScrollView>
  );
}
`;

export const reviewCode = `import { useState } from "react";
import { Button } from "react-native";
import { AIReviewModal, createServerProvider } from "@editora/react-native-ai-review";

const provider = createServerProvider({ url: "https://api.example.com/ai-review" });

export function Improve({ html, onSave }: { html: string; onSave: (html: string) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button title="Improve with AI" onPress={() => setOpen(true)} />
      <AIReviewModal
        visible={open}
        html={html}
        provider={provider}
        onApply={(next) => { onSave(next); setOpen(false); }}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
`;

export const documentsCode = `import { exportPdf, importDocument } from "@editora/react-native-documents";
import { pickDocument, shareDocument } from "@editora/react-native-documents/expo";

export async function sharePdf(html: string) {
  await shareDocument(await exportPdf(html, { title: "Trip report" }));
}

export async function openWordFile() {
  const picked = await pickDocument();
  return picked ? (await importDocument(picked)).html : undefined;
}
`;

export const uiCode = `import { useState } from "react";
import { Button, DatePicker, TextField, UIProvider } from "@editora/react-native-ui";

export default function App() {
  const [title, setTitle] = useState("");
  const [day, setDay] = useState("2027-01-14");
  return (
    <UIProvider theme={{ colors: { primary: "#2f5bea" } }}>
      <TextField label="Title" value={title} onChangeText={setTitle} />
      <DatePicker label="Day" value={day} onChange={setDay} />
      <Button onPress={() => console.log(title, day)}>Save event</Button>
    </UIProvider>
  );
}
`;

export const iconsCode = `import { BellIcon } from "@editora/react-native-icons/icons/bell";
import { HeartIcon } from "@editora/react-native-icons/icons/heart";

export function Actions() {
  return (
    <>
      <BellIcon size={24} color="#2f5bea" />
      <HeartIcon size={24} variant="solid" color="#d6336c" accessibilityLabel="Liked" />
    </>
  );
}
`;
