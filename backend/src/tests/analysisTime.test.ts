import { analysisTime } from '../models/analysisTime';

it.each([
    { seconds: 0, nanoseconds: 123000000 },
    { _seconds: 0, _nanoseconds: 123000000 },
    new Date(123), 123, '1970-01-01T00:00:00.123Z',
])('normalizes %p', value => {
    expect(analysisTime(value)).toBe('1970-01-01T00:00:00.123Z');
});

it.each([null, {}, 'invalid', undefined])('does not invent a date for %p', value => {
    expect(analysisTime(value)).toBeNull();
});
