import type { SearchCredentials, SearchResponse } from './types';

const ENDPOINT = 'https://api.tavily.com/search';
const MAX_RESULTS = 5;

/**
 * Tavily Search API. Com `apiKey`, usa o free tier da conta; sem key, cai no
 * modo keyless (`X-Tavily-Access-Mode: keyless`), gratuito e rate-limited.
 * Docs: https://docs.tavily.com/documentation/api-reference/endpoint/search
 */
export async function tavilySearch(options: {
  query: string;
  credentials: SearchCredentials;
}): Promise<SearchResponse> {
  const query = options.query.trim();
  if (!query) return { results: [] };

  const apiKey = options.credentials.apiKey?.trim();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (apiKey) {
    headers.Authorization = `Bearer ${apiKey}`;
  } else {
    headers['X-Tavily-Access-Mode'] = 'keyless';
  }

  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      query,
      search_depth: 'basic',
      max_results: MAX_RESULTS,
      include_answer: 'basic',
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Tavily error ${response.status}: ${
        errText.slice(0, 300) || response.statusText
      }`,
    );
  }

  const json = (await response.json()) as {
    answer?: string;
    results?: Array<{ title?: string; url?: string; content?: string }>;
  };

  const results = (json.results ?? [])
    .map((item) => ({
      title: (item.title ?? '').trim(),
      link: (item.url ?? '').trim(),
      snippet: (item.content ?? '').trim(),
    }))
    .filter((result) => result.link || result.snippet);

  return {
    answer: json.answer?.trim() || undefined,
    results,
  };
}
