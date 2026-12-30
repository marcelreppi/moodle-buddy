const EVENT_LOOP_TURNS = 20

/** Resolves once every queued microtask and timer-free continuation has run. */
export async function settle() {
  for (let turn = 0; turn < EVENT_LOOP_TURNS; turn++) {
    await new Promise((resolve) => setTimeout(resolve, 0))
  }
}
