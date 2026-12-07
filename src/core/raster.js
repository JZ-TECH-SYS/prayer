// Cupom como IMAGEM ponto a ponto, na língua da térmica (ESC/POS), sem driver no meio (07/12/2026).
//
// Por quê: o Chromium encolhe a página ao imprimir (67% na bobina 58, 73% na 80) e o Prayer pedia o papel
// do tamanho de antes de encolher — sobravam 23 a 34 mm em branco por via (Karen, Epson TM-T20). E a
// térmica não tem cinza: a borda suavizada das letras e a faixa cinza viravam pontilhado (Lucimar).
// Aqui cada via vira uma foto do tamanho exato da cabeça (8 pontos por mm), em preto puro ou branco puro,
// e vai pelo mesmo envio RAW do texto. O papel sai do tamanho do cupom, com corte entre as vias.

// Pontos por linha da cabeça: 203 dpi = 8 pontos/mm.
const PONTOS_POR_MM = 8;
const pontosDa = (mm) => Math.round(mm * PONTOS_POR_MM / 8) * 8;

// Acima disso é branco. Letra e linha ficam pretas; o cinza claro do fundo some.
const LIMIAR = 170;

// BGRA (toBitmap do Electron) → 1 bit por ponto, MSB primeiro, linha a linha (formato do GS v 0).
function paraUmBit(bgra, largura, altura) {
  const bytesLinha = Math.ceil(largura / 8);
  const out = Buffer.alloc(bytesLinha * altura);
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const i = (y * largura + x) * 4;
      const luz = 0.114 * bgra[i] + 0.587 * bgra[i + 1] + 0.299 * bgra[i + 2];
      const transparente = bgra[i + 3] < 128;
      if (!transparente && luz < LIMIAR) out[y * bytesLinha + (x >> 3)] |= 0x80 >> (x & 7);
    }
  }
  return { bits: out, bytesLinha };
}

// Linhas em branco no fim da foto não viram papel.
function semBrancoNoFim(bits, bytesLinha, altura) {
  let h = altura;
  while (h > 0 && bits.subarray((h - 1) * bytesLinha, h * bytesLinha).every((b) => b === 0)) h--;
  return h;
}

/**
 * Uma via em ESC/POS: a imagem em faixas de até 255 linhas (há térmica que não aceita mais por comando),
 * um respiro curto e o corte parcial. Impressora sem guilhotina ignora o corte.
 */
function viaEmEscPos(bgra, largura, altura) {
  const { bits, bytesLinha } = paraUmBit(bgra, largura, altura);
  const h = semBrancoNoFim(bits, bytesLinha, altura);
  const partes = [Buffer.from([0x1b, 0x40])]; // ESC @: começa limpo
  for (let y = 0; y < h; y += 255) {
    const linhas = Math.min(255, h - y);
    partes.push(Buffer.from([0x1d, 0x76, 0x30, 0x00, bytesLinha & 0xff, bytesLinha >> 8, linhas & 0xff, linhas >> 8]));
    partes.push(bits.subarray(y * bytesLinha, (y + linhas) * bytesLinha));
  }
  // ESC d 4: avança 4 linhas (a guilhotina fica um pouco abaixo da cabeça); GS V 66 0: corte parcial.
  partes.push(Buffer.from([0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00]));
  return { bytes: Buffer.concat(partes), linhas: h };
}

module.exports = { pontosDa, paraUmBit, semBrancoNoFim, viaEmEscPos, LIMIAR };
