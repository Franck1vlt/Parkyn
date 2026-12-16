import { localInputToIso, toLocalInputValue } from './local-datetime';

describe('local-datetime', () => {
  it('formats a local date as yyyy-MM-ddTHH:mm', () => {
    expect(toLocalInputValue(new Date(2030, 0, 10, 9, 5))).toBe('2030-01-10T09:05');
  });

  it('converts the local value to an ISO instant', () => {
    expect(localInputToIso('2030-01-10T09:30')).toBe(new Date(2030, 0, 10, 9, 30).toISOString());
  });
});
