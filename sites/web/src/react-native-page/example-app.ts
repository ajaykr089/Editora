import { docs, GITHUB_URL } from "../data/site";

/** The Android build, a file of a GitHub release. Change all of it together. */
export const androidApp = {
  version: "1.0.0",
  size: "58 MB",
  sha256: "5e905091175f75ea4f23a3d36582cb99a2b3c505ffe26d6e0adc5b165687daf4",
  needs: "Android 7 or later",
  url: `${GITHUB_URL}/releases/download/sitebook-1.0.0/sitebook-1.0.0.apk`,
};
export const exampleCode = `${GITHUB_URL}/tree/main/examples/react-native-app`;
export const exampleFindings = `${GITHUB_URL}/blob/main/examples/react-native-app/FINDINGS.md`;

/** What people do in the app, and the packages each part is made with. One picture for each. */
export const exampleParts: { shot: string; title: string; body: string; packages: string[] }[] = [
  { shot: "report", title: "Write the report", body: "Photos, headings and lists. What was typed is kept, also when the app is closed.", packages: ["editor", "drafts"] },
  { shot: "review", title: "Correct it with AI", body: "Each change is shown in the text, to accept or reject.", packages: ["ai-review"] },
  { shot: "sign", title: "Have it signed", body: "The customer reads the report and signs on the phone.", packages: ["viewer", "signature"] },
  { shot: "pdf", title: "Look at a PDF", body: "A manual opens in the app. The report becomes a PDF or Word file.", packages: ["document-preview", "documents"] },
  { shot: "chat", title: "Write to the office", body: "Messages with photos and files, which wait for a connection.", packages: ["composer", "drafts"] },
  { shot: "assistant", title: "Ask the assistant", body: "The answer is shown while it is written, with tables and lists.", packages: ["markdown", "composer"] },
  { shot: "plan", title: "Plan the day", body: "Hold a job and drag it to somebody else.", packages: ["sortable"] },
  { shot: "costs", title: "Parts and hours", body: "Edit, sort and add up, then share an Excel file.", packages: ["data-grid"] },
  { shot: "steps", title: "After a report", body: "Who approves it, and what happens then.", packages: ["workflow"] },
];

export const packageDocs = (name: string) => docs(`react-native/${name}`);

export const exampleRun = `git clone --depth 1 https://github.com/ajaykr089/Editora.git
cd Editora/examples/react-native-app
npm install
npm start`;

export const exampleTheme = `import { UIProvider, useEditoraProps } from "@editora/react-native-ui";
import { Composer } from "@editora/react-native-composer";
import { DataGrid } from "@editora/react-native-data-grid";

// The color and dark mode are given once, at the top of the app:
// <UIProvider mode="dark" theme={{ colors: { primary: "#0f766e" } }}>

function Costs() {
  // The same look, as the props of each other package.
  const looks = useEditoraProps();
  return (
    <>
      <DataGrid {...looks.dataGrid} columns={columns} rows={rows} />
      <Composer {...looks.composer} onSend={send} />
    </>
  );
}`;
