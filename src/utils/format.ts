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
