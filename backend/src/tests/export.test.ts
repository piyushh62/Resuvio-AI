import { isAllowedResource } from '../controllers/export.controller';

jest.mock('puppeteer', () => ({ launch: jest.fn() }));

describe('PDF export resource filter', () => {
    it.each(['about:blank', 'data:image/png;base64,AA', 'https://fonts.gstatic.com/s/a.woff2'])(
        'allows %s', url => expect(isAllowedResource(url)).toBe(true),
    );

    it.each([
        'http://169.254.169.254/latest/meta-data/',
        'http://localhost:3001/',
        'file:///etc/passwd',
        'https://fonts.googleapis.com.evil.example/a.css',
    ])('blocks %s', url => expect(isAllowedResource(url)).toBe(false));
});
