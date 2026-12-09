# Luck Pool worker

A tiny Cloudflare Worker + D1 database behind the "Luck Pool" button on the homepage.
It keeps one counter per country (from Cloudflare's `request.cf.country`); no IPs or
other personal data are stored.

- `GET  /luck` returns `{ total, countries: [{ country, count }] }`
- `POST /luck` with body `{"n": 3}` adds 1–20 luck for the caller's country

## Deploy

```
cd luck-worker
npx wrangler login
npx wrangler d1 create luck-pool          # copy the database_id into wrangler.toml
npx wrangler d1 execute luck-pool --remote --file=schema.sql
npx wrangler deploy                       # prints https://luck-pool.<subdomain>.workers.dev
```

Then set `LUCK_API` in `index.html` to `https://luck-pool.<subdomain>.workers.dev/luck`.
