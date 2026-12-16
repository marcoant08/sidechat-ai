import type { SearchResponse } from './types';

/** Formata a resposta da busca como contexto para o modelo. */
export function formatSearchResults(
  query: string,
  response: SearchResponse,
): string {
  const lines: string[] = [`Resultados de busca na web para "${query}":`];

  if (response.answer) {
    lines.push('', `Resumo do provedor: ${response.answer}`);
  }

  const results = response.results.slice(0, 8);
  if (results.length === 0) {
    lines.push('', 'Nenhum resultado encontrado.');
  } else {
    lines.push('');
    results.forEach((result, index) => {
      lines.push(`${index + 1}. ${result.title || result.link}`);
      if (result.link) lines.push(`   ${result.link}`);
      if (result.snippet) lines.push(`   ${result.snippet}`);
    });
  }

  lines.push(
    '',
    'Use essas informações para responder à última mensagem do usuário. Se os resultados não bastarem, diga o que conseguiu apurar.',
  );
  return lines.join('\n');
}
