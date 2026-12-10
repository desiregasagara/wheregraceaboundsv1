// Small helpers for words shown to people, shared by pages and emails.

/** Someone's first name, from their full name: "Ada Lovelace" → "Ada". */
export const firstName = (name: string) => name.trim().split(/\s+/)[0] ?? name;

/** A count with its noun: plural(1, "date", "dates") → "1 date". */
export const plural = (n: number, one: string, many: string) =>
  `${n} ${n === 1 ? one : many}`;
