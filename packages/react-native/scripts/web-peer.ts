// The web editor, in a page of its own: check-collaboration.mjs has it write in one room with the React Native editor.
import '../../themes/src/index.css';
import { PluginLoader } from '../../core/src/config/PluginLoader';
import { RichTextEditorElement } from '../../core/src/webcomponent/RichTextEditor';
import { BoldPlugin } from '../../plugins/bold/src/BoldPlugin.native';
import { CollaborationPlugin } from '../../plugins/collaboration/src/CollaborationPlugin.native';
import { COMMENTS_MAP } from '../../plugins/comments/src/threadMap';
import { CommentsPlugin, deleteComment, getCommentThreads, replyToComment, resolveComment } from '../../plugins/comments/src/CommentsPlugin.native';
import { shareCommentThreads } from '../../plugins/comments/src/sharedThreads';
import { HistoryPlugin } from '../../plugins/history/src/HistoryPlugin.native';
import { ListPlugin } from '../../plugins/list/src/ListPlugin.native';
import { MediaManagerPlugin } from '../../plugins/media-manager/src/MediaManagerPlugin.native';
import * as Y from 'yjs';

const doc = new Y.Doc();
const loader = new PluginLoader();
const { url, room, token } = Object.fromEntries(new URLSearchParams(location.search)) as Record<string, string>;
loader.register('history', HistoryPlugin);
loader.register('bold', BoldPlugin);
loader.register('list', ListPlugin);
loader.register('mediaManager', MediaManagerPlugin as never);
loader.register('comments', () => CommentsPlugin({ currentUser: { id: 'wanda', name: 'Wanda' } }) as never);
loader.register('collaboration', () => CollaborationPlugin({ websocketUrl: url, roomName: room, token, doc, userName: 'Wanda', userColor: '#7c3aed' }) as never);
(RichTextEditorElement as unknown as { __globalPluginLoader: unknown }).__globalPluginLoader = loader;
customElements.define('editora-editor', RichTextEditorElement as never);
const editor = document.createElement('editora-editor') as RichTextEditorElement;
void editor.setConfig({ plugins: 'history bold list mediaManager comments collaboration', toolbar: false, statusbar: false, content: '<p><br></p>' } as never);
document.body.append(editor);
const content = () => editor.querySelector<HTMLElement>('.editora-content')!;
Object.assign(window, {
  peer: {
    editor,
    html: () => editor.getContent(),
    raw: () => content().innerHTML,
    threads: () => getCommentThreads(content()),
    share: () => shareCommentThreads(content(), doc as never),
    reply: (id: string, text: string) => replyToComment(id, { id: 'wanda', name: 'Wanda' }, text),
    resolve: (id: string) => resolveComment(id, { id: 'wanda', name: 'Wanda' }),
    remove: (id: string) => deleteComment(id),
    map: () => doc.getMap(COMMENTS_MAP).toJSON(),
  },
});
