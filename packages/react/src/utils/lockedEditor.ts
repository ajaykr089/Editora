// A copy of packages/core/src/utils/lockedEditor.ts (an older core, which this package also works with, has no such
// export): keep the two the same.

/** Commands that leave the text as it is, and so also work in an editor that cannot be edited. */
const VIEW_ONLY_COMMANDS = new Set([
  'print', 'togglePreview', 'toggleFullscreen', 'exportPdf', 'exportWord', 'openVersionDiff',
  // Reviewing is often done by somebody who may not edit, and an approved text is locked until it is reopened.
  'approvalWorkflow', 'toggleApprovalWorkflowPanel', 'openApprovalForm', 'requestApprovalReview', 'approveDocument', 'reopenDraft',
  'addApprovalComment', 'setApprovalStatus', 'setApprovalWorkflowState', 'setApprovalWorkflowOptions', 'getApprovalWorkflowState',
]);

export function isViewOnlyCommand(command: string): boolean {
  return VIEW_ONLY_COMMANDS.has(command);
}

/** Whether the approval workflow plugin has locked the text in this editor (it was approved). */
export function isApprovalLocked(content: Element | null | undefined): boolean {
  return content?.getAttribute('data-approval-locked') === 'true';
}
