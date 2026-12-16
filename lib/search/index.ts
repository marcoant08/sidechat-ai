import { googleSearch } from './google';
import { tavilySearch } from './tavily';
import type { SearchCredentials, SearchProviderId, SearchResponse } from './types';

/**
 * Executa a busca no provedor escolhido, normalizando a resposta. Este é o
 * único ponto que o background conhece, então trocar/adicionar provedores não
 * afeta o resto da extensão.
 */
export async function runSearch(options: {
  provider: SearchProviderId;
  query: string;
  credentials: SearchCredentials;
}): Promise<SearchResponse> {
  switch (options.provider) {
    case 'tavily':
      return tavilySearch({
        query: options.query,
        credentials: options.credentials,
      });
    case 'google':
      return googleSearch({
        query: options.query,
        credentials: options.credentials,
      });
    default:
      throw new Error(`Provedor de busca não suportado: ${options.provider}`);
  }
}

export { formatSearchResults } from './format';
