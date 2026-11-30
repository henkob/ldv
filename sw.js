const SHELL = 'ldv-shell-v3.224';
const AUDIO = 'ldv-pod-audio-v1';
const ROOT = new URL('./', self.registration.scope);
const INDEX = new URL('index.html', ROOT).href;
const OFFLINE_SCRIPT = new URL('js/offline.js?v=3.224', ROOT).href;
const READING_COPY = new URL('reseinfo-offline', ROOT).href;
const READING_PATH = new URL(READING_COPY).pathname;
const STYLESHEET = new URL('ldv-design-system.css?v=3.221', ROOT).href;

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(SHELL);
    await cache.addAll([READING_COPY, STYLESHEET, OFFLINE_SCRIPT].map(
      url => new Request(url, {cache:'reload', mode:'same-origin', redirect:'error'})
    ));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('ldv-shell-') && name !== SHELL).map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

async function serveAudio(request) {
  const cached = await (await caches.open(AUDIO)).match(request.url);
  if (!cached) return fetch(request);
  const range = request.headers.get('range');
  if (!range) return cached;
  const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
  if (!match || (!match[1] && !match[2])) return cached;
  const bytes = await cached.arrayBuffer();
  const size = bytes.byteLength;
  const start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
  const end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : size - 1;
  if (start >= size || end < start) {
    return new Response(null, {status:416, headers:{'Content-Range':'bytes */' + size}});
  }
  return new Response(bytes.slice(start, end + 1), {status:206, headers:{
    'Content-Type':'audio/mpeg', 'Accept-Ranges':'bytes',
    'Content-Range':`bytes ${start}-${end}/${size}`, 'Content-Length':String(end - start + 1)
  }});
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== ROOT.origin) return;
  if ([STYLESHEET, OFFLINE_SCRIPT].includes(url.href)) {
    event.respondWith((async () => {
      const cache = await caches.open(SHELL);
      return (await cache.match(request)) || fetch(request);
    })());
  } else if (url.pathname.startsWith(ROOT.pathname + 'pod/') && url.pathname.endsWith('.mp3')) {
    event.respondWith(serveAudio(request));
  } else if (request.mode === 'navigate' && [ROOT.pathname, new URL(INDEX).pathname, READING_PATH, READING_PATH + '.html'].includes(url.pathname)) {
    event.respondWith((async () => {
      const cached = await (await caches.open(SHELL)).match(READING_COPY);
      if (url.pathname === READING_PATH && cached) return cached;
      if (!self.navigator.onLine && cached) return cached;
      let response;
      try {
        response = await fetch(request);
        if (response.status < 500) return response;
      } catch { /* A network failure can still use the public reading copy. */ }
      return cached || response || Response.error();
    })());
  }
});
