import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import ipaddr from 'ipaddr.js';
import { InputError, maxBytes } from './schemas.js';

export function publicAddress(address: string) {
  const ip = ipaddr.process(address);
  if (ip.range() !== 'unicast') return false;
  // Restrict IPv6 to global unicast and exclude transition networks.
  if (ip.kind() === 'ipv6') {
    const [first, second] = (ip as ipaddr.IPv6).parts;
    return (first & 0xe000) === 0x2000 && first !== 0x2002 && !(first === 0x2001 && second < 0x200);
  }
  return ip.toString() !== '168.63.129.16';
}

const tooLarge = () => new InputError('Input exceeds 10 MB');
async function download(url: URL, signal: AbortSignal, redirects = 0): Promise<Buffer> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    /(^|\.)localhost\.?$/i.test(host) ||
    redirects > 4
  )
    throw new InputError('Blocked URL');
  const addresses = isIP(host) ? [{ address: host }] : await lookup(host, { all: true });
  if (!addresses.length || !addresses.every((a) => publicAddress(a.address)))
    throw new InputError('Blocked address');
  signal.throwIfAborted();
  // Pin the connection to the checked address. Preserve Host and TLS identity.
  const secure = url.protocol === 'https:';
  const response = await new Promise<http.IncomingMessage>((resolve, reject) => {
    (secure ? https : http)
      .get(
        {
          hostname: addresses[0].address,
          port: url.port || undefined,
          path: url.pathname + url.search,
          headers: { Host: url.host },
          agent: false,
          ...(secure && !isIP(host) ? { servername: host } : {}),
          signal,
        },
        resolve,
      )
      .on('error', reject);
  });
  const status = response.statusCode ?? 0;
  if ([301, 302, 303, 307, 308].includes(status) && response.headers.location) {
    response.destroy();
    return download(new URL(response.headers.location, url), signal, redirects + 1);
  }
  if (status !== 200) {
    response.destroy();
    throw new InputError('Download failed');
  }
  if (Number(response.headers['content-length']) > maxBytes) {
    response.destroy();
    throw tooLarge();
  }
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of response) {
    length += chunk.length;
    if (length > maxBytes) throw tooLarge();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, length);
}

export function bounded(data: Buffer) {
  if (data.length > maxBytes) throw tooLarge();
  return data;
}
export function decode(data: string) {
  const raw = data.replace(/^data:[^,]*;base64,/i, '').replace(/\s/g, '');
  if (!raw || raw.length % 4 === 1 || !/^[A-Za-z0-9+/]+={0,2}$/.test(raw))
    throw new InputError('Invalid base64');
  return bounded(Buffer.from(raw, 'base64'));
}
export async function fetchBytes(value: string) {
  const controller = new AbortController();
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      download(new URL(value), controller.signal),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new InputError('Download timed out'));
        }, 10000);
      }),
    ]);
  } catch (error) {
    if (error instanceof InputError) throw error;
    throw new InputError('Invalid URL or download failed');
  } finally {
    clearTimeout(timer);
  }
}
