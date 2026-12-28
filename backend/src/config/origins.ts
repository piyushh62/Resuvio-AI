// Keep FRONTEND_URL as the canonical address for referral links.
export function allowedOrigins(primary?: string, additional = ''): string[] {
    const origins = [primary, ...additional.split(',')].flatMap(value => {
        if (!value?.trim()) return [];
        const url = new URL(value.trim());
        if (!['http:', 'https:'].includes(url.protocol) || url.hostname.includes('*') ||
            url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
            throw new Error('Expected an exact HTTP(S) frontend origin');
        }
        return [url.origin];
    });
    return [...new Set(origins)];
}
