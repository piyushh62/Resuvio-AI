import { exportResume, CustomRequest } from '../controllers/export.controller';
import { Response } from 'express';
import puppeteer from 'puppeteer';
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

it('limits overlapping renders and releases the slot even if Chrome fails to launch', async () => {
    const launch = jest.mocked(puppeteer.launch);
    let fail!: () => void;
    launch.mockImplementationOnce(() => new Promise((_, reject) => {
        fail = () => reject(new Error('launch failed'));
    })).mockRejectedValueOnce(new Error('retry failed'));
    const req = { user: { uid: 'fixture' }, body: { format: 'pdf', html: '<p>Example</p>' } } as CustomRequest;
    const res = { setHeader: jest.fn(), status: jest.fn().mockReturnThis(), json: jest.fn() } as unknown as Response;
    const first = exportResume(req, res);
    await exportResume(req, res);
    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.setHeader).toHaveBeenCalledWith('Retry-After', '5');
    expect(launch).toHaveBeenCalledTimes(1);
    fail();
    await first;
    await exportResume(req, res);
    expect(launch).toHaveBeenCalledTimes(2);
});
