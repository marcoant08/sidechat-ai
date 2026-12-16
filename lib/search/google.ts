import type { SearchCredentials, SearchResponse } from './types';

const ENDPOINT = 'https://www.googleapis.com/customsearch/v1';
const MAX_RESULTS = 5;

/**
 * Google Custom Search JSON API (Programmable Search Engine). Requer `apiKey`
 * e `cx`. A API está fechada para novos clientes e será descontinuada em
 * 01/01/2027; mantida aqui para quem já tem acesso.
 * Docs: https://developers.google.com/custom-search/v1/overview
 */
export async function googleSearch(options: {
  query: string;
  credentials: SearchCredentials;
}): Promise<SearchResponse> {
  const apiKey = options.credentials.apiKey?.trim();
  const cx = options.credentials.cx?.trim();
  const query = options.query.trim();
  if (!apiKey || !cx) {
    throw new Error('Busca no Google sem credenciais configuradas.');
  }
  if (!query) return { results: [] };

  const url = new URL(ENDPOINT);
  url.searchParams.set('key', apiKey);
  url.searchParams.set('cx', cx);
  url.searchParams.set('q', query);
  url.searchParams.set('num', String(MAX_RESULTS));

  const response = await fetch(url.toString(), { method: 'GET' });
  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Google Search error ${response.status}: ${
        errText.slice(0, 300) || response.statusText
      }`,
    );
  }

  const json = (await response.json()) as {
    items?: Array<{ title?: string; link?: string; snippet?: string }>;
  };

  const results = (json.items ?? [])
    .map((item) => ({
      title: (item.title ?? '').trim(),
      link: (item.link ?? '').trim(),
      snippet: (item.snippet ?? '').trim(),
    }))
    .filter((result) => result.link || result.snippet);

  return { results };
}
