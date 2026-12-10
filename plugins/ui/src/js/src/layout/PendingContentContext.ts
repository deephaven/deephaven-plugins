import { createContext, useContext, useLayoutEffect } from 'react';

/** Tracks content that is still loading. Provided by `PendingContentProvider`. */
export type PendingContentContextValue = {
  /**
   * Registers content that hasn't loaded yet. Stable for the life of the provider.
   * @returns A function that unregisters it once it has loaded
   */
  register: () => () => void;

  /** Whether any content is pending, as of the last render */
  hasPending: boolean;

  /**
   * Whether any content is pending right now, including content that registered after the last render
   * @returns True if any content is pending
   */
  isPending: () => boolean;
};

export const PendingContentContext =
  createContext<PendingContentContextValue | null>(null);

/**
 * Reports content that loads on its own, e.g. a widget from a URI, to the closest `PendingContentProvider`
 * while it's still loading.
 * @param isPending Whether the content is still loading, or failed to load
 */
export function usePendingContent(isPending: boolean): void {
  // The context value changes whenever `hasPending` does. Depend on `register`, which never changes,
  // rather than the whole value, so the effect below doesn't unregister and register again each time.
  // This component still re-renders on those changes, as it reads the context.
  const register = useContext(PendingContentContext)?.register;

  // A layout effect, so content that mounts in a commit is registered before any of that commit's
  // passive effects run, e.g. ones that act once nothing is pending
  useLayoutEffect(
    () => (isPending ? register?.() : undefined),
    [isPending, register]
  );
}

/**
 * Gets whether any content below the closest `PendingContentProvider` is still loading.
 * @returns The context value, or null if there is no provider
 */
export function usePendingContentState(): PendingContentContextValue | null {
  return useContext(PendingContentContext);
}
