// Teste do 1º uso (05/12/2026): depois de instalar, o Prayer imprime um cupom curto na térmica.
// A loja vê que funciona sem chamada de vídeo. Uma vez só; só se houver UMA térmica (com duas, não adivinha).
// PC que já usava o Prayer (tem bobinas.json) não imprime nada ao atualizar.
const fs = require("fs");
const path = require("path");

const CUPOM = [
  "",
  "================================",
  "    PRAYER FUNCIONANDO - OK",
  "================================",
  "Esta impressora vai imprimir os",
  "comprovantes do ClickERP.",
  "Pode jogar este papel fora.",
  "", "", "", "", "",
].join("\n");

function deveTestar(pasta) {
  return !fs.existsSync(path.join(pasta, "teste-primeiro-uso.ok")) && !fs.existsSync(path.join(pasta, "bobinas.json"));
}

async function testeDoPrimeiroUso(pasta, logger) {
  try {
    if (!deveTestar(pasta)) return;
    const { getPrinters } = require("../helpers/impressoras");
    const { unicaTermica } = require("../helpers/tipoImpressora");
    const termica = unicaTermica(getPrinters());
    if (!termica) return logger.info("Teste do 1º uso: nenhuma térmica única encontrada, não imprimi");
    const { imprimirTexto } = require("../utils/impressora");
    const r = await imprimirTexto({ impressora: termica.Name, msg: CUPOM });
    // Marca só se saiu: sem papel/desligada, tenta de novo na próxima abertura.
    if (r.status === "success") fs.writeFileSync(path.join(pasta, "teste-primeiro-uso.ok"), termica.Name);
    logger.info("Teste do 1º uso", { impressora: termica.Name, status: r.status, message: r.message });
  } catch (e) {
    logger.warn("Teste do 1º uso falhou", { erro: e && e.message });
  }
}

module.exports = { CUPOM, deveTestar, testeDoPrimeiroUso };
