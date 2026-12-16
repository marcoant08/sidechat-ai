/**
 * Tipos neutros da camada de busca. Cada provedor concreto (Tavily, Google…)
 * implementa a mesma forma de resposta, para o resto da extensão não depender
 * de um provedor específico.
 */

export type SearchProviderId = 'tavily' | 'google';

export interface SearchResult {
  title: string;
  link: string;
  snippet: string;
}

export interface SearchResponse {
  /** Resumo pronto gerado pelo provedor, quando houver. */
  answer?: string;
  results: SearchResult[];
}

/** Credenciais de um provedor: mapa campo → valor. */
export type SearchCredentials = Record<string, string | undefined>;

export interface SearchFieldDefinition {
  key: string;
  label: string;
  placeholder: string;
  /** Campo sensível (renderizado como senha). */
  secret?: boolean;
}

export interface SearchProviderDefinition {
  id: SearchProviderId;
  label: string;
  hint: string;
  /** Funciona sem nenhuma credencial (ex.: Tavily keyless). */
  keyless?: boolean;
  fields: SearchFieldDefinition[];
}

export const SEARCH_PROVIDERS: SearchProviderDefinition[] = [
  {
    id: 'tavily',
    label: 'Tavily',
    hint: '1.000 buscas/mês grátis com API key. Sem key, usa o modo keyless do Tavily (limitado pela taxa de uso).',
    keyless: true,
    fields: [
      {
        key: 'apiKey',
        label: 'Tavily API key (opcional)',
        placeholder: 'tvly-…',
        secret: true,
      },
    ],
  },
  {
    id: 'google',
    label: 'Google (Custom Search)',
    hint: 'Precisa de API key e cx. A API está fechada para novos clientes e será descontinuada em 01/01/2027.',
    fields: [
      {
        key: 'apiKey',
        label: 'Google API key',
        placeholder: 'AIza…',
        secret: true,
      },
      {
        key: 'cx',
        label: 'Search engine ID (cx)',
        placeholder: 'ex: 017576662512468239146:omuauf_lfve',
      },
    ],
  },
];

export function getSearchProvider(
  id: SearchProviderId,
): SearchProviderDefinition {
  const found = SEARCH_PROVIDERS.find((p) => p.id === id);
  if (!found) throw new Error(`Provedor de busca desconhecido: ${id}`);
  return found;
}

export function isSearchProviderId(value: unknown): value is SearchProviderId {
  return value === 'tavily' || value === 'google';
}

/** Provedor pronto para buscar: keyless ou com os campos obrigatórios. */
export function isSearchReady(
  provider: SearchProviderId,
  credentials: SearchCredentials,
): boolean {
  const definition = getSearchProvider(provider);
  if (definition.keyless && !hasAnyCredential(definition, credentials)) {
    return true;
  }
  return definition.fields.every((field) => Boolean(credentials[field.key]?.trim()));
}

function hasAnyCredential(
  definition: SearchProviderDefinition,
  credentials: SearchCredentials,
): boolean {
  return definition.fields.some((field) => Boolean(credentials[field.key]?.trim()));
}
