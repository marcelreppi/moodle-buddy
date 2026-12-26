/**
 * A copy of popup state that can be sent as a message. Firefox clones a message instead of
 * turning it into JSON, and it cannot clone the proxies Vue wraps reactive state in. A shallow
 * copy is not enough: an array inside a resource, such as its subfolders, is a proxy of its own.
 */
export function toMessagePayload<T>(reactiveState: T): T {
  return JSON.parse(JSON.stringify(reactiveState)) as T
}
