// Que tipo de impressora é, pelo nome e pelo driver (05/12/2026).
// Caso Tamara/Aparecida 02/12: cupom mandado para a HP Laser 135 não saía e ninguém sabia por quê.
const { palpitePeloNome } = require("../core/bobina");

const VIRTUAL = /print to pdf|xps|onenote|fax|anydesk|pdf/i;
const COMUM = /laser|deskjet|officejet|inkjet|ink tank|smart tank|ecotank|pixma|mfc-|dcp-|l\d{3,4}\b/i;
const TERMICA = /elgin|bematech|daruma|tanca|knup|goojprt|sweda|control ?id|epson tm|tm-t|pos-?\d|t[ée]rmica|thermal|receipt|cupom|i[789]\b/i;

function texto(p) {
  return `${p.Name || ""} ${p.DriverName || ""}`;
}

function ehVirtual(p) {
  return VIRTUAL.test(texto(p));
}

function ehTermica(p) {
  return !ehVirtual(p) && (!!palpitePeloNome(p.Name) || TERMICA.test(texto(p)));
}

// Impressora de folha (laser/jato de tinta) ou virtual: cupom em bytes (RAW) não sai nela.
function naoServeParaCupom(p) {
  return !ehTermica(p) && (ehVirtual(p) || COMUM.test(texto(p)));
}

// Para o teste do 1º uso: só imprime sozinho se houver UMA térmica de verdade.
function unicaTermica(impressoras) {
  const t = impressoras.filter(ehTermica);
  return t.length === 1 ? t[0] : null;
}

module.exports = { ehTermica, naoServeParaCupom, unicaTermica };
