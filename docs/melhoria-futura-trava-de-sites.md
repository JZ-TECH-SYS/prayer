# Melhoria futura — trava de sites (Origin) no WebSocket

> Status: **NÃO implementada** (decisão do Jean, 02/12/2026). Documentada para fazer depois.
> Hoje (1.0.7) o servidor só aceita conexão do próprio PC (127.0.0.1, desde a 1.0.6) e **registra** a origem de cada conexão no log (`src/core/socket.js`, "Origem da conexão"), sem bloquear.

## O problema
Qualquer site aberto no navegador do PC da loja pode abrir `ws://127.0.0.1:8080` e:
- mandar imprimir (gastar papel, imprimir lixo);
- pedir a lista de impressoras do PC.

Risco **baixo**: exige um site feito de propósito; não vaza senha nem dinheiro.

## O que muda com a trava
| | Sem trava (hoje) | Com trava |
|---|---|---|
| Quem imprime | qualquer site aberto no PC | só os sistemas JZ Tech |
| Risco de segurança | papel gasto / nome das impressoras | nenhum desses |
| Risco operacional | nenhum | se um endereço legítimo ficar de fora, **a loja para de imprimir** |

## Sistemas que usam o PrayerApp (levantado em 02/12/2026)
Todos usam o mesmo hook `usePrayerApp` (`ws://127.0.0.1:8080`):

| Sistema | Repositório | Endereço(s) do site |
|---|---|---|
| ClickERP / ClickJoias | JZ-TECH-SYS/ClickJoias | `click-joias.jztech.com.br`, `clickerp.jztech.com.br` |
| ClickExpress | JZ-TECH-SYS/ClickExpress | `clickexpress.jztech.com.br` |
| ClickERP Celularis | celularis/celularis-clickerp | `erp-clickerp.acelularis.com.br` |
| ClickERP Facilar | facilareletro/clickerp | `erp-clickerp.facilareletro.com.br` |
| Desenvolvimento | (local) | `http://localhost:*`, `http://127.0.0.1:*` |

Log real do PC do Jean (02/12): `origin: https://click-joias.jztech.com.br` (13×), `http://localhost:5179` (2×).

## Como fazer (desenho)
Regra **por família** — se adapta a ClickERP novo sem soltar versão:
1. Libera `https://*.jztech.com.br` (todo sistema nosso novo já funciona).
2. Libera `https://*.acelularis.com.br` e `https://*.facilareletro.com.br` quando o subdomínio contém `clickerp`.
3. Libera `http://localhost:*` e `http://127.0.0.1:*` (teste).
4. **Lista extra remota**: arquivo `allowed-origins.json` publicado no GitHub (release ou raw do repo), lido na partida e a cada busca de atualização, com cache local. Cliente novo com domínio próprio = uma linha nesse arquivo, sem versão nova.
5. Conexão **sem Origin** (programas locais, não navegador): decidir na hora — hoje nenhum sistema nosso conecta assim.

## Como ligar sem derrubar loja (2 passos)
1. **Modo aviso** (uma versão): calcula a regra e só **grava no log** `"seria bloqueado: <origin>"`. Não bloqueia.
2. Ler os logs das lojas (`%TEMP%\prayer\prayer-AAAA-MM-DD.log`, via RustDesk) por 1–2 semanas. Se nenhum endereço legítimo aparecer como "seria bloqueado", liga o **modo bloqueio** numa versão seguinte.
3. Bloqueio recusa a conexão (fecha o socket com código 1008) e grava no log; o ClickERP mostra o aviso de "Impressora desconectada" já existente.

## Onde mexer
- `src/core/socket.js` — `wss.on("connection", (ws, req) => …)`: ler `req.headers.origin`, aplicar a regra (ou `verifyClient` do `ws`).
- Novo `src/core/origens.js` — regra + leitura da lista remota com cache.
- Teste: origens liberadas, recusadas, sem Origin e lista remota fora do ar (usa o cache / só a regra por família).

## Combinar antes
- Com o João: lista de endereços de todos os ClickERP no ar e domínios de clientes que hospedam por conta própria.
