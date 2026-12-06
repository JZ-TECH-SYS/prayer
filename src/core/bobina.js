// Tamanho do papel de cada impressora: bobina 58, bobina 80 ou folha A4 (03/12/2026).
// O driver às vezes informa A4 numa bobina de 80 (Tamara/Aparecida): o cupom saía estreito e com
// folha em branco. Aqui o Prayer decide o papel e FORÇA esse tamanho na impressão.
// Ordem: o que a loja escolheu (guardado) → palpite pelo nome (POS-58, 80mm…) → pergunta 1 vez e guarda.
const fs = require("fs");
const path = require("path");

// "64" (nome antigo, guardado nas lojas) = bobina 80 que corta: 54 mm. A POS-80C da AJ empurra o desenho ~12 mm
// para a direita e só cabem ~57 mm (medido na foto do cupom, 05/12/2026); 64 ainda cortava.
const OPCOES = ["58", "80", "64", "A4"];
const LARGURA_MM = { "58": 48, "80": 72, "64": 54 };

function palpitePeloNome(nome) {
  const m = String(nome || "").match(/(?:^|\D)(58|80)(?:\s*mm)?(?:\D|$)/i);
  return m ? m[1] : null;
}

function arquivo() {
  const { app } = require("electron");
  return path.join(app.getPath("userData"), "bobinas.json");
}

function ler() {
  try { return JSON.parse(fs.readFileSync(arquivo(), "utf8")) || {}; } catch { return {}; }
}

function gravar(mapa) {
  try { fs.writeFileSync(arquivo(), JSON.stringify(mapa, null, 2)); } catch { /* sem gravar: pergunta de novo da próxima vez */ }
}

function perguntar(impressora, palpite) {
  const { dialog, BrowserWindow } = require("electron");
  const padrao = Math.max(OPCOES.indexOf(palpite || "80"), 0);
  // Sem janela-mãe a pergunta abria ATRÁS do navegador e a loja não via (05/12/2026): uma janela
  // minúscula, sempre por cima e em foco, segura a pergunta na frente de tudo.
  let mae = null;
  try {
    mae = new BrowserWindow({ width: 1, height: 1, frame: false, transparent: true, skipTaskbar: true, alwaysOnTop: true, show: false });
    mae.setAlwaysOnTop(true, "screen-saver");
    mae.show();
    mae.focus();
  } catch { mae = null; }
  const opcoes = {
    type: "question",
    buttons: ["Bobina 58 mm (estreita)", "Bobina 80 mm (larga)", "Bobina 80 mm que corta a direita", "Folha A4"],
    defaultId: padrao,
    cancelId: padrao,
    title: "Qual é o papel desta impressora?",
    message: `Qual é o papel da impressora "${impressora}"?`,
    detail: "O Prayer pergunta só desta vez e guarda. Se o cupom da bobina 80 sair cortado do lado direito, escolha \"Bobina 80 mm que corta a direita\". Para mudar depois: ícone do Prayer → Perguntar o papel de novo.",
  };
  const i = mae ? dialog.showMessageBoxSync(mae, opcoes) : dialog.showMessageBoxSync(opcoes);
  try { mae?.destroy(); } catch { /* já fechada */ }
  return OPCOES[i] || OPCOES[padrao];
}

// Depois de "Perguntar o papel de novo" pergunta SEMPRE, mesmo com 58/80 no nome: antes o palpite
// pelo nome respondia calado e a loja nunca conseguia escolher "corta a direita" (05/12/2026).
function precisaPerguntar(mapa, impressora) {
  return !!mapa.__perguntar || !palpitePeloNome(impressora);
}

function bobinaDa(impressora) {
  const mapa = ler();
  if (OPCOES.includes(mapa[impressora])) return mapa[impressora];
  const palpite = palpitePeloNome(impressora);
  const b = precisaPerguntar(mapa, impressora) ? perguntar(impressora, palpite) : palpite;
  mapa[impressora] = b;
  gravar(mapa);
  return b;
}

function esquecerTodas() {
  gravar({ __perguntar: true });
}

// Largura que o cupom pode ocupar, em mm (A4 = null: segue a folha).
function larguraMm(bobina) {
  return bobina === "A4" ? null : LARGURA_MM[bobina] || 72;
}

// Electron mede em mícrons; 96 px por polegada. Altura = o tamanho do cupom (bobina não tem fim).
function tamanhoDaPagina(bobina, alturaPx) {
  if (bobina === "A4") return "A4";
  // Largura que a cabeça IMPRIME, não a do papel: bobina 80 imprime 72 mm, a 58 imprime 48 mm.
  // Com a página de 80 mm o lado direito caía fora da cabeça e cortava os valores (Elgin i7, 04/12/2026).
  // Impressora que imprime ainda menos (AJ) usa a opção "64".
  const largura = larguraMm(bobina) * 1000;
  const altura = Math.max(Math.ceil(((Number(alturaPx) || 0) * 25400) / 96) + 5000, 50000);
  return { width: largura, height: altura };
}

module.exports = { larguraMm, palpitePeloNome, precisaPerguntar, bobinaDa, esquecerTodas, tamanhoDaPagina };
