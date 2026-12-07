const { BrowserWindow } = require("electron");
const { erro } = require("./notificacao");
const { imprimirTexto, imprimirCuponTermica, enviarBytesRaw } = require("../utils/impressora");
const { pontosDa, viaEmEscPos } = require("./raster");
const { listarImpressoras } = require("../utils/sistema");
const { createWindowHTML } = require("../utils/janela");
const { logger } = require("./logger");
const { getPrinters } = require("../helpers/impressoras");
const { bobinaDa, tamanhoDaPagina, larguraMm } = require("./bobina");

// Driver "Texto genérico" não desenha HTML: só arranca o texto e sai embolado (teste 02/12/2026).
// Recusando, o ClickERP manda o modelo simples (texto), que sai alinhado nessa impressora.
function driverSoTexto(impressora) {
  try {
    const p = getPrinters().find((x) => x.Name === impressora);
    return !!p && /generic\s*\/\s*text only|texto gen/i.test(p.DriverName || "");
  } catch {
    return false; // sem saber o driver, tenta o HTML como antes
  }
}

// Quantas partes o cupom tem e como mostrar só uma delas (as vias se separam por .corte).
const JS_PARTES = `(() => {
  const cortes = [...document.querySelectorAll(".corte")];
  if (!cortes.length) return 1;
  const filhos = [...document.body.childNodes];
  const partes = [[]];
  for (const n of filhos) {
    if (n.nodeType === 1 && n.classList.contains("corte")) partes.push([]);
    else partes[partes.length - 1].push(n);
  }
  window.__mostrarParte = (i) => {
    document.body.replaceChildren(...partes[i]);
  };
  return partes.length;
})()`;
const JS_ALTURA = "Math.ceil(document.body.getBoundingClientRect().height)";

const FATIA = 400; // pontos por foto: cabe na tela de qualquer notebook (o Windows encolhe janela maior que a tela)

/**
 * Bobina: cada via vira uma foto na largura exata da cabeça, em preto puro, e vai em ESC/POS pela fila RAW
 * (ver raster.js). Devolve quantas vias e quantas linhas de ponto saíram, para o registro.
 */
async function imprimirComoImagem(html, impressora, bobina) {
  const mm = larguraMm(bobina);
  const pontos = pontosDa(mm);
  const zoom = pontos / ((mm / 25.4) * 96);
  const win = new BrowserWindow({ width: pontos, height: FATIA, show: false, useContentSize: true, webPreferences: { nodeIntegration: false } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    win.webContents.setZoomFactor(zoom);
    await win.webContents.insertCSS(`html,body{width:${mm}mm!important;max-width:${mm}mm!important;margin:0!important;overflow:hidden!important}`);
    const partes = await win.webContents.executeJavaScript(JS_PARTES).catch(() => 1);
    const vias = [];
    for (let p = 0; p < partes; p++) {
      if (partes > 1) await win.webContents.executeJavaScript(`window.__mostrarParte(${p})`);
      const total = Math.ceil((await win.webContents.executeJavaScript(JS_ALTURA)) * zoom);
      const linhas = [];
      // Avança pelo que a foto TROUXE: em tela pequena o Windows encolhe a janela e a foto vem menor que a
      // FATIA — avançar a FATIA inteira pulava o pé do cupom (Street, notebook, 07/12/2026).
      for (let off = 0; off < total; ) {
        await win.webContents.executeJavaScript(`document.body.style.transform="translateY(-${off / zoom}px)"`);
        await new Promise((r) => setTimeout(r, 120)); // deixa pintar antes da foto
        let foto = await win.webContents.capturePage();
        if (foto.getSize().width !== pontos) foto = foto.resize({ width: pontos }); // tela com escala do Windows
        const { height } = foto.getSize();
        if (!height) throw new Error("foto vazia da via");
        const bgra = foto.toBitmap();
        const usar = Math.min(height, total - off);
        linhas.push(bgra.subarray(0, usar * pontos * 4));
        off += usar;
      }
      await win.webContents.executeJavaScript(`document.body.style.transform=""`);
      const bgra = Buffer.concat(linhas);
      vias.push(viaEmEscPos(bgra, pontos, bgra.length / (pontos * 4)));
    }
    const escritos = await enviarBytesRaw(impressora, Buffer.concat(vias.map((v) => v.bytes)));
    return { vias: vias.length, linhasPorVia: vias.map((v) => v.linhas), mmPorVia: vias.map((v) => +(v.linhas / 8).toFixed(1)), pontos, bytes: escritos };
  } finally {
    win.destroy();
  }
}

function imprimirPagina(win, impressora, pageSize) {
  return new Promise((ok) => {
    win.webContents.print({ silent: true, printBackground: true, deviceName: impressora, pageSize, margins: { marginType: "none" } },
      (success, err) => ok([success, err]));
  });
}

async function imprimirHTML(dados) {
  const { impressora, msg } = dados;
  // Bobina: imagem ESC/POS (sem papel sobrando, preto puro). Vai RAW, então serve até no driver "Texto genérico".
  // Se a fila recusar, segue o caminho antigo.
  const bobinaAqui = bobinaDa(impressora);
  if (bobinaAqui !== "A4") {
    try {
      const r = await imprimirComoImagem(msg, impressora, bobinaAqui);
      logger.info("Impressão HTML finalizada", { impressora, success: true, bobina: bobinaAqui, metodo: "imagem ESC/POS", ...r });
      return JSON.stringify({ status: "success", message: "Impresso!", acao: "imprimirHTML" });
    } catch (e) {
      logger.error("Imagem ESC/POS falhou; tentando pelo driver", { impressora, bobina: bobinaAqui, erro: e && e.message });
    }
  }
  if (driverSoTexto(impressora)) {
    logger.info("HTML recusado: impressora com driver só de texto", { impressora });
    return JSON.stringify({ status: "error", message: "Impressora com driver só de texto: use o modelo simples", acao: "imprimirHTML" });
  }
  const win = createWindowHTML(msg);

  console.log("msg", msg);
  logger.info("Solicitação de impressão HTML recebida", {
    impressora,
    tamanhoConteudo: (msg || '').length,
    tipo: "HTML"
  });
  return new Promise((resolve) => {
    win.webContents.on("did-finish-load", async () => {
      // Papel forçado (58/80 mm ou A4): o cupom ocupa a bobina inteira mesmo com driver que diz A4.
      const bobina = bobinaDa(impressora);
      // Na bobina o DESENHO fica na largura que a cabeça imprime, encostado à esquerda. Só o tamanho da página
      // não bastava: o driver da POS-80C (AJ, 05/12/2026) ignora o pageSize, usa o papel dele de 80 mm e o
      // cupom saía cortado à direita até na opção "64".
      const mm = larguraMm(bobina);
      if (mm) await win.webContents.insertCSS(`html,body{width:${mm}mm!important;max-width:${mm}mm!important;margin:0!important;overflow:hidden!important}`).catch(() => {});
      // Cada via (separada por <div class="corte">) sai numa impressão própria: a guilhotina corta entre elas
      // (Karen, Raissa, 06/12/2026). A4 segue inteiro, como sempre.
      const partes = bobina === "A4" ? 1 : await win.webContents.executeJavaScript(JS_PARTES).catch(() => 1);
      let success = true;
      let err = null;
      for (let p = 0; p < partes && success; p++) {
        if (partes > 1) await win.webContents.executeJavaScript(`window.__mostrarParte(${p})`).catch(() => {});
        // A altura do CONTEÚDO: a da janela (1000 px) gastava papel em branco no fim (06/12/2026).
        const altura = await win.webContents.executeJavaScript(JS_ALTURA).catch(() => 0);
        [success, err] = await imprimirPagina(win, impressora, tamanhoDaPagina(bobina, altura));
      }
      {
        if (!success) erro(`Erro ao imprimir: ${err}`);
        logger[success ? 'info' : 'error']("Impressão HTML finalizada", {
          impressora,
          success,
          erro: err,
          bobina,
          metodo: "Electron webContents.print"
        });
        win.close();
        resolve(JSON.stringify({
          status: success ? "success" : "error",
          message: success ? "Impresso!" : err,
          acao: "imprimirHTML"
        }));
      }
    });
  });
}

async function imprimirCupon(dados) {
  let impressora = dados.impressora;
  let xmlsimple = dados.msg.content;
  if (!impressora || !xmlsimple) {
    erro("Impressora ou msg não informados!");
    logger.error("Dados obrigatórios não informados para cupom", {
      impressora: !!impressora,
      hasContent: !!xmlsimple,
      tipo: "CUPOM TÉRMICO"
    });
    return JSON.stringify({ status: "error", message: "Dados inválidos" });
  }

  const resultado = await imprimirCuponTermica(xmlsimple, impressora, erro);
  logger[resultado.status === 'success' ? 'info' : 'error']("Processamento de cupom térmico concluído", {
    impressora,
    status: resultado.status,
    message: resultado.message,
    tipo: "CUPOM TÉRMICO"
  });
  return JSON.stringify(resultado);
}

let ultimaImpressao = 0;

// Atualização silenciosa só reinicia o app depois de 5 min sem imprimir.
function deveInstalar(agora, ultima) {
  return agora - ultima >= 5 * 60 * 1000;
}

async function gerenciarAcaoImpressao(dados) {
  // Só impressão conta como "ocupado": pedir a lista de impressoras não segura a atualização.
  if (dados.acao !== "todasImpressoras") ultimaImpressao = Date.now();
  switch (dados.acao) {
    case "todasImpressoras":
      logger.info("Solicitação de listagem de impressoras", {
        acao: "todasImpressoras",
        tipo: "CONSULTA"
      });
      return await listarImpressoras();
    case "imprimir":
      logger.info("Solicitação de impressão de texto RAW", {
        impressora: dados.impressora,
        tamanhoTexto: (dados.msg || '').length,
        tipo: "TEXTO RAW"
      });
      return await imprimirTexto(dados);
    case "imprimirHTML":
      return await imprimirHTML(dados);
    case "imprimirCupon":
      return await imprimirCupon(dados);
    default:
      erro("Ação não reconhecida!");
      logger.warn("Ação não reconhecida pelo sistema", {
        acao: dados.acao,
        acoesDisponiveis: ["todasImpressoras", "imprimir", "imprimirHTML", "imprimirCupon"]
      });
      return JSON.stringify({ status: "error", message: "Ação não reconhecida!" });
  }
}

module.exports = { gerenciarAcaoImpressao, deveInstalar, getUltimaImpressao: () => ultimaImpressao };
