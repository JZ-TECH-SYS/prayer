const { Tray, Menu } = require("electron");
const path = require("path");

function createTrayController(options = {}) {
    const {
        appVersion = "0.0.0",
        iconPath = path.join(__dirname, "../img/print.png"),
        onStartServer,
        onStopServer,
        onOpenLogViewer,
        onOpenPrinterTester,
        onOpenLogFolder,
        onShowAbout,
        onQuit,
        onRequestUpdate,
        onUpdateNow,
        onInstallUpdate,
    } = options;

    const state = {
        serverRunning: false,
        update: {
            checking: false,
            ready: false,
            version: null,
        },
    };

    let tray = null;

    function init() {
        if (tray) {
            return tray;
        }

        tray = new Tray(iconPath);

        tray.on("double-click", () => {
            onOpenPrinterTester?.();
        });

        tray.on("click", () => {
            rebuildMenu();
        });

        rebuildMenu();
        return tray;
    }

    function rebuildMenu() {
        if (!tray) return;

        tray.setToolTip(buildTooltip());
        tray.setContextMenu(Menu.buildFromTemplate(buildMenuTemplate()));
    }

    function buildTooltip() {
        const status = state.serverRunning ? "🟢 Online" : "🔴 Offline";
        const porta = state.serverRunning ? "8080" : "N/A";

        return `🙏 Prayer System - Gerenciador de Impressão\nVersão: ${appVersion}\nStatus: ${status}\nPorta: ${porta}\n💡 Duplo clique = Teste de Impressão`;
    }

    function buildMenuTemplate() {
        return [
            {
                label: buildVersionLabel(),
                click: () => {
                    if (state.update.ready) {
                        onInstallUpdate?.();
                    } else {
                        onRequestUpdate?.();
                    }
                },
                enabled: !state.update.checking || state.update.ready,
                toolTip: state.update.ready
                    ? "Instalar atualização disponível"
                    : "Clique para buscar atualizações",
            },
            {
                label: "⬇️ Atualizar agora",
                click: () => onUpdateNow?.(),
                enabled: !state.update.checking,
                toolTip: "Procura a versão nova e instala na hora (o Prayer reabre sozinho)",
            },
            { type: "separator" },
            {
                label: state.serverRunning ? "🟢 Servidor Online" : "🔴 Servidor Offline",
                enabled: false,
                type: "normal",
            },
            { type: "separator" },
            {
                label: "🚀 Iniciar Servidor",
                click: () => onStartServer?.(),
                enabled: !state.serverRunning,
                toolTip: "Iniciar servidor WebSocket na porta 8080",
            },
            {
                label: "⏹️ Parar Servidor",
                click: () => onStopServer?.(),
                enabled: state.serverRunning,
                toolTip: "Parar servidor WebSocket",
            },
            { type: "separator" },
            {
                label: "📊 Ver Logs",
                click: () => onOpenLogViewer?.(),
            },
            {
                label: "🖨️ Teste de Impressão",
                click: () => onOpenPrinterTester?.(),
            },
            {
                label: "📏 Perguntar o papel de novo (58/80/A4, ou se cortar)",
                click: () => {
                    require("./bobina").esquecerTodas();
                    // Sem este aviso o clique parecia não fazer nada (05/12/2026).
                    try { tray.displayBalloon({ title: "Papel da impressora", content: "Pronto: na próxima impressão o Prayer pergunta o papel de novo." }); } catch { /* sem balão no Windows */ }
                },
                toolTip: "Na próxima impressão, o Prayer pergunta o papel de cada impressora outra vez",
            },
            {
                // A régua (06/12/2026): a loja diz o último número inteiro que saiu e a largura do "80 que corta" é acertada por ele.
                label: "📐 Imprimir régua (50 a 64 mm)",
                submenu: (() => {
                    let nomes = [];
                    try { nomes = require("../helpers/impressoras").getPrinters().map((p) => p.Name); } catch { /* sem lista */ }
                    return nomes.length
                        ? nomes.map((n) => ({ label: n, click: () => require("./regua").imprimirRegua(n) }))
                        : [{ label: "Nenhuma impressora encontrada", enabled: false }];
                })(),
            },
            {
                label: "📁 Pasta de Logs",
                click: () => onOpenLogFolder?.(),
            },
            { type: "separator" },
            {
                label: "ℹ️ Sobre o Prayer",
                click: () => onShowAbout?.(),
            },
            {
                label: "❌ Sair",
                click: () => onQuit?.(),
            },
        ];
    }

    function buildVersionLabel() {
        if (state.update.ready && state.update.version) {
            return `⬆️ Instalar atualização v${state.update.version}`;
        }

        if (state.update.checking) {
            return `🔄 v${appVersion} — buscando atualizações...`;
        }

        return `🆕 Versão atual v${appVersion}`;
    }

    function setServerRunning(running) {
        state.serverRunning = Boolean(running);
        rebuildMenu();
    }

    function setUpdateState(updateState = {}) {
        state.update = {
            ...state.update,
            ...updateState,
        };
        rebuildMenu();
    }

    function getTrayInstance() {
        return tray;
    }

    return {
        init,
        refresh: rebuildMenu,
        setServerRunning,
        setUpdateState,
        getTrayInstance,
    };
}

module.exports = {
    createTrayController,
};
