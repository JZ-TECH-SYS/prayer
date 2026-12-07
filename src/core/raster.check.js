// Confere o cupom em imagem ESC/POS sem impressora: node src/core/raster.check.js
const assert = require("assert");
const { pontosDa, paraUmBit, semBrancoNoFim, viaEmEscPos } = require("./raster");

// Largura da cabeça: 58 → 48 mm = 384 pontos; "corta" 54 mm = 432; 80 → 72 mm = 576.
assert.strictEqual(pontosDa(48), 384);
assert.strictEqual(pontosDa(54), 432);
assert.strictEqual(pontosDa(72), 576);

// Imagem 16x3: 1ª linha preta, 2ª cinza claro (vira branco), 3ª branca.
const larg = 16, alt = 3, bgra = Buffer.alloc(larg * alt * 4, 255);
for (let x = 0; x < larg; x++) bgra.fill(0, x * 4, x * 4 + 3); // linha 0 preta
for (let x = 0; x < larg; x++) bgra.fill(200, (larg + x) * 4, (larg + x) * 4 + 3); // linha 1 cinza claro
const { bits, bytesLinha } = paraUmBit(bgra, larg, alt);
assert.strictEqual(bytesLinha, 2);
assert.deepStrictEqual([...bits], [0xff, 0xff, 0, 0, 0, 0]); // cinza não vira pontilhado

// Linhas brancas do fim não gastam papel.
assert.strictEqual(semBrancoNoFim(bits, bytesLinha, alt), 1);

// A via: ESC @, uma faixa GS v 0 de 1 linha, avanço e corte.
const { bytes, linhas } = viaEmEscPos(bgra, larg, alt);
assert.strictEqual(linhas, 1);
assert.deepStrictEqual([...bytes.subarray(0, 2)], [0x1b, 0x40]);
assert.deepStrictEqual([...bytes.subarray(2, 10)], [0x1d, 0x76, 0x30, 0x00, 2, 0, 1, 0]);
assert.deepStrictEqual([...bytes.subarray(-7)], [0x1b, 0x64, 0x04, 0x1d, 0x56, 0x42, 0x00]);

// Via comprida: no máximo 255 linhas por comando (há térmica que não aceita mais).
const longa = Buffer.alloc(8 * 600 * 4, 0); // 8x600 tudo preto, opaco
for (let i = 3; i < longa.length; i += 4) longa[i] = 255;
const v = viaEmEscPos(longa, 8, 600);
const comandos = [...v.bytes.toString("latin1").matchAll(/\x1dv0/g)].length;
assert.strictEqual(comandos, 3);
assert.strictEqual(v.linhas, 600);

console.log("raster.check: ok");
