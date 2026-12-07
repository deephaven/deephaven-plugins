import { createContext, useContext, useLayoutEffect } from 'react';

/** Registers content that is still loading. Provided by `PendingContentProvider`. */
export type PendingContentRegistry = {
  /**
   * Registers content that hasn't loaded yet.
   * @returns A function that unregisters it once it has loaded
   */
  register: () => () => void;
};

/** Whether any content is still loading. Provided by `PendingContentProvider`. */
export type PendingContentState = {
  /** Whether any content is pending, as of the last render */
  hasPending: boolean;

  /**
   * Whether any content is pending right now, including content that registered after the last render
   * @returns True if any content is pending
   */
  isPending: () => boolean;
};

// Separate contexts, so content that registers doesn't re-render, and register again, whenever the state changes
export const PendingContentRegistryContext =
  createContext<PendingContentRegistry | null>(null);

export const PendingContentStateContext =
  createContext<PendingContentState | null>(null);

/**
 * Reports content that loads on its own, e.g. a widget from a URI, to the closest `PendingContentProvider`
 * while it's still loading.
 * @param isPending Whether the content is still loading, or failed to load
 */
export function usePendingContent(isPending: boolean): void {
  const registry = useContext(PendingContentRegistryContext);

  // A layout effect, so content that mounts in a commit is registered before any of that commit's
  // passive effects run, e.g. ones that act once nothing is pending
  useLayoutEffect(
    () => (isPending ? registry?.register() : undefined),
    [isPending, registry]
  );
}

/**
 * Gets whether any content below the closest `PendingContentProvider` is still loading.
 * @returns The state, or null if there is no provider
 */
export function usePendingContentState(): PendingContentState | null {
  return useContext(PendingContentStateContext);
}
