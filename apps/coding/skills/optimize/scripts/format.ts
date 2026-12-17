type Interval = { readonly low: number; readonly high: number };

export const number = (value: number) =>
  Number(value.toPrecision(4)).toString();

export const signed = (value: number) =>
  `${value > 0 ? '+' : ''}${number(value)}`;

export const range = ({ low, high }: Interval) =>
  `${number(low)}–${number(high)}`;

export const probability = (value: number) =>
  value < 0.0001 ? '<0.0001' : value.toFixed(4);

/** The database holds no sweep compare can read, or one it cannot compare. */
export class RefusedError extends Error {
  override name = 'RefusedError';
}
