// node src/core/vigia.test.js
const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { deveFicarFechado, marcarSaida } = require("./vigia");

const pasta = fs.mkdtempSync(path.join(os.tmpdir(), "vigia-"));
assert.strictEqual(deveFicarFechado(pasta, ["--vigia"]), false); // fechou sozinho/travou: reabre
marcarSaida(pasta);
assert.strictEqual(deveFicarFechado(pasta, ["--vigia"]), true); // clicou Sair: o vigia não reabre
assert.strictEqual(deveFicarFechado(pasta, ["--autostart"]), false); // login do Windows abre e limpa a marca
assert.strictEqual(deveFicarFechado(pasta, ["--vigia"]), false);
fs.rmSync(pasta, { recursive: true });
console.log("vigia: ok");
