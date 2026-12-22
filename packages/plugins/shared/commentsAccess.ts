import { type CommentThread } from '../comments/src/types';

// The comments plugin puts its threads within reach of other plugins on the editor's root, under this key. Plugins can
// be bundled apart (each package has its own copy of this file), so they cannot share a module: Symbol.for() gives the
// same key in every copy.
const COMMENTS_ACCESS = Symbol.for('editora.comments');

export interface CommentsAccess {
  /** Every thread of the editor, as `getCommentThreads` gives them. */
  get(): CommentThread[];
  /** Add threads whose text is marked in the document already. Reported to the app like a comment made by hand. */
  add(threads: CommentThread[]): void;
}

export function provideComments(root: Element, access: CommentsAccess): void {
  (root as any)[COMMENTS_ACCESS] = access;
}

/** The comments of the editor `node` is in, or null when it does not use the comments plugin. */
export function findComments(node: Node | null): CommentsAccess | null {
  let current: Node | null = node;
  while (current) {
    const access = (current as any)[COMMENTS_ACCESS];
    if (access) return access as CommentsAccess;
    current = current.parentNode || ((current as ShadowRoot).host ?? null);
  }
  return null;
}
