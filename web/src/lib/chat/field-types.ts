export type ChatField = {
  key: string;
  label: string;
  type: 'text'|'date'|'datetime'|'time'|'month'|'number'|'integer'|'choice'|'boolean'|'object'|'array';
  options?: string[];
  optional?: boolean;
  initial?: string;
};

export function facilityDate(now = Date.now()) {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10);
}
