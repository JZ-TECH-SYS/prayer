// Régua de largura (06/12/2026): imprime marcas de 1 em 1 mm, com os números de 50 a 64 mm.
// A loja diz o último número INTEIRO que saiu no papel; esse é o quanto a cabeça imprime de verdade,
// e a opção "Bobina 80 mm que corta a direita" é acertada por ele (bobina.js, LARGURA_MM["64"]).
const { createWindowHTML } = require("../utils/janela");
const { logger } = require("./logger");
const { erro } = require("./notificacao");

function htmlRegua() {
  let marcas = "";
  for (let mm = 0; mm <= 72; mm++) {
    const alta = mm % 5 === 0 || mm >= 50;
    marcas += `<div style="position:absolute;left:${mm}mm;top:0;width:0.25mm;height:${alta ? 6 : 3}mm;background:#000"></div>`;
    if (mm >= 50 && mm <= 64) {
      marcas += `<div style="position:absolute;left:${mm}mm;top:${mm % 2 ? 11 : 7}mm;font:bold 7px Arial;transform:translateX(-50%)">${mm}</div>`;
    } else if (mm % 10 === 0) {
      marcas += `<div style="position:absolute;left:${mm}mm;top:7mm;font:bold 8px Arial;transform:translateX(-50%)">${mm}</div>`;
    }
  }
  return `<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0;font-family:Arial">
<div style="font:bold 10px Arial;padding:2mm 0">Régua do Prayer: qual o último número inteiro que saiu?</div>
<div style="position:relative;height:16mm;width:72mm">${marcas}</div>
<div style="font:9px Arial;padding:2mm 0 6mm">Mande a foto deste papel para o suporte.</div></body></html>`;
}

function imprimirRegua(impressora) {
  const win = createWindowHTML(htmlRegua());
  win.webContents.on("did-finish-load", () => {
    // Sem forçar a largura da bobina: a régua mostra justamente até onde a impressora vai.
    win.webContents.print(
      { silent: true, printBackground: true, deviceName: impressora, pageSize: { width: 80000, height: 50000 }, margins: { marginType: "none" } },
      (success, err) => {
        if (!success) erro(`Erro ao imprimir a régua: ${err}`);
        logger[success ? "info" : "error"]("Régua impressa", { impressora, success, erro: err });
        win.close();
      }
    );
  });
}

module.exports = { imprimirRegua, htmlRegua };
