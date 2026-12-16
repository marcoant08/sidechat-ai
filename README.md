# 🤖 sidechat-ai

Extensão para **Chrome** e **Brave** que facilita conversar com LLMs a partir de texto selecionado em qualquer página — no estilo do botão do Google Tradutor, mas com chat.

## Demo

1. **Selecionar um texto e enviar a primeira mensagem** — o trecho selecionado vai pré-preenchido no composer:

![Demo 1: um texto é selecionado na página, o botão abre o popup com a mensagem pré-preenchida e a resposta do modelo chega em streaming](assets/demo-1.gif)

2. **Enviar uma nova mensagem na mesma sessão** — o histórico e o contexto da conversa são mantidos:

![Demo 2: uma nova mensagem é enviada na mesma sessão, mantendo o histórico da conversa](assets/demo-2.gif)

## O que faz

1. Você seleciona um texto na página.
2. Aparece um botão **🤖**.
3. Ao clicar, abre um popup de chat com o texto pré-preenchido.
4. Você escolhe/cria uma sessão, ajusta provider/modelo se quiser, edita a mensagem e só então clica em **Enviar**.
5. Nada é enviado à API até o clique em **Enviar**.

Providers suportados: **OpenAI**, **Groq**, **Anthropic**, **OpenRouter**.

### Busca na web (opcional)

Com a busca ligada, antes de responder o modelo decide automaticamente se a
pergunta precisa de dados atuais da web (notícias, preços, versões, eventos
recentes…). Se precisar, a extensão consulta um provedor de busca e injeta os
resultados como contexto — funciona com qualquer provider, inclusive o Groq.
Conversas do dia a dia, código, tradução e conceitos estáveis respondem
normalmente, sem busca.

Provedores de busca:

- **Tavily** (padrão) — 1.000 buscas/mês grátis com API key. **Sem key**, usa o
  modo *keyless* do Tavily: funciona na hora, com limite por taxa de uso.
- **Google** (Custom Search JSON API) — precisa de API key e `cx`. A API está
  **fechada para novos clientes** e será descontinuada em 01/01/2027; mantenha
  apenas se você já tem acesso herdado.

Trocar de provedor é só uma opção nas configurações; o código da busca fica
isolado atrás de `lib/search/`.

## Requisitos

- Node.js 18+ (para build)
- Chrome ou Brave

## Instalar (uso local)

```bash
npm install
npm run build
```

1. Abra `chrome://extensions` (Chrome) ou `brave://extensions` (Brave).
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** / **Load unpacked**.
4. Selecione a pasta de output do WXT, em geral:

   `.output/chrome-mv3`

## Configurar

1. Clique no ícone da extensão → **Configurar**, ou abra as Options da extensão.
2. Cole as **API keys / tokens** dos providers que for usar e salve cada uma.
3. Defina **provider padrão** e **modelo LLM padrão** (ou um model id customizado).
4. (Opcional) Para busca na web: escolha o **provedor de busca**. Com **Tavily**
   você pode salvar uma API key (grátis, 1.000/mês) ou deixar em branco para
   usar o modo keyless; ligue o toggle **Busca na web automática**.
5. Salve as preferências.

Não há senha. As keys ficam salvas neste navegador.

## Usar

1. Em qualquer página, selecione um trecho de texto.
2. Clique no botão **AI**.
3. Escolha uma sessão existente ou **Nova**.
4. Edite a mensagem no composer (o texto selecionado já vem preenchido).
5. Clique em **Enviar** (ou Enter). Shift+Enter quebra linha.
6. A resposta aparece em streaming no popup.

Pelo chat você também pode trocar provider/modelo entre os configurados, ou abrir **Configurar…** para editar tokens.

## Desenvolvimento

```bash
npm run dev
```

O WXT abre o navegador com a extensão em modo desenvolvimento (hot reload). Se algo não atualizar, recarregue a extensão em `chrome://extensions`.

```bash
npm run compile   # typecheck
npm run build     # build de produção
```

## Privacidade e segurança

- **Envio manual:** seleção e abertura do popup **não** chamam a API.
- **Keys:** salvas neste navegador (`chrome.storage.local`), sem senha e sem sync.
- **Keys nunca** são enviadas ao content script nem renderizadas depois de salvas.
- **Histórico** fica só no navegador (`chrome.storage.local`), sem sync.
- **Texto selecionado e mensagens** vão ao provider escolhido — não use com dados sensíveis.
- **Busca na web:** quando ligada e o modelo decide buscar, a consulta (derivada da sua mensagem) é enviada ao provedor de busca escolhido (Tavily por padrão). Os resultados voltam como contexto para o provider.
- Respostas do modelo são renderizadas como **texto puro** (sem HTML) para reduzir risco de XSS.
- O messaging interno valida o `sender` da extensão e o schema das mensagens.

### Modelo de ameaça (resumo)

| Risco | Mitigação / residual |
| --- | --- |
| Keys neste navegador | Ficam em `chrome.storage.local`, sem senha |
| Página maliciosa | Sem `postMessage` com a página; keys só no background |
| XSS via resposta do LLM | UI só texto |
| Malware no SO | Quem lê o perfil do navegador lê as keys — risco residual |
| Provider vê o conteúdo | Inerente ao uso de APIs de LLM |

Uso recomendado: pessoal / desenvolvimento, com keys próprias.

## Estrutura

- `entrypoints/background.ts` — keys, providers, busca, streaming
- `entrypoints/content/` — botão de seleção + chat popup
- `entrypoints/options/` — configuração
- `entrypoints/popup/` — status + atalho Configurar
- `lib/search/` — decisão automática + cliente da Google Custom Search
- `lib/` — storage, providers, messaging
