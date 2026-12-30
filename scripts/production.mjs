import { pathToFileURL } from 'node:url';

const site = 'https://resuvio-ai.vercel.app';
const api = 'https://resuvio-ai.onrender.com';

export async function probe(name, get = fetch) {
  async function read(url, status, mime) {
    const r = await get(url, {
      headers: { Origin: site },
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
    });
    if (r.status !== status) throw Error('HTTP ' + r.status + ', expected ' + status);
    if (!mime.test(r.headers.get('content-type'))) throw Error('Unexpected content type');
    if (url.startsWith(api + '/') && !r.headers.has('ratelimit')) throw Error('Missing rate limit header');
    if (url.startsWith(api + '/') && r.headers.get('access-control-allow-origin') !== site) {
      throw Error('Unexpected CORS origin');
    }
    return r;
  }
  if (name === 'frontend') {
    const html = await (await read(site + '/', 200, /^text\/html\b/i)).text();
    const entry = html.match(/<script\b[^>]*\bsrc="(\/assets\/index-[\w-]+\.js)"/)?.[1];
    if (!html.includes('id="root"') || !entry) throw Error('Missing app shell or entry script');
    const script = await read(site + entry, 200, /^(application|text)\/javascript\b/i);
    if (!(await script.text()).trim()) throw Error('Empty entry script');
  } else if (name === 'backend') {
    const json = /^application\/json\b/i;
    const limits = await (await read(api + '/api/credits/limits', 200, json)).json();
    if (!Number.isFinite(limits?.limits?.seeker?.pdfDownload?.limit)) throw Error('Invalid limits response');
    for (const path of ['/api/credits/usage', '/api/payments/status']) {
      const response = await read(api + path, 401, json);
      if (!/^Unauthorized/i.test((await response.json())?.message)) throw Error('Unexpected authentication response');
    }
  } else throw Error('Unknown service');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const service = process.argv[2];
  for (let attempt = 1; attempt <= 2; attempt++) {
    const start = Date.now();
    try {
      await probe(service);
      console.log(service, 'passed in', Date.now() - start, 'ms');
      break;
    } catch (err) {
      // Never print production response content, including JSON parse errors.
      console.error(service, 'attempt', attempt, err.constructor === Error ? err.message : err.name);
      if (attempt === 2) process.exitCode = 1;
      else await new Promise(resolve => setTimeout(resolve, 10000));
    }
  }
}
