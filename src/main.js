const { app, shell, dialog } = require("electron");
const path = require("path");
const { startWebSocketServer, stopWebSocketServer } = require("./core/socket");
const { logger, getLogDir } = require("./core/logger");
const { openLogViewer } = require("./core/logViewer");
const { openPrinterTester } = require("./core/printerTester");
const { createTrayController } = require("./core/trayController");
const { createUpdateManager } = require("./core/updateManager");
const { deveInstalar, getUltimaImpressao } = require("./core/printer");
const vigia = require("./core/vigia");
const { testeDoPrimeiroUso } = require("./core/primeiroUso");

let webSocketServerRunning = false;
let lastDownloadedUpdate = null;
let esperandoParaInstalar = false;
// Busca automática (a cada 5 min) é calada: balão só quando a loja clica em buscar (05/12/2026).
let buscaManual = false;
// "Atualizar agora" (07/12/2026): instala assim que baixar, sem esperar 5 min sem impressão.
let instalarAgora = false;

const isDev = !app.isPackaged;
const appVersion = app.getVersion();
const iconPath = path.join(__dirname, "img/print.png");
app.setAppUserModelId("com.prayer.app");

// Tray controller
const trayController = createTrayController({
  appVersion,
  iconPath,
  onStartServer: () => handleServerToggle("start"),
  onStopServer: () => handleServerToggle("stop"),
  onOpenLogViewer: () => {
    logger.info("📊 Abrindo visualizador de logs via tray");
    openLogViewer();
  },
  onOpenPrinterTester: () => {
    logger.info("🖨️ Abrindo teste de impressão via tray");
    openPrinterTester();
  },
  onOpenLogFolder: () => {
    logger.info("📁 Abrindo pasta de logs via tray");
    shell.openPath(getLogDir());
  },
  onShowAbout: () => showAboutDialog(),
  onQuit: () => handleQuitRequest(),
  onRequestUpdate: () => handleManualUpdateCheck(),
  onUpdateNow: () => atualizarAgora(),
  onInstallUpdate: () => promptInstalarAtualizacao(lastDownloadedUpdate),
});

// Update manager
const updateManager = createUpdateManager({ logger, isDev });

updateManager.on("state", (state) => {
  trayController.setUpdateState(state);
});

updateManager.on("checking", () => {
  if (buscaManual) showTrayNotification("🔍 Buscando atualização", "Verificando versão mais recente no GitHub");
});

updateManager.on("update-available", (info) => {
  logger.info("⬇️ Atualização disponível", info);
  if (buscaManual) showTrayNotification("⬇️ Atualização encontrada", `Versão ${info.version} será baixada em segundo plano`);
});

updateManager.on("update-not-available", () => {
  logger.info("✅ Nenhuma atualização disponível");
  if (buscaManual) showTrayNotification("✅ Você está atualizado", `Versão atual: ${appVersion}`);
  buscaManual = false;
  instalarAgora = false;
});

updateManager.on("error", (error) => {
  logger.error("❌ Erro no auto-update", { error });
  if (buscaManual) showTrayNotification("❌ Falha no update", error?.message || "Erro desconhecido");
  buscaManual = false;
  instalarAgora = false;
});

updateManager.on("update-downloaded", (info) => {
  lastDownloadedUpdate = info;
  logger.info("✅ Atualização baixada", info);
  if (instalarAgora) {
    logger.info("🚀 Atualizar agora: instalando", { versao: info?.version });
    showTrayNotification("🚀 Atualizando", `Instalando a versão ${info?.version}; o Prayer reabre sozinho`);
    return setImmediate(() => updateManager.installUpdate());
  }
  // um laço só: a busca de hora em hora pode avisar de novo a mesma atualização já baixada
  if (esperandoParaInstalar) return;
  esperandoParaInstalar = true;
  if (buscaManual) showTrayNotification("✅ Atualização pronta", "Será instalada sozinha quando ninguém estiver imprimindo");
  buscaManual = false;
  instalarQuandoParado(info);
});

// Sem perguntar: a loja não precisa clicar; instala quando ninguém imprime há 5 min.
function instalarQuandoParado(info) {
  if (deveInstalar(Date.now(), getUltimaImpressao())) {
    logger.info("🚀 Instalando atualização sozinho", { versao: info?.version });
    return setImmediate(() => updateManager.installUpdate());
  }
  setTimeout(() => instalarQuandoParado(info), 5 * 60 * 1000);
}

// Clicou "Sair": o vigia não reabre até o próximo login do Windows.
if (vigia.deveFicarFechado(app.getPath("userData"), process.argv)) {
  app.quit();
  return;
}

// Garantir instância única
const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
  return;
}

app.whenReady().then(() => {
  // Abre junto com o Windows: sem o PrayerApp aberto a térmica não imprime e alguém
  // tinha de lembrar de abrir depois de cada reinício. Só no instalado (no dev registraria o electron cru).
  // Mesmo padrão do jv-printer e do gerenciador-myzap (path + --autostart + enabled).
  if (!isDev) app.setLoginItemSettings({ openAtLogin: true, enabled: true, path: process.execPath, args: ["--autostart"] });

  // Reabre sozinho se fechar ou travar (tarefa do Windows a cada 2 min). Só no instalado.
  if (!isDev) vigia.instalarVigia(process.execPath, logger);

  trayController.init();
  logger.info("🚀 Prayer System iniciado - Tray criado com ícones");

  webSocketServerRunning = startWebSocketServer();
  trayController.setServerRunning(webSocketServerRunning);
  logger.info("📊 Status do tray atualizado");

  // Depois de instalar: imprime "Prayer funcionando" na térmica, uma vez só.
  setTimeout(() => testeDoPrimeiroUso(app.getPath("userData"), logger), 8000);

  updateManager.init();
  trayController.setUpdateState(updateManager.getState());

  if (updateManager.isEnabled()) {
    setTimeout(() => {
      updateManager
        .checkForUpdates()
        .catch((error) => logger.error("❌ Falha ao buscar atualização automática", { error }));
    }, 4000);
    // Loja deixa o PC ligado dias seguidos: procura de novo a cada 5 min (era 15; 05/12/2026).
    setInterval(() => {
      updateManager
        .checkForUpdates()
        .catch((error) => logger.error("❌ Falha ao buscar atualização automática", { error }));
    }, 5 * 60 * 1000);
  }
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin" && !webSocketServerRunning) {
    logger.info("Encerrando aplicação (todas as janelas fechadas)");
    app.quit();
  }
});

app.on("before-quit", () => {
  if (webSocketServerRunning) {
    logger.info("🛑 Encerrando servidor antes de fechar a aplicação");
    stopWebSocketServer();
  }
  logger.info("👋 Prayer System encerrado");
});

function handleServerToggle(action) {
  if (action === "start") {
    const success = startWebSocketServer();
    webSocketServerRunning = success;
    trayController.setServerRunning(webSocketServerRunning);
    if (success) {
      showTrayNotification("🚀 Servidor Iniciado", "Prayer System está online na porta 8080");
    }
    return success;
  }

  stopWebSocketServer();
  webSocketServerRunning = false;
  trayController.setServerRunning(false);
  showTrayNotification("⏹️ Servidor Parado", "Prayer System foi desconectado");
  return true;
}

function handleManualUpdateCheck() {
  if (!updateManager.isEnabled()) {
    showTrayNotification("ℹ️ Atualização", "Disponível apenas em builds instalados");
    logger.warn("⚠️ Tentativa de update manual em modo desenvolvimento");
    return;
  }

  buscaManual = true;
  updateManager
    .checkForUpdates({ manual: true })
    .catch((error) => {
      logger.error("❌ Falha ao buscar atualização manual", { error });
      showTrayNotification("❌ Falha ao buscar atualização", error?.message || "Verifique sua conexão");
    });
}

// Menu "Atualizar agora": procura, baixa e instala na hora (a loja não precisa fechar e abrir o Prayer).
function atualizarAgora() {
  if (!updateManager.isEnabled()) {
    showTrayNotification("ℹ️ Atualização", "Disponível apenas em builds instalados");
    return;
  }
  if (updateManager.getState().ready) {
    logger.info("🚀 Atualizar agora: versão já baixada, instalando");
    return setImmediate(() => updateManager.installUpdate());
  }
  instalarAgora = true;
  handleManualUpdateCheck();
}

function showAboutDialog() {
  dialog.showMessageBox({
    type: "info",
    title: "🙏 Prayer System",
    message: "Prayer - Gerenciador de Impressão",
    detail: `Versão: ${appVersion}\nDesenvolvido por: JZ-TECH-SYS\nBranch: clickjoias\n\n🚀 Sistema de impressão avançado\n🖨️ Suporte a múltiplas impressoras\n📊 Logs em tempo real\n🎨 Interface moderna`,
    icon: iconPath,
  });
  logger.info("ℹ️ Informações do sistema exibidas");
}

function handleQuitRequest() {
  // Sem o Prayer aberto o ClickERP não imprime: confirma antes de fechar.
  const escolha = dialog.showMessageBoxSync({
    type: "question",
    buttons: ["Cancelar", "Sair"],
    defaultId: 0,
    cancelId: 0,
    title: "Fechar o Prayer?",
    message: "Fechar o Prayer?",
    detail: "Com ele fechado, o ClickERP não imprime comprovantes nem etiquetas.",
  });
  if (escolha !== 1) return;
  vigia.marcarSaida(app.getPath("userData"));
  logger.info("❌ Encerrando aplicação via menu do tray");
  showTrayNotification("👋 Até logo!", "Prayer System foi encerrado");
  setTimeout(() => {
    stopWebSocketServer();
    app.quit();
  }, 500);
}

function promptInstalarAtualizacao(info) {
  if (!info && !lastDownloadedUpdate) {
    return;
  }

  const versao = info?.version || lastDownloadedUpdate?.version || "nova";
  const response = dialog.showMessageBoxSync({
    type: "question",
    buttons: ["Instalar agora", "Mais tarde"],
    defaultId: 0,
    cancelId: 1,
    title: "Atualização pronta",
    message: `A versão ${versao} já foi baixada. Deseja instalar agora?`,
    detail: "O aplicativo reiniciará para concluir a instalação.",
    icon: iconPath,
  });

  if (response === 0) {
    logger.info("🚀 Instalando atualização", { versao });
    showTrayNotification("🚀 Atualizando", "Aplicativo será reiniciado");
    setImmediate(() => updateManager.installUpdate());
  } else {
    logger.info("⏸️ Atualização adiada", { versao });
  }
}

function showTrayNotification(titulo, mensagem, icone = iconPath) {
  const trayInstance = trayController.getTrayInstance?.();
  if (!trayInstance) {
    logger.info(`💬 ${titulo}: ${mensagem}`);
    return;
  }

  try {
    trayInstance.displayBalloon({
      title: titulo,
      content: mensagem,
      icon: icone,
    });
  } catch (_) {
    logger.info(`💬 ${titulo}: ${mensagem}`);
  }
}
