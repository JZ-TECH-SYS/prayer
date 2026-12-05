// Vigia (05/12/2026): uma tarefa do Windows abre o Prayer a cada 2 min se ele não estiver aberto.
// Antes ele só voltava no reinício do PC: fechou ou travou = loja sem impressão (recibo em A4 em Aparecida, 02/12).
// Se já estiver aberto, a cópia nova morre na trava de instância única. Quem clicou "Sair" fica fechado até o
// próximo login do Windows (o --autostart limpa a marca).
const fs = require("fs");
const path = require("path");
const { execFile } = require("child_process");

const TAREFA = "PrayerApp-Vigia";

function marca(pasta) {
  return path.join(pasta, "saiu-de-proposito");
}

// true = esta abertura veio do vigia e a loja fechou de propósito: não abrir.
function deveFicarFechado(pasta, argv) {
  if (!argv.includes("--vigia")) {
    try { fs.unlinkSync(marca(pasta)); } catch { /* sem marca */ }
    return false;
  }
  return fs.existsSync(marca(pasta));
}

function marcarSaida(pasta) {
  try { fs.writeFileSync(marca(pasta), new Date().toISOString()); } catch { /* sem marca: o vigia reabre, que é o lado seguro */ }
}

// PowerShell com o caminho como PARÂMETRO: o /TR do schtasks comia as barras do caminho com espaço.
const SCRIPT = `param([string]$Exe, [string]$Nome)
$ErrorActionPreference = 'Stop'
$acao = New-ScheduledTaskAction -Execute $Exe -Argument '--vigia'
$quando = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 2)
$cfg = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
Register-ScheduledTask -TaskName $Nome -Action $acao -Trigger $quando -Settings $cfg -Force | Out-Null
Write-Output OK`;

function instalarVigia(exe, logger, nome = TAREFA) {
  const ps1 = path.join(require("os").tmpdir(), `prayer-vigia-${process.pid}.ps1`);
  return new Promise((resolve) => {
    try { fs.writeFileSync(ps1, SCRIPT, "utf8"); } catch (e) { logger.warn("Vigia: sem pasta temporária", { erro: e.message }); return resolve(false); }
    execFile("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-Exe", exe, "-Nome", nome],
      { windowsHide: true, timeout: 30000 }, (e, out, err) => {
        try { fs.unlinkSync(ps1); } catch { /* fica no temp */ }
        const ok = /OK/.test(out || "");
        if (ok) logger.info("Vigia: tarefa do Windows conferida (reabre o Prayer a cada 2 min)", { tarefa: nome });
        else logger.warn("Vigia: não consegui criar a tarefa do Windows", { erro: String(err || (e && e.message) || "").trim() });
        resolve(ok);
      });
  });
}

module.exports = { TAREFA, deveFicarFechado, marcarSaida, instalarVigia };
