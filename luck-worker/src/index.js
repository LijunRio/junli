// Luck Pool — a tiny shared counter for the homepage.
//
//   GET  /luck          -> { total, countries: [{ country, count }, ...] }
//   POST /luck  {n: 3}  -> adds n luck (1..20) for the caller's country, returns the same stats
//
// The country comes from Cloudflare's own request metadata (request.cf.country);
// no IP address or other personal data is stored, only one counter per country.

const MAX_PER_REQUEST = 20;

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
};

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS },
  });
}

async function readStats(db) {
  const { results } = await db
    .prepare('SELECT country, count FROM luck ORDER BY count DESC')
    .all();
  const total = results.reduce((sum, row) => sum + row.count, 0);
  return { total, countries: results };
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    if (url.pathname !== '/luck') {
      return json({ error: 'not found' }, 404);
    }

    if (request.method === 'GET') {
      return json(await readStats(env.DB));
    }

    if (request.method === 'POST') {
      // Light abuse guard: limit how often one connection can add luck.
      // The key is only used by the rate limiter and never stored.
      if (env.LUCK_LIMITER) {
        const key = request.headers.get('CF-Connecting-IP') || 'anon';
        const { success } = await env.LUCK_LIMITER.limit({ key });
        if (!success) {
          return json({ error: 'slow down', ...(await readStats(env.DB)) }, 429);
        }
      }

      let n = 1;
      try {
        const body = await request.json();
        n = Number.parseInt(body && body.n, 10);
      } catch (e) {
        n = 1;
      }
      if (!Number.isFinite(n) || n < 1) n = 1;
      n = Math.min(n, MAX_PER_REQUEST);

      const country = (request.cf && /^[A-Z]{2}$/.test(request.cf.country || ''))
        ? request.cf.country
        : 'XX';

      await env.DB
        .prepare('INSERT INTO luck (country, count) VALUES (?1, ?2) ' +
                 'ON CONFLICT(country) DO UPDATE SET count = count + ?2')
        .bind(country, n)
        .run();

      return json({ added: n, country, ...(await readStats(env.DB)) });
    }

    return json({ error: 'method not allowed' }, 405);
  },
};
