import {
  FloppyDisk,
  Key,
  MagnifyingGlass,
  Plus,
  Trash,
  ArrowCounterClockwise,
} from '@phosphor-icons/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { sendToBackground } from '../../lib/messaging';
import {
  effectiveModelId,
  MODEL_DIGITAR,
  resolveModelSelection,
} from '../../lib/models';
import { DEFAULT_SYSTEM_PROMPT } from '../../lib/prompt';
import { PROVIDERS, type ProviderId } from '../../lib/providers/types';
import {
  getSearchProvider,
  SEARCH_PROVIDERS,
  type SearchProviderId,
} from '../../lib/search/types';
import {
  defaultProviderModels,
  getModelsForProvider,
  type ProviderModelLists,
} from '../../lib/storage/settings';

function emptyKeyDrafts(): Record<ProviderId, string> {
  return {
    openai: '',
    groq: '',
    anthropic: '',
    openrouter: '',
  };
}

export default function App() {
  const [providersWithKey, setProvidersWithKey] = useState<ProviderId[]>([]);
  const [searchProvider, setSearchProvider] = useState<SearchProviderId>(
    'tavily',
  );
  const [searchReady, setSearchReady] = useState(false);
  const [searchCredDrafts, setSearchCredDrafts] = useState<
    Record<string, string>
  >({});
  const [searchEnabled, setSearchEnabled] = useState(false);
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_SYSTEM_PROMPT);
  const [defaultProvider, setDefaultProvider] = useState<ProviderId>('openai');
  const [defaultModel, setDefaultModel] = useState('gpt-4o-mini');
  const [customModel, setCustomModel] = useState('');
  const [providerModels, setProviderModels] = useState<ProviderModelLists>(
    () => defaultProviderModels(),
  );
  const [modelsTab, setModelsTab] = useState<ProviderId>('openai');
  const [newModelDraft, setNewModelDraft] = useState('');
  const [keyDrafts, setKeyDrafts] = useState(emptyKeyDrafts);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const models = useMemo(
    () => getModelsForProvider(defaultProvider, providerModels),
    [defaultProvider, providerModels],
  );

  const activeSearchProvider = useMemo(
    () => getSearchProvider(searchProvider),
    [searchProvider],
  );
  const activeSearchFields = activeSearchProvider.fields;
  const searchHint = activeSearchProvider.hint;

  const tabModels = useMemo(
    () => getModelsForProvider(modelsTab, providerModels),
    [modelsTab, providerModels],
  );

  const refresh = useCallback(async () => {
    const vault = await sendToBackground({ type: 'VAULT_STATUS' });
    if (vault.type === 'VAULT_STATUS_RESULT') {
      setProvidersWithKey(vault.providersWithKey);
      setSearchProvider(vault.searchProvider);
      setSearchReady(vault.searchReady);
    }
    const settings = await sendToBackground({ type: 'GET_SETTINGS' });
    if (settings.type === 'SETTINGS_RESULT') {
      setDefaultProvider(settings.defaultProvider);
      setProviderModels(settings.providerModels);
      setSearchEnabled(settings.searchEnabled);
      setSystemPrompt(settings.systemPrompt);
      const known = getModelsForProvider(
        settings.defaultProvider,
        settings.providerModels,
      );
      const resolved = resolveModelSelection(settings.defaultModel, known);
      setDefaultModel(resolved.selectValue);
      setCustomModel(resolved.customModel);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const showOk = (text: string) => {
    setError(null);
    setMessage(text);
  };

  const showErr = (text: string) => {
    setMessage(null);
    setError(text);
  };

  const handleSaveKey = async (provider: ProviderId) => {
    const res = await sendToBackground({
      type: 'VAULT_SET_KEY',
      provider,
      apiKey: keyDrafts[provider] ?? '',
    });
    if (res.type === 'ERROR') {
      showErr(res.error);
      return;
    }
    setKeyDrafts((prev) => ({ ...prev, [provider]: '' }));
    showOk(`Key de ${provider} salva.`);
    await refresh();
  };

  const handleSaveSearch = async () => {
    // Envia apenas os campos preenchidos; vazios são ignorados (não apagam).
    const credentials: Record<string, string> = {};
    for (const [key, value] of Object.entries(searchCredDrafts)) {
      const trimmed = value.trim();
      if (trimmed) credentials[key] = trimmed;
    }
    const res = await sendToBackground({
      type: 'VAULT_SET_SEARCH',
      provider: searchProvider,
      providerId: searchProvider,
      credentials,
    });
    if (res.type === 'ERROR') {
      showErr(res.error);
      return;
    }
    setSearchCredDrafts({});
    showOk('Credenciais da busca salvas.');
    await refresh();
  };

  const handleChangeSearchProvider = async (id: SearchProviderId) => {
    setSearchProvider(id);
    setSearchCredDrafts({});
    const res = await sendToBackground({
      type: 'VAULT_SET_SEARCH',
      provider: id,
      providerId: id,
    });
    if (res.type === 'ERROR') {
      showErr(res.error);
      return;
    }
    await refresh();
  };

  const handleSaveSettings = async () => {
    const model = effectiveModelId(defaultModel, customModel);
    if (!model) {
      showErr('Informe o model id.');
      return;
    }
    const res = await sendToBackground({
      type: 'SAVE_SETTINGS',
      defaultProvider,
      defaultModel: model,
      providerModels,
      searchEnabled,
      systemPrompt,
    });
    if (res.type === 'ERROR') {
      showErr(res.error);
      return;
    }
    showOk('Preferências e listas de modelos salvas.');
    await refresh();
  };

  const handleClearSessions = async () => {
    if (!confirm('Apagar todo o histórico de sessões?')) return;
    const res = await sendToBackground({ type: 'CLEAR_SESSIONS' });
    if (res.type === 'ERROR') {
      showErr(res.error);
      return;
    }
    showOk('Histórico apagado.');
  };

  const addModelToTab = () => {
    const model = newModelDraft.trim();
    if (!model) {
      showErr('Digite o id do modelo para adicionar.');
      return;
    }
    const current = getModelsForProvider(modelsTab, providerModels);
    if (current.includes(model)) {
      showErr('Esse modelo já está na lista.');
      return;
    }
    setProviderModels({
      ...providerModels,
      [modelsTab]: [...current, model],
    });
    setNewModelDraft('');
    showOk(`Modelo adicionado em ${modelsTab}. Lembre de salvar.`);
  };

  const removeModelFromTab = (model: string) => {
    const next = getModelsForProvider(modelsTab, providerModels).filter(
      (item) => item !== model,
    );
    if (next.length === 0) {
      showErr('Mantenha ao menos um modelo na lista.');
      return;
    }
    setProviderModels({ ...providerModels, [modelsTab]: next });
  };

  const resetTabModels = () => {
    const defaults = defaultProviderModels();
    setProviderModels((prev) => ({
      ...prev,
      [modelsTab]: [...defaults[modelsTab]],
    }));
    showOk(`Lista de ${modelsTab} restaurada ao padrão. Lembre de salvar.`);
  };

  const resetAllModels = () => {
    setProviderModels(defaultProviderModels());
    showOk('Todas as listas foram restauradas ao padrão. Lembre de salvar.');
  };

  return (
    <div className="opts-page">
      <header className="opts-hero">
        <div className="opts-brand">
          <span className="opts-brand-mark" aria-hidden>
            🤖
          </span>
          <div>
            <p className="opts-eyebrow">sidechat-ai</p>
            <h1>Configurações</h1>
          </div>
        </div>
        <p className="opts-lead">
          Salve as API keys e escolha o provider/modelo padrão. Ajuste também
          as opções que aparecem nos selects de cada provider.
        </p>
      </header>

      <div className="opts-status" aria-label="Status das API keys">
        {PROVIDERS.map((p) => {
          const ready = providersWithKey.includes(p.id);
          return (
            <span key={p.id} className="opts-status-item">
              <span className="opts-status-name">{p.label}</span>
              <span
                className={
                  ready ? 'opts-tag opts-tag-ok' : 'opts-tag opts-tag-missing'
                }
              >
                {ready ? 'Configurado' : 'Não configurado'}
              </span>
            </span>
          );
        })}
      </div>

      {(message || error) && (
        <div
          className={error ? 'opts-banner opts-banner-error' : 'opts-banner'}
          role="status"
        >
          {error ?? message}
        </div>
      )}

      <aside className="opts-privacy">
        <strong>Privacidade</strong>
        <p>
          Texto selecionado e mensagens vão para o provider escolhido. Não
          cole senhas ou dados sensíveis no chat. As API keys ficam salvas
          neste navegador, sem senha.
        </p>
      </aside>

      <div className="opts-layout">
        <div className="opts-col">
          <section className="opts-card">
            <div className="opts-card-head">
              <FloppyDisk size={20} weight="duotone" />
              <div>
                <h2>Padrões do chat</h2>
                <p>Provider e modelo usados ao abrir uma nova conversa.</p>
              </div>
            </div>

            <div className="opts-defaults">
              <div className="opts-field">
                <label htmlFor="opts-provider">Provider padrão</label>
                <div className="opts-control">
                  <select
                    id="opts-provider"
                    className="opts-input"
                    value={defaultProvider}
                    onChange={(e) => {
                      const id = e.target.value as ProviderId;
                      setDefaultProvider(id);
                      const known = getModelsForProvider(id, providerModels);
                      const preferred =
                        PROVIDERS.find((p) => p.id === id)?.defaultModel ??
                        known[0];
                      if (preferred && known.includes(preferred)) {
                        setDefaultModel(preferred);
                        setCustomModel('');
                      } else if (known[0]) {
                        setDefaultModel(known[0]);
                        setCustomModel('');
                      } else {
                        setDefaultModel(MODEL_DIGITAR);
                        setCustomModel(preferred ?? '');
                      }
                    }}
                  >
                    {PROVIDERS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="opts-field">
                <label htmlFor="opts-model">Modelo padrão</label>
                <div className="opts-control">
                  <select
                    id="opts-model"
                    className="opts-input"
                    value={defaultModel}
                    onChange={(e) => {
                      const value = e.target.value;
                      setDefaultModel(value);
                      if (value !== MODEL_DIGITAR) {
                        setCustomModel('');
                      }
                    }}
                  >
                    {models.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                    <option value={MODEL_DIGITAR}>Digitar</option>
                  </select>
                </div>
              </div>
              {defaultModel === MODEL_DIGITAR && (
                <div className="opts-field opts-field-span">
                  <label htmlFor="opts-custom-model">Model id</label>
                  <div className="opts-control">
                    <input
                      id="opts-custom-model"
                      className="opts-input"
                      size={1}
                      value={customModel}
                      placeholder="ex: gpt-4.1"
                      onChange={(e) => setCustomModel(e.target.value)}
                    />
                  </div>
                </div>
              )}
              <div className="opts-field opts-field-span">
                <label htmlFor="opts-search">
                  Busca na web automática
                </label>
                <div className="opts-toggle-row">
                  <input
                    id="opts-search"
                    type="checkbox"
                    className="opts-checkbox"
                    checked={searchEnabled}
                    onChange={(e) => setSearchEnabled(e.target.checked)}
                  />
                  <span className="opts-hint">
                    Antes de responder, o modelo decide se precisa de dados
                    atuais da web e faz a busca quando fizer sentido. Requer as
                    credenciais abaixo.
                  </span>
                </div>
              </div>
            </div>
          </section>
        </div>

        <section className="opts-card">
          <div className="opts-card-head">
            <Key size={20} weight="duotone" />
            <div>
              <h2>API keys</h2>
              <p>Os valores não são mostrados depois de salvos.</p>
            </div>
          </div>

          <div className="opts-key-grid">
            {PROVIDERS.map((p) => {
              const hasKey = providersWithKey.includes(p.id);
              return (
                <div
                  key={p.id}
                  className={
                    hasKey
                      ? 'opts-key-card opts-key-card-ok'
                      : 'opts-key-card'
                  }
                >
                  <div className="opts-key-title">
                    <strong>{p.label}</strong>
                    <span
                      className={hasKey ? 'opts-dot opts-dot-ok' : 'opts-dot'}
                    >
                      {hasKey ? 'salva' : 'ausente'}
                    </span>
                  </div>
                  <label className="opts-sr" htmlFor={`key-${p.id}`}>
                    API key {p.label}
                  </label>
                  <div className="opts-control">
                    <input
                      id={`key-${p.id}`}
                      className="opts-input"
                      type="password"
                      size={1}
                      autoComplete="off"
                      placeholder={hasKey ? 'Cole para substituir' : 'sk-…'}
                      value={keyDrafts[p.id]}
                      onChange={(e) =>
                        setKeyDrafts((prev) => ({
                          ...prev,
                          [p.id]: e.target.value,
                        }))
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="opts-btn"
                    onClick={() => void handleSaveKey(p.id)}
                  >
                    Salvar key
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <section className="opts-card opts-card-wide">
          <div className="opts-card-head">
            <div>
              <h2>Listas de modelos por provider</h2>
              <p>
                Edite os valores que aparecem no select de modelo do chat e
                desta página. Um id por linha na prática: adicione ou remova
                items e salve.
              </p>
            </div>
          </div>

          <div className="opts-tabs" role="tablist" aria-label="Providers">
            {PROVIDERS.map((p) => (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={modelsTab === p.id}
                className={
                  modelsTab === p.id ? 'opts-tab opts-tab-active' : 'opts-tab'
                }
                onClick={() => {
                  setModelsTab(p.id);
                  setNewModelDraft('');
                }}
              >
                {p.label}
                <span className="opts-tab-count">
                  {getModelsForProvider(p.id, providerModels).length}
                </span>
              </button>
            ))}
          </div>

          <ul className="opts-model-list">
            {tabModels.map((model) => (
              <li key={model}>
                <code>{model}</code>
                <button
                  type="button"
                  className="opts-icon-btn"
                  aria-label={`Remover ${model}`}
                  onClick={() => removeModelFromTab(model)}
                >
                  <Trash size={16} />
                </button>
              </li>
            ))}
          </ul>

          <div className="opts-add-row">
            <div className="opts-control">
              <input
                className="opts-input"
                size={1}
                value={newModelDraft}
                placeholder={`Novo model id para ${PROVIDERS.find((p) => p.id === modelsTab)?.label}`}
                onChange={(e) => setNewModelDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') addModelToTab();
                }}
              />
            </div>
            <button
              type="button"
              className="opts-btn"
              onClick={addModelToTab}
            >
              <Plus size={16} weight="bold" />
              Adicionar
            </button>
          </div>

          <div className="opts-actions">
            <button type="button" className="opts-btn" onClick={resetTabModels}>
              <ArrowCounterClockwise size={16} />
              Restaurar este provider
            </button>
            <button type="button" className="opts-btn" onClick={resetAllModels}>
              Restaurar todos
            </button>
          </div>
        </section>

        <section className="opts-card opts-card-wide">
          <div className="opts-card-head">
            <MagnifyingGlass size={20} weight="duotone" />
            <div>
              <h2>Busca na web</h2>
              <p>
                Provedor usado pela busca automática. As credenciais ficam
                salvas neste navegador, junto das API keys. {searchHint}
              </p>
            </div>
          </div>

          <div className="opts-defaults">
            <div className="opts-field">
              <label htmlFor="opts-search-provider">Provedor de busca</label>
              <div className="opts-control">
                <select
                  id="opts-search-provider"
                  className="opts-input"
                  value={searchProvider}
                  onChange={(e) =>
                    void handleChangeSearchProvider(
                      e.target.value as SearchProviderId,
                    )
                  }
                >
                  {SEARCH_PROVIDERS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {activeSearchFields.map((field) => (
              <div className="opts-field" key={field.key}>
                <label htmlFor={`opts-search-${field.key}`}>
                  {field.label}
                </label>
                <div className="opts-control">
                  <input
                    id={`opts-search-${field.key}`}
                    className="opts-input"
                    type={field.secret ? 'password' : 'text'}
                    size={1}
                    autoComplete="off"
                    placeholder={field.placeholder}
                    value={searchCredDrafts[field.key] ?? ''}
                    onChange={(e) =>
                      setSearchCredDrafts((prev) => ({
                        ...prev,
                        [field.key]: e.target.value,
                      }))
                    }
                  />
                </div>
              </div>
            ))}
          </div>

          {activeSearchProvider.keyless && (
            <p className="opts-hint">
              Sem key, a busca usa o modo keyless do Tavily — funciona
              imediatamente, com limite de uso por taxa.
            </p>
          )}

          <div className="opts-actions">
            <button
              type="button"
              className="opts-btn"
              onClick={() => void handleSaveSearch()}
            >
              Salvar credenciais de busca
            </button>
            <span className={searchReady ? 'opts-tag opts-tag-ok' : 'opts-tag'}>
              {searchReady ? 'Pronto' : 'Não configurado'}
            </span>
          </div>
        </section>

        <section className="opts-card opts-card-wide">
          <div className="opts-card-head">
            <div>
              <h2>Prompt de sistema</h2>
              <p>
                Instruções enviadas ao modelo em toda mensagem. O campo já vem
                com o prompt padrão. Salve para aplicar.
              </p>
            </div>
          </div>
          <label className="opts-sr" htmlFor="opts-system-prompt">
            Prompt de sistema
          </label>
          <textarea
            id="opts-system-prompt"
            className="opts-input opts-prompt"
            rows={14}
            value={systemPrompt}
            onChange={(e) => setSystemPrompt(e.target.value)}
          />
          <div className="opts-actions">
            <button
              type="button"
              className="opts-btn"
              onClick={() => {
                setSystemPrompt(DEFAULT_SYSTEM_PROMPT);
                showOk('Prompt padrão restaurado no campo. Lembre de salvar.');
              }}
            >
              <ArrowCounterClockwise size={16} />
              Restaurar padrão
            </button>
          </div>
        </section>

        <section className="opts-card opts-card-wide opts-save-bar">
          <div>
            <h2>Salvar alterações</h2>
            <p>
              Grava provider, modelo padrão, listas de modelos e o prompt de
              sistema.
            </p>
          </div>
          <button
            type="button"
            className="opts-btn opts-btn-primary"
            onClick={() => void handleSaveSettings()}
          >
            <FloppyDisk size={16} weight="bold" />
            Salvar preferências
          </button>
        </section>

        <section className="opts-card">
          <div className="opts-card-head">
            <Trash size={20} weight="duotone" />
            <div>
              <h2>Dados locais</h2>
              <p>Apaga o histórico de sessões guardado neste navegador.</p>
            </div>
          </div>
          <button
            type="button"
            className="opts-btn opts-btn-danger"
            onClick={() => void handleClearSessions()}
          >
            Limpar histórico de sessões
          </button>
        </section>
      </div>
    </div>
  );
}
