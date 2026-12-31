# flights.willmarsh.dev

Turns a year of flights into a short video or a set of pictures. Everything happens in the visitor's browser: files are read there, the video is encoded there, and no flight data is sent anywhere. Hosted as static files on a Cloudflare Worker (with a little code to title shared links), separate from the main site's Docker deploy (the Dockerfile only copies `client/` and `server/`).

| Folder | What |
|---|---|
| `src/lib/import/` | Readers for .ics, .eml, .mbox, CSV and other tables, and free text |
| `src/lib/prompt.ts` | The prompt visitors give their AI assistant. Its columns match `import/table.ts` |
| `src/lib/flights.ts`, `stats.ts` | Combining duplicates, ordering, totals |
| `src/render/recap.ts` | The video: layouts, timeline and panels |
| `src/render/globe.ts`, `glass.ts`, `export.ts` | Map, glass effect, MP4 and PNG export |
| `src/lib/assistants.ts` | AI assistants and which ones open with the question filled in |
| `src/lib/share.ts`, `worker/index.ts` | Shared links and their preview titles |
| `src/ui/Sky.tsx`, `Board.tsx` | The cloud background, and the departures board shown while a video is made |
| `src/ui/` | The pages. `App.tsx` maps addresses to them |
| `dev/frames.html` | Contact sheet of video frames for design checks. Not part of the build |

## Work on it

```bash
npm install
npm run dev
npm test
```

While `npm run dev` is running, open `/dev/frames.html?shape=vertical&t=1,3,5,9`, or add `&stills=1` for the pictures.

`npm run data` refreshes the airport list from OurAirports.

## Deploy

```bash
npx wrangler login   # once
npm run deploy       # tests, builds and publishes
```

The `custom_domain` route in `wrangler.jsonc` creates the DNS record and certificate.

## Good to know

- `public/_headers` sets a content security policy that blocks requests to other origins. That is what backs up the privacy promise on the page, so keep it if you add anything.
- The video grows with the number of flights, from about 15 seconds up to a minute. Flights play one after another. The timings are at the top of `src/render/recap.ts`.
- Shared links look like `/shared?name=Will&year=2026#flights=...`. Browsers never send the part after the `#`, so the server sees the name and year but not the flights.
- Assistant links that fill in the question (`?q=`) are mostly undocumented and can stop working. Recheck them now and then.
- Video needs WebCodecs. Browsers without it are offered the pictures.
- The bending at the edge of the page's glass panels is Chromium only. Other browsers get plain frosted glass. The glass inside the video is drawn on canvas and is the same everywhere.
- Flights are kept in `sessionStorage`, so they survive a refresh and are gone when the tab closes.
- Data: Natural Earth via world-atlas and us-atlas, OurAirports (public domain), Barlow (OFL).
