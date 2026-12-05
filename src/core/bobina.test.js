// node src/core/bobina.test.js
const assert = require("assert");
const { larguraMm, palpitePeloNome, precisaPerguntar, tamanhoDaPagina } = require("./bobina");
assert.strictEqual(palpitePeloNome("POS-58"), "58");
assert.strictEqual(palpitePeloNome("POS-80C"), "80");
assert.strictEqual(palpitePeloNome("Elgin i9 80mm"), "80");
assert.strictEqual(palpitePeloNome("C3Tech 58 mm"), "58");
assert.strictEqual(palpitePeloNome("EPSON TM-T20X"), null);
assert.strictEqual(palpitePeloNome("HP LaserJet 1580"), null); // 1580 não é bobina
assert.strictEqual(palpitePeloNome("Microsoft Print to PDF"), null);
assert.deepStrictEqual(tamanhoDaPagina("80", 960), { width: 72000, height: 259000 });
assert.deepStrictEqual(tamanhoDaPagina("58", 10), { width: 48000, height: 50000 });
assert.deepStrictEqual(tamanhoDaPagina("64", 10), { width: 64000, height: 50000 });
assert.strictEqual(tamanhoDaPagina("A4", 999), "A4");
assert.strictEqual(precisaPerguntar({}, "POS-58"), false); // 1º uso: vai pelo nome
assert.strictEqual(precisaPerguntar({ __perguntar: true }, "POS-58"), true); // clicou "Perguntar de novo": pergunta
assert.strictEqual(precisaPerguntar({}, "EPSON TM-T20X"), true); // sem 58/80 no nome
assert.strictEqual(larguraMm("64"), 64);
assert.strictEqual(larguraMm("58"), 48);
assert.strictEqual(larguraMm("80"), 72);
assert.strictEqual(larguraMm("A4"), null);
console.log("bobina: ok");
