# PrayerApp

Desktop agent em Electron para orquestrar impressões locais via WebSocket e utilitários embarcados (tray, log viewer e tester de impressoras). A aplicação roda minimizada na bandeja do Windows, inicia um servidor na porta `8080` e mantém auto-update integrado ao GitHub Releases.

## 🚀 Principais recursos

- **Gerenciamento pela bandeja**: iniciar/parar o servidor, abrir ferramentas, consultar versão instalada e disparar busca de atualizações.
- **Servidor WebSocket** (`src/core/socket.js`): responde a ações de listagem/ impressão, inclusive comandos RAW (ZPL, EPL, ESC/POS) e HTML renderizado.
- **Ferramentas visuais**: log viewer e printer tester com tema escuro, agora carregando CSS/JS dedicados em `src/assets/css` e `src/assets/js`.
- **Auto-update**: `electron-updater` configurado para consumir releases do repositório `JZ-TECH-SYS/prayer`, garantindo que o instalador gerado pelo `electron-builder` corresponda ao nome esperado pelo atualizador.
- **Logs estruturados**: toda a telemetria é gravada em `%TEMP%/prayer` via `src/core/logger.js`, utilizada pelo tray e log viewer.
- **Instala e esquece** (1.0.11/1.0.12): abre com o Windows, reabre sozinho se fechar ou travar (tarefa `PrayerApp-Vigia`, a cada 2 min), atualiza calado (busca a cada 5 min, instala depois de 5 min sem imprimir) e imprime "PRAYER FUNCIONANDO - OK" depois de instalar.
- **Papel por impressora**: bobina 58, bobina 80, "80 que corta a direita" (64 mm) ou A4; palpite pelo nome e pergunta 1 vez. Trocar: ícone → Perguntar o papel de novo.
- **Proteções**: cupom em bytes recusado em impressora de folha/PDF; térmicas primeiro na lista; driver "Texto genérico" recebe o modelo simples.

## 🧱 Estrutura em destaque

```text
src/
├─ main.js                # Orquestrador (tray + servidor + auto-update)
├─ core/
│  ├─ trayController.js   # Menu/bandeja desacoplado
│  ├─ updateManager.js    # Wrapper do electron-updater
│  ├─ logger.js | socket.js | notificacao.js | printer*.js ...
│  ├─ bobina.js           # Papel de cada impressora e tamanho da página
│  ├─ vigia.js            # Tarefa do Windows que reabre o Prayer
│  ├─ primeiroUso.js      # Cupom "Prayer funcionando" depois de instalar
├─ helpers/
│  ├─ impressoras.js      # Lista/resolve impressoras do Windows
│  ├─ tipoImpressora.js   # Térmica × folha × virtual
├─ assets/
│  ├─ html/printerTester.html
│  ├─ css/printerTester.css
│  └─ js/printerTester.js
└─ utils/                 # Helpers de arquivos, janelas e sistema
```

## ⚙️ Requisitos

- Windows 10/11 (64 bits)
- Node.js 18+
- Yarn ou npm (scripts usam npm por padrão)

## 📦 Instalação e desenvolvimento

```bash
git clone https://github.com/JZ-TECH-SYS/prayer.git
cd prayer
npm install

# Ambiente de desenvolvimento (Electron + nodemon)


# Executar app diretamente
npm start
```

## 🛠️ Build & Release

- `npm run build` gera instaladores via `electron-builder`.
- O workflow `.github/workflows/release.yml` publica installers (`dist/*.exe`) e `latest.yml` em um release versionado (`v1.0.2`, por exemplo).
- O auto-update consome exatamente esses artefatos, portanto mantenha o `productName`/`appId` e o repositório configurados em `package.json` → `build.publish`.
- Para subir versão, use `node src/scripts/bumpVersion.js` (incrementa patch) antes de abrir o release/tag correspondente.

## 🧠 Fluxo do aplicativo

1. `main.js` garante instância única, cria a bandeja através de `trayController` e sobe o servidor WebSocket.
2. `updateManager` monitora releases do GitHub, atualiza o menu de versão e dispara notificações quando um pacote é baixado.
3. O tray oferece ações rápidas (logs, teste de impressora, abrir pasta de logs, about, sair).
4. Ferramentas adicionais (log viewer e printer tester) são janelas leves com assets estáticos em `src/assets` + preload scripts em `src/core/preload`.

## 🌐 API WebSocket

```javascript
const ws = new WebSocket('ws://127.0.0.1:8080');

ws.onmessage = (event) => {
    const data = JSON.parse(event.data);
    console.log('onmessage', data);
};
```

### Listar impressoras

```javascript
ws.send(JSON.stringify({
    acao: 'todasImpressoras'
}));
```

### Imprimir comandos RAW

```javascript
ws.send(JSON.stringify({
    acao: 'imprimir',
    impresora: 'MP-4200 TH',
    msg: '^XA...^XZ' // ZPL/EPL/ESC-POS
}));
```

### Imprimir HTML

```javascript
ws.send(JSON.stringify({
    acao: 'imprimirHTML',
    impresora: 'MP-4200 TH',
    msg: '<h1>Pedido #123</h1>'
}));
```

> **Dicas**
>
> - A ação `imprimir` aceita qualquer payload RAW compatível com a impressora alvo.
> - A ação `imprimirHTML` renderiza HTML/CSS usando Chromium. Na **bobina** (58, 80 ou "80 que corta") cada via (separada por `<div class="corte">`) vira uma **imagem ESC/POS** em preto puro, na largura da cabeça, enviada RAW pela fila — sem papel sobrando e funcionando até com driver "Texto genérico" (`src/core/raster.js`, teste `node src/core/raster.check.js`). Se a fila recusar, volta ao caminho antigo (impressão pelo driver). A4 segue pelo driver.

## 📝 Novidades da 1.0.17 (07/12/2026)

- **"⬇️ Atualizar agora" no menu do ícone**: procura a versão nova, baixa e instala na hora (o Prayer reabre sozinho). Sem versão nova, avisa "Você está atualizado". Antes a loja tinha de esperar 5 min sem imprimir ou fechar e abrir o Prayer. Pedido do Jean.

- **Pé do comprovante não some mais em notebook**: em tela pequena o Windows encolhe a janela e a foto de cada pedaço vinha menor; o Prayer avançava o pedaço inteiro e pulava o fim (quadro da via e assinatura — Street). Agora avança pelo que a foto trouxe, em pedaços de 400 pontos.

## 📝 Novidades da 1.0.16 (07/12/2026)

- **Comprovante sem papel sobrando**: o Chromium encolhe a página ao imprimir (67% na bobina 58, 73% na 80) e o Prayer pedia o papel do tamanho de antes — sobravam 23 a 34 mm em branco por via (Karen, Epson TM-T20). Agora cada via vai como imagem ESC/POS do tamanho exato.
- **Preto forte, sem pontilhado**: a imagem é só preto puro ou branco puro (a térmica não tem cinza; borda suavizada e faixa cinza viravam pontinhos — Lucimar).
- **As 2 vias saem**, com corte entre elas na impressora com guilhotina; valores alinhados com os nomes.
- **Driver "Texto genérico" também imprime o modelo bonito** (antes recusava e o ClickERP mandava o simples).
- **Acentos na página de teste e no texto RAW**: manda `ESC t 2` (tabela 850) antes do texto — a Epson saía "a‡Æo".
- O registro anota vias, mm de papel de cada via e bytes enviados.

## 📝 Novidades da 1.0.12 (05/12/2026)

- **"Perguntar o papel de novo" pergunta de verdade**: antes, impressora com 58/80 no nome (POS-58) nunca perguntava. Agora pergunta na próxima impressão, com o palpite marcado, e mostra o aviso "Pronto" ao clicar.
- **Atualização a cada 5 min** (era 15), **calada**: sem balão nem notificação do Windows. Balão só quando alguém clica em buscar atualização.
- Pedir a lista de impressoras não segura mais a instalação: só impressão conta como "ocupado" (instala depois de 5 min sem imprimir).

## 📝 Novidades da 1.0.11 (05/12/2026) — "instala e esquece"

- **Reabre sozinho**: uma tarefa do Windows (`PrayerApp-Vigia`) abre o Prayer a cada 2 min se ele fechou ou travou. Quem clicou **Sair** (com a confirmação) fica fechado até o próximo login do Windows.
- **Bobina 80 que corta a direita**: nova opção no papel (64 mm de área). Para impressoras de 80 que imprimem menos que 72 mm. Trocar em: ícone do Prayer → Perguntar o papel de novo.
- **Teste do 1º uso**: depois de instalar, imprime "PRAYER FUNCIONANDO - OK" na térmica (só se houver uma térmica; PC que já usava o Prayer não imprime ao atualizar).
- **Impressora de folha recusada para cupom**: cupom em bytes mandado a uma laser/jato de tinta/PDF volta com a mensagem "é impressora de folha, não de cupom" em vez de sumir.
- **Térmicas primeiro** na lista de impressoras que o ClickERP recebe.
- Já existia (não mudou): busca atualização 4 s depois de abrir, e "Sair" pede confirmação.
- Impressora desligada ou sem papel: o próprio Windows guarda o cupom na fila e imprime quando ela volta; o Prayer não faz fila própria (imprimiria em dobro).
- Testes: `node src/core/bobina.test.js`, `node src/core/vigia.test.js`, `node src/helpers/tipoImpressora.test.js`.

## 📝 Novidades da 1.0.8 (02/12/2026)

- **Sem balões a cada tela**: "Cliente conectado/desconectado" vai só para o registro.
- **Atualização em silêncio**: procura a cada 15 min (antes 1 h) e instala sem janela, reabrindo o Prayer (`quitAndInstall(true, true)`).
- **"Sair" pergunta antes de fechar** (com o Prayer fechado o ClickERP não imprime).
- **Driver "Texto genérico" (Generic / Text Only)**: o Prayer confere o driver e recusa o HTML (registro "HTML recusado"); o ClickERP manda então o modelo simples, alinhado.
- **Cupom de teste completo, sem emoji**, nas abas texto e HTML: itens genéricos, total, pagamento, linha de acentos (com e sem acento), régua de 32 colunas (58 mm) e "TESTE - SEM VALOR FISCAL".

Documentação de melhorias futuras: [docs/melhoria-futura-trava-de-sites.md](docs/melhoria-futura-trava-de-sites.md) (trava por Origin no WebSocket — não implementada).

## 🔍 Troubleshooting rápido

- **Comprovante sai embolado ou com letra trocada**: driver só de texto ou impressora em modo texto — use o modelo simples sem acento (o ClickERP já manda assim) ou instale o driver da térmica.

- **Porta 8080 ocupada**: encerre outros serviços ou altere a porta em `src/core/socket.js`.
- **Atualização não inicia**: confirme que existe um release `vX.Y.Z` com `latest.yml` e `.exe` correspondentes.
- **Impressoras não aparecem**: execute o Printer Tester, use `Ctrl+R` para forçar atualização e verifique permissões de spooler.

Contribuições e melhorias são bem-vindas — mantenha estilos e módulos alinhados à nova estrutura modular.
