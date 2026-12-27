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

export const markdownCode = `import { Markdown } from "@editora/react-native-markdown";

type Message = { text: string; done: boolean };

export function Answer({ message, onCopy }: { message: Message; onCopy: (code: string) => void }) {
  return <Markdown text={message.text} streaming={!message.done} cursor onCopyCode={onCopy} />;
}
`;

export const composerCode = `import { Composer } from "@editora/react-native-composer";
import { answering, findPeople, pickPhoto, saveMessage, stopAnswer, uploadToServer } from "./chat";

export function MessageBox() {
  return (
    <Composer
      onSend={saveMessage}
      suggestions={[{ trigger: "@", search: findPeople }]}
      attach={{ label: "Photo", pick: pickPhoto }}
      upload={(file, { signal, onProgress }) => uploadToServer(file, signal, onProgress)}
      busy={answering}
      onStop={stopAnswer}
    />
  );
}
`;

export const draftsCode = `import Storage from "expo-sqlite/kv-store";
import { checkResponse, createOutbox } from "@editora/react-native-drafts";

export const outbox = createOutbox({
  storage: Storage,
  handlers: {
    sendMessage: async (message: { chat: string; text: string }, { id, signal }) => {
      const headers = { "Content-Type": "application/json", "Idempotency-Key": id };
      const body = JSON.stringify(message);
      await checkResponse(await fetch("https://api.example.com/messages", { method: "POST", headers, body, signal }));
    },
  },
});

// Kept on the phone from here on, and sent when it can be.
export const send = (chat: string, text: string) => outbox.add("sendMessage", { chat, text }, { group: chat });
`;

export const sortableCode = `import { useState } from "react";
import { SortableList } from "@editora/react-native-sortable";
import { TaskRow, type Task } from "./TaskRow";

export function Tasks({ start }: { start: Task[] }) {
  const [tasks, setTasks] = useState(start);
  return (
    <SortableList
      data={tasks}
      keyExtractor={(task) => task.id}
      getLabel={(task) => task.title}
      renderItem={({ item }) => <TaskRow task={item} />}
      onChange={(next) => setTasks(next)}
      gap={8}
    />
  );
}
`;

export const documentPreviewCode = `import { useRef } from "react";
import { DocumentPreview, type DocumentPreviewHandle } from "@editora/react-native-document-preview";

export function Invoice({ uri, name, onClose }: { uri: string; name: string; onClose: () => void }) {
  const preview = useRef<DocumentPreviewHandle>(null);
  return (
    <DocumentPreview
      ref={preview}
      source={{ uri, name }}
      onClose={onClose}
      onOpen={() => preview.current?.search("Total")}
    />
  );
}
`;

export const chartsCode = `import { Chart, Gauge } from "@editora/react-native-charts";

type Points = { label: string; value: number }[];

export const Revenue = ({ now, before }: { now: Points; before: Points }) => (
  <Chart
    title="Revenue"
    type="area"
    valuePrefix="$"
    series={[
      { name: "This year", fill: "gradient", data: now },
      { name: "Last year", type: "line", dash: "5 5", data: before },
    ]}
  />
);

export const Goal = ({ percent }: { percent: number }) => <Gauge value={percent} valueSuffix="%" label="Of the goal" target={90} />;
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
