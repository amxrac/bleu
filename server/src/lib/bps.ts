export const BPS = 10_000;
export const bpsChange = (base: number, next: number): number =>
  ((next - base) / base) * BPS;
