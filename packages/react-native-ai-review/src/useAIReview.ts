import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AIReviewSession, type ReviewOptions } from './session';
import type { ReviewSnapshot } from './types';

const nothing = () => () => undefined;
const none = () => undefined;

export interface AIReviewState {
  /** The review under way: accept, reject, stop, retry and `toHTML()`. */
  review: AIReviewSession | undefined;
  /** What to draw. */
  snapshot: ReviewSnapshot | undefined;
  /** Starts a review, and drops the one before. */
  start: (options: ReviewOptions) => AIReviewSession;
  /** Stops the model and drops the review. */
  close: () => void;
}

/** A review for a screen of your own. `AIReviewPanel` is a finished one. */
export function useAIReview(): AIReviewState {
  const [review, setReview] = useState<AIReviewSession>();
  const running = useRef<AIReviewSession>();
  const snapshot = useSyncExternalStore<ReviewSnapshot | undefined>(review?.subscribe ?? nothing, review?.getSnapshot ?? none, review?.getSnapshot ?? none);

  const close = useCallback(() => {
    running.current?.stop();
    running.current = undefined;
    setReview(undefined);
  }, []);
  const start = useCallback((options: ReviewOptions) => {
    running.current?.stop();
    const next = new AIReviewSession(options);
    running.current = next;
    setReview(next);
    void next.start();
    return next;
  }, []);
  // The model must not go on writing, and costing money, for a screen that is gone.
  useEffect(() => () => running.current?.stop(), []);
  return { review, snapshot, start, close };
}
