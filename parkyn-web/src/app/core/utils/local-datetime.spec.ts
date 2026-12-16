import { ceilToLocalMinute, localInputToIso, toLocalInputValue } from './local-datetime';

describe('local-datetime', () => {
  it('formats a local date as yyyy-MM-ddTHH:mm', () => {
    expect(toLocalInputValue(new Date(2030, 0, 10, 9, 5))).toBe('2030-01-10T09:05');
  });

  it('converts the local value to an ISO instant', () => {
    expect(localInputToIso('2030-01-10T09:30')).toBe(new Date(2030, 0, 10, 9, 30).toISOString());
  });

  it('rounds up to the next full minute', () => {
    expect(ceilToLocalMinute(new Date(2030, 0, 10, 12, 0, 30))).toBe('2030-01-10T12:01');
    // Passage de minuit : le jour et le mois changent
    expect(ceilToLocalMinute(new Date(2030, 0, 31, 23, 59, 30))).toBe('2030-02-01T00:00');
  });

  it('keeps an exact minute', () => {
    expect(ceilToLocalMinute(new Date(2030, 0, 10, 12, 0, 0, 0))).toBe('2030-01-10T12:00');
  });
});
