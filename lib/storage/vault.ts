import { type ProviderId, PROVIDERS } from '../providers/types';
import {
  isSearchProviderId,
  isSearchReady,
  type SearchCredentials,
  type SearchProviderId,
} from '../search/types';

const VAULT_STORAGE_KEY = 'sidechat_vault';

export type ProviderKeyMap = Partial<Record<ProviderId, string>>;

/** Bloco de busca: provedor escolhido + credenciais por provedor. */
export interface SearchState {
  provider: SearchProviderId;
  credentials: Partial<Record<SearchProviderId, SearchCredentials>>;
}

/**
 * Armazenamento local das API keys. Não há senha: as keys ficam neste
 * navegador, em `chrome.storage.local`. Cofres antigos cifrados com senha
 * mestre são descartados na primeira leitura — sem a senha não há como
 * recuperar o conteúdo.
 */
interface VaultStorage {
  keys: ProviderKeyMap;
  search: SearchState;
}

const emptySearchState = (): SearchState => ({
  provider: 'tavily',
  credentials: {},
});

function normalizeSearchState(value: unknown): SearchState {
  if (!value || typeof value !== 'object') return emptySearchState();
  const raw = value as { provider?: unknown; credentials?: unknown };
  const provider = isSearchProviderId(raw.provider) ? raw.provider : 'tavily';

  const credentials: Partial<Record<SearchProviderId, SearchCredentials>> = {};
  if (raw.credentials && typeof raw.credentials === 'object') {
    for (const [id, fields] of Object.entries(
      raw.credentials as Record<string, unknown>,
    )) {
      if (!isSearchProviderId(id)) continue;
      if (!fields || typeof fields !== 'object') continue;
      const clean: SearchCredentials = {};
      for (const [key, field] of Object.entries(
        fields as Record<string, unknown>,
      )) {
        if (typeof field === 'string' && field.trim()) {
          clean[key] = field.trim().slice(0, 512);
        }
      }
      credentials[id] = clean;
    }
  }
  return { provider, credentials };
}

function normalizeKeys(value: unknown): ProviderKeyMap {
  if (!value || typeof value !== 'object') return {};
  const keys: ProviderKeyMap = {};
  for (const provider of PROVIDERS) {
    const raw = (value as Record<string, unknown>)[provider.id];
    if (typeof raw === 'string' && raw.trim()) {
      keys[provider.id] = raw.trim().slice(0, 512);
    }
  }
  return keys;
}

/** Formato antigo, com senha mestre. Só reaproveita keys se já estavam em claro. */
interface LegacyVault {
  passwordDisabled?: boolean;
  openKeys?: unknown;
  openSearch?: unknown;
  verifier?: unknown;
  keysBlob?: unknown;
}

function fromStored(stored: unknown): VaultStorage {
  if (!stored || typeof stored !== 'object') {
    return { keys: {}, search: emptySearchState() };
  }
  const raw = stored as LegacyVault & Partial<VaultStorage>;

  // Formato atual: keys e search já em claro.
  if (raw.keys && !raw.verifier && !raw.keysBlob) {
    return {
      keys: normalizeKeys(raw.keys),
      search: normalizeSearchState(raw.search),
    };
  }

  // Cofre antigo sem senha: as keys já estavam em openKeys.
  if (raw.passwordDisabled) {
    return {
      keys: normalizeKeys(raw.openKeys),
      search: normalizeSearchState(raw.openSearch),
    };
  }

  // Cofre cifrado: sem a senha não há como ler. Descarta.
  return { keys: {}, search: emptySearchState() };
}

let memory: VaultStorage | null = null;
let loadPromise: Promise<VaultStorage> | null = null;

async function load(): Promise<VaultStorage> {
  if (memory) return memory;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    const result = await browser.storage.local.get(VAULT_STORAGE_KEY);
    const next = fromStored(result[VAULT_STORAGE_KEY]);
    memory = next;
    // Regrava no formato novo e apaga blobs cifrados / sessão antiga.
    await browser.storage.local.set({ [VAULT_STORAGE_KEY]: next });
    await browser.storage.session.remove('sidechat_vault_session');
    return next;
  })().finally(() => {
    loadPromise = null;
  });

  return loadPromise;
}

async function persist(): Promise<void> {
  if (!memory) return;
  await browser.storage.local.set({ [VAULT_STORAGE_KEY]: memory });
}

export async function setProviderApiKey(
  provider: ProviderId,
  apiKey: string,
): Promise<void> {
  const vault = await load();
  const trimmed = apiKey.trim();
  if (trimmed) {
    vault.keys[provider] = trimmed.slice(0, 512);
  } else {
    delete vault.keys[provider];
  }
  await persist();
}

export async function getProviderApiKey(
  provider: ProviderId,
): Promise<string | undefined> {
  const vault = await load();
  return vault.keys[provider];
}

/**
 * Atualiza o bloco de busca. `provider` troca o provedor ativo; `credentials`
 * aplica apenas os campos enviados ao provedor indicado (ou ao ativo). Campo
 * vazio remove a credencial; `undefined` mantém o valor atual.
 */
export async function setSearchConfig(patch: {
  provider?: SearchProviderId;
  providerId?: SearchProviderId;
  credentials?: SearchCredentials;
}): Promise<void> {
  const vault = await load();

  if (patch.provider) {
    vault.search = { ...vault.search, provider: patch.provider };
  }

  if (patch.credentials) {
    const target = patch.providerId ?? vault.search.provider;
    const current = { ...(vault.search.credentials[target] ?? {}) };
    for (const [key, value] of Object.entries(patch.credentials)) {
      if (value === undefined) continue;
      const trimmed = value.trim().slice(0, 512);
      if (trimmed) current[key] = trimmed;
      else delete current[key];
    }
    vault.search = {
      ...vault.search,
      credentials: { ...vault.search.credentials, [target]: current },
    };
  }

  await persist();
}

export async function getSearchState(): Promise<SearchState> {
  const vault = await load();
  return {
    provider: vault.search.provider,
    credentials: { ...vault.search.credentials },
  };
}

export async function getVaultStatus(): Promise<{
  providersWithKey: ProviderId[];
  searchProvider: SearchProviderId;
  searchReady: boolean;
}> {
  const vault = await load();
  const providersWithKey = PROVIDERS.map((p) => p.id).filter((id) =>
    Boolean(vault.keys[id]),
  );
  const provider = vault.search.provider;
  return {
    providersWithKey,
    searchProvider: provider,
    searchReady: isSearchReady(
      provider,
      vault.search.credentials[provider] ?? {},
    ),
  };
}
