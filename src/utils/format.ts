export const bound = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));
export function time(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return [Math.floor(total / 60), total % 60].map((value, index) => index ? String(value).padStart(2, '0') : String(value)).join(':');
}
export function bytes(size: number) {
  return size >= 1024 ** 3 ? (size / 1024 ** 3).toFixed(1) + ' GB' : (size / 1024 ** 2).toFixed(1) + ' MB';
}
