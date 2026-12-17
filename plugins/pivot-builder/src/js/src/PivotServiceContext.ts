import { createContext, useContext } from 'react';

/**
 * Availability status of the CorePlus pivot feature on the worker backing the
 * current panel. The middleware probes `PivotService.getInstance(sourceTable)`
 * once the model is available and exposes the result to the sidebar
 * `CreatePivotPage` via this context.
 */
export type PivotServiceStatus = 'loading' | 'ready' | 'unavailable';

export type PivotServiceContextValue = {
  status: PivotServiceStatus;
};

export const PivotServiceContext = createContext<PivotServiceContextValue>({
  status: 'loading',
});

export function usePivotServiceStatus(): PivotServiceStatus {
  return useContext(PivotServiceContext).status;
}
