import type { Caption, Options } from '../../types';

// Kept free of runtime imports so the Node media test can load it directly.
const bound = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/**
 * Nudges a clip so it opens on a natural pause or scene cut and does not end mid-sentence.
 * Start moves at most 3 s earlier or 2 s later; the length may change by up to 3 s within the allowed range.
 */
export function snapWindow<T extends {start: number; end: number}>(moment: T, segments: Caption[], cuts: number[], duration: number, options: Options): T {
  const length = moment.end - moment.start;
  const minimum = Math.max(options.recap ? 90 : 30, Math.min(length, options.length) - 3);
  const maximum = Math.min(options.recap ? 179 : 60, Math.max(length, options.length) + 3, duration);
  const pauses = segments.flatMap((segment, index) =>
    index === 0 || segment.start - segments[index - 1].end >= 0.3 ? [Math.max(0, segment.start - 0.25)] : []);
  const boundaries = [...pauses, ...cuts].filter(at => at >= moment.start - 3 && at <= moment.start + 2);
  // Prefer a cut that lines up with a pause, then whichever boundary is closest.
  const scored = boundaries.map(at => ({at, cost: Math.abs(at - moment.start) - (cuts.some(cut => Math.abs(cut - at) < 0.6) && pauses.some(p => Math.abs(p - at) < 0.6) ? 1.5 : 0)}));
  let start = scored.sort((a, b) => a.cost - b.cost)[0]?.at ?? moment.start;
  start = bound(start, 0, Math.max(0, duration - minimum));
  let end = Math.min(duration, start + length);
  const cutting = segments.find(segment => segment.start < end - 0.2 && segment.end > end + 0.1);
  if (cutting) {
    if (cutting.end + 0.4 - start <= maximum) end = Math.min(duration, cutting.end + 0.4);
    else if (cutting.start - 0.15 - start >= minimum) end = cutting.start - 0.15;
  }
  end = bound(end, start + Math.min(minimum, duration - start), Math.min(duration, start + maximum));
  return {...moment, start: +start.toFixed(3), end: +end.toFixed(3)};
}
