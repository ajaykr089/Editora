export type ApprovalStatus = 'draft' | 'review' | 'approved';

export interface ApprovalUser {
  /** Tells people with the same name apart. */
  id?: string;
  name: string;
}

export interface ApprovalComment {
  id: string;
  author: string;
  authorId?: string;
  message: string;
  /** `system`: an entry the workflow made itself, such as "Review requested." */
  kind: 'comment' | 'system';
  createdAt: string;
}

export interface ApprovalSignoff {
  id: string;
  author: string;
  authorId?: string;
  comment?: string;
  createdAt: string;
  /** SHA-256, in hex, of the HTML that was approved, as the editor gives it (`onStateChange`'s `html`). */
  contentHash?: string;
  /** Set when the sign-off stopped counting: the text changed after it, or the document was reopened. */
  withdrawnAt?: string;
}

export interface ApprovalWorkflowState {
  status: ApprovalStatus;
  locked: boolean;
  comments: ApprovalComment[];
  signoffs: ApprovalSignoff[];
  updatedAt: string;
  /** The text in the editor is not the text that was signed off. Only seen after restoring a state. */
  contentChanged?: boolean;
}

export interface ApprovalWorkflowLabels {
  panelTitle?: string;
  panelAriaLabel?: string;
  statusLabel?: string;
  statusDraftText?: string;
  statusReviewText?: string;
  statusApprovedText?: string;
  requestReviewText?: string;
  approveText?: string;
  requestChangesText?: string;
  reopenDraftText?: string;
  addCommentText?: string;
  actorLabel?: string;
  actorPlaceholder?: string;
  signingAsText?: string;
  commentLabel?: string;
  commentPlaceholder?: string;
  closeText?: string;
  commentsHeading?: string;
  signoffsHeading?: string;
  noCommentsText?: string;
  noSignoffsText?: string;
  /** @deprecated No longer shown. */
  summaryPrefix?: string;
  lockedSuffix?: string;
  /** @deprecated No longer shown. */
  shortcutText?: string;
  approveCommentRequiredText?: string;
  nameRequiredText?: string;
  alreadyApprovedText?: string;
  notAllowedText?: string;
  withdrawnText?: string;
  contentChangedText?: string;
  openSuggestionsText?: string;
}

export interface ApprovalWorkflowPluginOptions {
  defaultStatus?: ApprovalStatus;
  /** Makes the text read-only while it is approved. On by default. */
  lockOnApproval?: boolean;
  maxHistoryEntries?: number;
  requireCommentOnApprove?: boolean;
  /** Who is signed in to your application. Everything is recorded under this name, and the panel does not ask for one. */
  user?: ApprovalUser | (() => ApprovalUser | null | undefined);
  /** Whether this person may approve. On by default. Your server has to check it as well. */
  canApprove?: boolean | ((user: ApprovalUser | null) => boolean);
  /** How many different people have to approve the same text. 1 by default. */
  requiredApprovals?: number;
  /** A state saved earlier, to continue from. */
  state?: ApprovalWorkflowState | null;
  /**
   * Called with every change made here, for you to save. `html` is the text the state belongs to: while there
   * are sign-offs, the exact text they were given for.
   */
  onStateChange?: (state: ApprovalWorkflowState, detail: { html: string; editor: HTMLElement }) => void;
  /** The name to use when there is no `user`. Without either, the panel asks for a name. */
  defaultActor?: string;
  labels?: ApprovalWorkflowLabels;
  normalizeText?: (value: string) => string;
}
