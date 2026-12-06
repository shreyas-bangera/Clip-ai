export const bound = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
export function time(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return [Math.floor(total / 60), total % 60].map((value, index) => index ? String(value).padStart(2, '0') : String(value)).join(':');
}
export function bytes(size: number) {
  return size >= 1024 ** 3 ? (size / 1024 ** 3).toFixed(1) + ' GB' : (size / 1024 ** 2).toFixed(1) + ' MB';
}


export function progressDeadline(start: number, now: number, percent: number, previousPercent: number, previousDeadline?: number) {
  if (percent >= 100) return undefined;
  if (percent < 10 || percent <= previousPercent || now <= start) return previousDeadline;
  const end = now + (now - start) * (100 - percent) / percent;
  return Math.min(end, previousDeadline ?? end);
}

/** Runs `task` over `items` with at most `limit` in flight, keeping results in input order. */
export async function pool<T, R>(items: readonly T[], limit: number, task: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failure: unknown;
  const worker = async () => {
    while (next < items.length && failure === undefined) {
      const index = next++;
      try { results[index] = await task(items[index], index); }
      catch (error) { failure ??= error; }
    }
  };
  await Promise.all(Array.from({length: Math.max(1, Math.min(limit, items.length))}, worker));
  if (failure !== undefined) throw failure;
  return results;
}

/** Pulls the JSON object out of a model reply that may include code fences or a preamble. */
export function jsonText(text: string) {
  const trimmed = text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, '');
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return trimmed;
  const first = trimmed.indexOf('{');
  const last = trimmed.lastIndexOf('}');
  return first >= 0 && last > first ? trimmed.slice(first, last + 1) : trimmed;
}
