'use strict';
function readBody(req) {
  return new Promise((resolve, reject) => {
    let bytes = 0;
    const chunks = [];
    req.on('data', chunk => {
      bytes += chunk.length;
      if (bytes <= 4096) chunks.push(chunk);
      else reject(413);
    });
    req.on('end', () => {
      if (bytes > 4096) return;
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!value || Array.isArray(value) || typeof value !== 'object') return reject(400);
        resolve(value);
      } catch { reject(400); }
    });
    req.on('error', () => reject(400));
  });
}

function rateLimit() {
  const limits = new Map();
  function check(key, time, max) {
    const entry = limits.get(key);
    if (!entry || time >= entry.until) {
      if (!entry && limits.size >= 4000) return true;
      limits.set(key, { count: 1, until: time + 10_000 });
      return false;
    }
    return ++entry.count > max;
  }
  function prune(time) {
    for (const [key, entry] of limits) if (time >= entry.until) limits.delete(key);
  }
  return { check, prune };
}
module.exports = { readBody, rateLimit };
