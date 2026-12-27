// Index owns the route stack. Let the mounted screen consume back for its
// local overlays and phone detail pane before popping the entire route.
type Handler = (overlayOnly: boolean) => boolean
const handlers: Map<string, Handler> = new Map()

export function setBackHandler(route: string, handler: Handler): void {
  handlers.set(route, handler)
}

export function clearBackHandler(route: string): void {
  handlers.delete(route)
}

export function consumeBack(route: string, overlayOnly: boolean = false): boolean {
  const handler = handlers.get(route)
  return handler ? handler(overlayOnly) : false
}
