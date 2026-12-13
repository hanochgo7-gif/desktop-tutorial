import { useSyncExternalStore } from "react";

const noop = () => () => {};
/** False during SSR and hydration, true afterwards, without a setState-in-effect round trip. */
export const useMounted = () => useSyncExternalStore(noop, () => true, () => false);
