import { shareTitle } from '../src/lib/share-title';

// Only shared links reach this code (see run_worker_first in wrangler.jsonc). It gives each one its own
// title in link previews. The flights themselves sit after the # in the link, which is never sent here.
interface Element { setInnerContent(text: string): void; setAttribute(name: string, value: string): void; append(html: string, o: { html: boolean }): void }
interface Rewriter { on(selector: string, handler: { element(e: Element): void }): Rewriter; transform(r: Response): Response }
declare const HTMLRewriter: new () => Rewriter;

export default {
  async fetch(request: Request, env: { ASSETS: { fetch(r: Request | URL): Promise<Response> } }): Promise<Response> {
    const url = new URL(request.url);
    const page = await env.ASSETS.fetch(new URL('/', url));
    const title = shareTitle(url.searchParams.get('name'), url.searchParams.get('year'));
    const set = (value: string) => ({ element: (e: Element) => e.setAttribute('content', value) });
    return new HTMLRewriter()
      .on('title', { element: (e) => e.setInnerContent(title) })
      .on('meta[property="og:title"]', set(title))
      .on('meta[property="og:url"]', set(url.href))
      .on('meta[name="description"], meta[property="og:description"]', set('See every flight on a map, then make your own.'))
      .on('link[rel="canonical"]', { element: (e) => e.setAttribute('href', url.href) })
      .on('head', { element: (e) => e.append('<meta name="robots" content="noindex">', { html: true }) })
      .transform(page);
  },
};
