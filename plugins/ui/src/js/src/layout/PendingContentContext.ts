import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';

/** Content that loads on its own, e.g. a widget from a URI, inside content that tracks it */
export type PendingContent = {
  /**
   * Adds content that hasn't loaded yet.
   * @returns A function that removes it once it has loaded
   */
  add: () => () => void;
};

export const PendingContentContext = createContext<PendingContent | null>(null);

/**
 * Reports content that is still loading to the closest `PendingContentContext`.
 * @param isPending Whether the content is still loading, or failed to load
 */
export function usePendingContent(isPending: boolean): void {
  const pendingContent = useContext(PendingContentContext);

  // A layout effect, so content that mounts in a commit is counted before any of that commit's
  // passive effects run, e.g. ones that act once everything has loaded
  useLayoutEffect(
    () => (isPending ? pendingContent?.add() : undefined),
    [isPending, pendingContent]
  );
}

/** Tracks the pending content reported to it, for the component that provides `PendingContentContext` */
export type PendingContentTracker = {
  /** The value to provide in `PendingContentContext` */
  pendingContent: PendingContent;

  /** Whether any content is pending, as of the last render */
  hasPending: boolean;

  /**
   * Whether any content is pending right now, including content that mounted after the last render
   * @returns True if any content is pending
   */
  isPending: () => boolean;
};

/**
 * Tracks whether the content of a component, and the content below it that loads on its own, is still loading.
 * @param isPending Whether the component's own content is still loading, or failed to load.
 *                  It's tracked the same way as content below it, which reports through `PendingContentContext`.
 * @returns The tracker. Provide its `pendingContent` in `PendingContentContext`.
 */
export function usePendingContentTracker(
  isPending = false
): PendingContentTracker {
  const pendingCount = useRef(0);
  // Starts from the component's own state, so no filter is added before its first layout effect counts it
  const [hasPending, setHasPending] = useState(isPending);

  const pendingContent = useMemo<PendingContent>(
    () => ({
      add: () => {
        pendingCount.current += 1;
        setHasPending(true);
        return () => {
          pendingCount.current -= 1;
          setHasPending(pendingCount.current > 0);
        };
      },
    }),
    []
  );

  // Reported the same way as content below, so it's counted before any of the commit's passive effects
  useLayoutEffect(
    () => (isPending ? pendingContent.add() : undefined),
    [isPending, pendingContent]
  );

  const isAnyPending = useCallback(() => pendingCount.current > 0, []);

  return useMemo(
    () => ({ pendingContent, hasPending, isPending: isAnyPending }),
    [pendingContent, hasPending, isAnyPending]
  );
}
