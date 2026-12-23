// Serves one object from an R2 binding with Range support (iOS Safari will not play video or audio
// without Range). Shape follows the R2 Workers API reference: get(key, { range: Headers }), an
// unsatisfiable range throws an error ending in (10039), and R2ObjectBody.range describes the bytes.
export async function serveR2Object(bucket, key, request, { contentType, cacheControl = 'private, max-age=3600' } = {}) {
  if (!bucket || typeof bucket.get !== 'function') return new Response('Not found', { status: 404 });
  let object;
  try {
    object = await bucket.get(key, { range: request.headers });
  } catch (error) {
    if (/\(10039\)\s*$/.test(String(error?.message || ''))) return new Response('Range not satisfiable', { status: 416 });
    return new Response('Media is unavailable right now', { status: 503 });
  }
  if (!object || !object.body) return new Response('Not found', { status: 404 });
  const headers = new Headers();
  if (typeof object.writeHttpMetadata === 'function') object.writeHttpMetadata(headers);
  if (contentType) headers.set('content-type', contentType);
  headers.set('etag', object.httpEtag);
  headers.set('accept-ranges', 'bytes');
  headers.set('cache-control', cacheControl);
  headers.set('x-content-type-options', 'nosniff');
  const range = object.range;
  const partial = Boolean(range) && (range.offset > 0 || range.length < object.size);
  if (!partial) {
    headers.set('content-length', String(object.size));
    return new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers });
  }
  headers.set('content-range', `bytes ${range.offset}-${range.offset + range.length - 1}/${object.size}`);
  headers.set('content-length', String(range.length));
  return new Response(request.method === 'HEAD' ? null : object.body, { status: 206, headers });
}
