import { useSyncExternalStore } from 'react'

const subscribe = () => () => {}

/** False on the server and while hydrating, as raw HTML can only be sanitised with a DOM. */
export function useCanRenderHtml() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )
}
