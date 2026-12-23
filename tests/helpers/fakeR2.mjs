// In-memory stand-in for an R2 bucket binding, shaped like the Workers R2 API (head/get/put).
// Options let a test make any call fail, to prove a failed read or write is never treated as success.
export function fakeBucket({ failHead = false, failPut = false, failGet = null } = {}) {
  const objects = new Map();
  const log = { head: [], get: [], put: [] };
  return {
    objects, log,
    async head(key) {
      log.head.push(key);
      if (failHead) throw new Error('r2 head down');
      return objects.has(key) ? { key, size: objects.get(key).bytes.length } : null;
    },
    async put(key, bytes, options) {
      log.put.push(key);
      if (failPut) throw new Error('r2 put down');
      objects.set(key, { bytes: new Uint8Array(bytes), options });
      return { key };
    },
    async get(key, options = {}) {
      log.get.push(key);
      if (failGet) throw failGet;
      const hit = objects.get(key);
      if (!hit) return null;
      const size = hit.bytes.length;
      let offset = 0; let length = size;
      const range = options.range && typeof options.range.get === 'function' ? options.range.get('range') : null;
      const m = range && /^bytes=(\d+)-(\d*)$/.exec(range);
      if (m) {
        offset = Number(m[1]);
        const end = m[2] === '' ? size - 1 : Math.min(size - 1, Number(m[2]));
        if (offset >= size) throw new Error('The requested range is not satisfiable (10039)');
        length = end - offset + 1;
      }
      return {
        body: new Blob([hit.bytes.slice(offset, offset + length)]).stream(),
        size, httpEtag: '"etag"', range: { offset, length },
        writeHttpMetadata(headers) { if (hit.options?.httpMetadata?.contentType) headers.set('content-type', hit.options.httpMetadata.contentType); }
      };
    }
  };
}
