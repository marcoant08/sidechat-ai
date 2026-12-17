import {
  assertExtensionSender,
  parseClientMessage,
  type ClientMessage,
  type ServerMessage,
} from '../lib/messaging';
import { streamChat } from '../lib/providers/registry';
import { MAX_RESPONSE_TOKENS } from '../lib/limits';
import { resolveModelId, type ChatMessage } from '../lib/providers/types';
import {
  buildSearchQuery,
  decideSearchNeeded,
} from '../lib/search/decide';
import { formatSearchResults, runSearch } from '../lib/search';
import { isSearchReady } from '../lib/search/types';
import {
  appendMessages,
  clearSessions,
  createSession,
  getSession,
  listSessions,
  updateSession,
} from '../lib/storage/sessions';
import {
  getSettings,
  saveLastChoice,
  saveSettings,
  saveTheme,
} from '../lib/storage/settings';
import {
  getProviderApiKey,
  getSearchState,
  getVaultStatus,
  setProviderApiKey,
  setSearchConfig,
} from '../lib/storage/vault';

async function notifyTab(
  tabId: number | undefined,
  message: ServerMessage,
): Promise<void> {
  if (tabId == null) return;
  try {
    await browser.tabs.sendMessage(tabId, message);
  } catch {
    // tab may have closed
  }
}

async function handleChatSend(
  msg: Extract<ClientMessage, { type: 'CHAT_SEND' }>,
  tabId: number | undefined,
): Promise<ServerMessage> {
  const apiKey = await getProviderApiKey(msg.provider);
  if (!apiKey) {
    return {
      type: 'ERROR',
      error: `API key não configurada para ${msg.provider}.`,
    };
  }

  let session = await getSession(msg.sessionId);
  if (!session) {
    return {
      type: 'ERROR',
      error: 'Sessão não encontrada.',
    };
  }

  const model = resolveModelId(msg.provider, msg.model);

  session = await updateSession(msg.sessionId, {
    provider: msg.provider,
    model,
  });

  const userMessage = {
    role: 'user' as const,
    content: msg.content,
    createdAt: Date.now(),
  };
  session = await appendMessages(msg.sessionId, [userMessage]);

  const settings = await getSettings();
  const systemPrompt = settings.systemPrompt.trim();
  const history: ChatMessage[] = [
    ...(systemPrompt
      ? [{ role: 'system' as const, content: settings.systemPrompt }]
      : []),
    ...session.messages.map((m) => ({
      role: m.role,
      content: m.content,
    })),
  ];
  const searchState = settings.searchEnabled
    ? await getSearchState()
    : null;
  const searchProvider = searchState?.provider;
  const searchCredentials =
    searchState && searchProvider
      ? (searchState.credentials[searchProvider] ?? {})
      : {};
  const searchReady = searchProvider
    ? isSearchReady(searchProvider, searchCredentials)
    : false;

  // Acknowledge start; stream continues asynchronously
  void (async () => {
    let fullText = '';
    try {
      let requestMessages = history;

      // Busca automática: o modelo decide se precisa de dados atuais da web.
      if (
        settings.searchEnabled &&
        searchReady &&
        searchProvider &&
        searchState
      ) {
        const shouldSearch = await decideSearchNeeded({
          provider: msg.provider,
          model,
          apiKey,
          history,
        });
        if (shouldSearch) {
          const query = buildSearchQuery(history);
          if (query) {
            await notifyTab(tabId, {
              type: 'CHAT_STATUS',
              sessionId: msg.sessionId,
              status: 'searching',
            });
            let searchBlock = '';
            try {
              const response = await runSearch({
                provider: searchProvider,
                query,
                credentials: searchCredentials,
              });
              searchBlock = formatSearchResults(query, response);
            } catch (searchErr) {
              const detail =
                searchErr instanceof Error ? searchErr.message : 'falha';
              searchBlock = `A busca na web falhou (${detail}). Responda com o que você já sabe, avisando que não conseguiu consultar a web.`;
            }
            const searchMessage: ChatMessage = {
              role: 'system',
              content: searchBlock,
            };
            requestMessages =
              history[0]?.role === 'system'
                ? [history[0], searchMessage, ...history.slice(1)]
                : [searchMessage, ...history];
          }
        }
      }

      await notifyTab(tabId, {
        type: 'CHAT_STATUS',
        sessionId: msg.sessionId,
        status: 'idle',
      });

      for await (const delta of streamChat({
        provider: msg.provider,
        model,
        apiKey,
        messages: requestMessages,
        maxTokens: MAX_RESPONSE_TOKENS,
      })) {
        fullText += delta;
        await notifyTab(tabId, {
          type: 'CHAT_CHUNK',
          sessionId: msg.sessionId,
          delta,
        });
      }
      await appendMessages(msg.sessionId, [
        {
          role: 'assistant',
          content: fullText,
          createdAt: Date.now(),
          model,
        },
      ]);
      await notifyTab(tabId, {
        type: 'CHAT_DONE',
        sessionId: msg.sessionId,
        fullText,
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Erro no chat.';
      await notifyTab(tabId, {
        type: 'CHAT_ERROR',
        sessionId: msg.sessionId,
        error,
      });
    }
  })();

  return { type: 'OK' };
}

async function dispatch(
  message: ClientMessage,
  tabId: number | undefined,
): Promise<ServerMessage> {
  switch (message.type) {
    case 'VAULT_STATUS': {
      const status = await getVaultStatus();
      return { type: 'VAULT_STATUS_RESULT', ...status };
    }
    case 'VAULT_SET_KEY': {
      await setProviderApiKey(message.provider, message.apiKey);
      return { type: 'OK' };
    }
    case 'VAULT_SET_SEARCH': {
      await setSearchConfig({
        provider: message.provider,
        providerId: message.providerId,
        credentials: message.credentials,
      });
      return { type: 'OK' };
    }
    case 'GET_SETTINGS': {
      const settings = await getSettings();
      return { type: 'SETTINGS_RESULT', ...settings };
    }
    case 'SAVE_SETTINGS': {
      const current = await getSettings();
      await saveSettings({
        defaultProvider: message.defaultProvider,
        defaultModel: message.defaultModel,
        theme: current.theme,
        providerModels: message.providerModels ?? current.providerModels,
        searchEnabled: message.searchEnabled ?? current.searchEnabled,
        systemPrompt: message.systemPrompt ?? current.systemPrompt,
      });
      return { type: 'OK' };
    }
    case 'SET_THEME': {
      await saveTheme(message.theme);
      return { type: 'OK' };
    }
    case 'SAVE_LAST_CHOICE': {
      await saveLastChoice(message.provider, message.model);
      return { type: 'OK' };
    }
    case 'LIST_SESSIONS': {
      const sessions = await listSessions();
      return { type: 'SESSIONS_RESULT', sessions };
    }
    case 'GET_SESSION': {
      const session = await getSession(message.sessionId);
      return { type: 'SESSION_RESULT', session };
    }
    case 'CREATE_SESSION': {
      const session = await createSession({
        title: message.title,
        provider: message.provider,
        model: message.model,
        pageUrl: message.pageUrl,
      });
      return { type: 'SESSION_RESULT', session };
    }
    case 'UPDATE_SESSION': {
      const session = await updateSession(message.sessionId, {
        provider: message.provider,
        model: message.model,
        title: message.title,
      });
      return { type: 'SESSION_RESULT', session };
    }
    case 'CLEAR_SESSIONS': {
      await clearSessions();
      return { type: 'OK' };
    }
    case 'OPEN_OPTIONS': {
      await browser.runtime.openOptionsPage();
      return { type: 'OK' };
    }
    case 'CHAT_SEND':
      return handleChatSend(message, tabId);
    default:
      return { type: 'ERROR', error: 'Mensagem não suportada.' };
  }
}

export default defineBackground(() => {
  browser.runtime.onMessage.addListener((raw, sender) => {
    try {
      assertExtensionSender(sender);
      const message = parseClientMessage(raw);
      return dispatch(message, sender.tab?.id).catch((err: unknown) => {
        const error = err instanceof Error ? err.message : 'Erro desconhecido.';
        return { type: 'ERROR', error } satisfies ServerMessage;
      });
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Mensagem rejeitada.';
      return Promise.resolve({
        type: 'ERROR',
        error,
      } satisfies ServerMessage);
    }
  });
});
