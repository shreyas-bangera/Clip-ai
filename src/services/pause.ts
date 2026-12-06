export class ProcessingPaused extends Error {
  constructor() {
    super('Paused. Resume to continue from your saved progress.');
  }
}

export function checkPaused(signal?: AbortSignal) {
  if (signal?.aborted) throw new ProcessingPaused();
}
