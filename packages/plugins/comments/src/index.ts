export {
  CommentsPlugin,
  getCommentThreads,
  setCommentThreads,
  upsertCommentThread,
  removeCommentThread,
  configureComments,
} from './CommentsPlugin.native';
export { shareCommentThreads } from './sharedThreads';
export type { ShareCommentThreadsOptions, SharedCommentsDoc, SharedCommentsMap } from './sharedThreads';
export type {
  CommentReplyData,
  CommentThread,
  CommentUser,
  CommentsChange,
  CommentsChangeReason,
  CommentsOptions,
} from './types';
