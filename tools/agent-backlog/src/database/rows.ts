export function readString(row: Record<string, unknown>, key: string): string {
  const value = row[key];
  if (typeof value !== 'string') {
    throw new Error(`Expected ${key} to be a string.`);
  }
  return value;
}

export function readNullableString(
  row: Record<string, unknown>,
  key: string,
): string | null {
  const value = row[key];
  if (value === null) return null;
  if (typeof value !== 'string') {
    throw new Error(`Expected ${key} to be a string or null.`);
  }
  return value;
}

export function readNumber(row: Record<string, unknown>, key: string): number {
  const value = row[key];
  if (typeof value !== 'number') {
    throw new Error(`Expected ${key} to be a number.`);
  }
  return value;
}

export function readNullableNumber(
  row: Record<string, unknown>,
  key: string,
): number | null {
  const value = row[key];
  if (value === null) return null;
  if (typeof value !== 'number') {
    throw new Error(`Expected ${key} to be a number or null.`);
  }
  return value;
}
