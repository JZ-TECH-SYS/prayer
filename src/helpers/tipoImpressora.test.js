// node src/helpers/tipoImpressora.test.js
const assert = require("assert");
const { ehTermica, naoServeParaCupom, unicaTermica } = require("./tipoImpressora");

const pos58 = { Name: "POS-58 Jean (mobile printer)", DriverName: "Generic / Text Only" };
const virtual = { Name: "POS-58 TESTE (virtual)", DriverName: "Microsoft Print To PDF" };
const elgin = { Name: "ELGIN i7(USB)", DriverName: "ELGIN i7" };
const epson = { Name: "EPSON TM-T20X Receipt", DriverName: "EPSON TM-T20X Receipt5" };
const hp = { Name: "HP Laser 135w", DriverName: "HP Laser 13x Series" };
const pdf = { Name: "Microsoft Print to PDF", DriverName: "Microsoft Print To PDF" };

assert.ok(ehTermica(pos58) && ehTermica(elgin) && ehTermica(epson));
assert.ok(!ehTermica(virtual) && !ehTermica(hp) && !ehTermica(pdf));
assert.ok(naoServeParaCupom(hp) && naoServeParaCupom(pdf) && naoServeParaCupom(virtual));
assert.ok(!naoServeParaCupom(pos58) && !naoServeParaCupom(elgin));
assert.ok(!naoServeParaCupom({ Name: "Impressora da loja", DriverName: "Generic / Text Only" })); // sem saber: deixa tentar
assert.strictEqual(unicaTermica([pos58, virtual, hp, pdf]), pos58); // o PC do Jean: a virtual não conta
assert.strictEqual(unicaTermica([pos58, elgin]), null); // duas térmicas: não escolhe sozinho
assert.strictEqual(unicaTermica([hp, pdf]), null);
console.log("tipoImpressora: ok");
