export class CareError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function invalid(field: string): never {
  throw new CareError(400, 'invalid_input', `${field} 값을 확인해 주세요.`);
}

export function text(value: unknown, field: string) {
  if (typeof value !== 'string' || !value.trim()) invalid(field);
  return value.trim();
}

export function id(value: string | undefined) {
  const n = Number(value);
  if (!value || !/^[1-9]\d*$/.test(value) || !Number.isSafeInteger(n)) invalid('id');
  return n;
}

export function day(value: unknown, field: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) invalid(field);
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed) || new Date(parsed).toISOString().slice(0, 10) !== value) invalid(field);
  return value;
}

export function instant(value: unknown, field: string) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) invalid(field);
  day(value.slice(0, 10), field);
  const seconds = Date.parse(value) / 1000;
  if (!Number.isFinite(seconds)) invalid(field);
  return seconds;
}
