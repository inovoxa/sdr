// Controla o tema (claro/escuro) do app.
//
// O SDR roda num domínio separado do Chatwoot (cross-origin) e, mesmo embutido
// como Dashboard App (iframe), não consegue ler o toggle de tema do Chatwoot
// diretamente. Resolvemos o tema nesta ordem de prioridade:
//   1. ?theme=dark|light na URL (override explícito)
//   2. postMessage { type: 'sdr:theme', theme } vindo do host (ex: Chatwoot)
//   3. prefers-color-scheme do sistema (casa com o Chatwoot em modo "System")

type Theme = 'dark' | 'light';

function apply(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme; // ajusta scrollbars/inputs nativos
}

function fromQuery(): Theme | null {
  const p = new URLSearchParams(window.location.search).get('theme');
  return p === 'dark' || p === 'light' ? p : null;
}

const mql = window.matchMedia('(prefers-color-scheme: dark)');

function resolveAuto(): Theme {
  return fromQuery() ?? (mql.matches ? 'dark' : 'light');
}

// Origem confiável do host (Chatwoot) ao receber o tema via postMessage.
const HOST_ORIGIN = 'https://crm.inovoxa.com.br';

export function initTheme() {
  apply(resolveAuto());

  // Reage à mudança do tema do sistema (ignorada quando há override por ?theme=)
  mql.addEventListener('change', () => {
    if (!fromQuery()) apply(mql.matches ? 'dark' : 'light');
  });

  // Permite que o host (ex: Chatwoot via iframe) force o tema explicitamente.
  // Override por ?theme= tem precedência sobre o que o host mandar.
  window.addEventListener('message', (e) => {
    if (e.origin !== HOST_ORIGIN) return;
    const data = e.data;
    if (data && data.type === 'sdr:theme' && (data.theme === 'dark' || data.theme === 'light')) {
      if (!fromQuery()) apply(data.theme);
    }
  });

  // Se estiver embutido (iframe), pede o tema atual ao host. O Chatwoot
  // responde com { type: 'sdr:theme', theme } e nós aplicamos.
  if (window.parent !== window) {
    try {
      window.parent.postMessage({ type: 'sdr:theme:request' }, HOST_ORIGIN);
    } catch {
      /* ignora se o host não aceitar a origem */
    }
  }
}
