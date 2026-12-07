const os = require("os");
const fs = require("fs");
const path = require("path");
const { exec, execFile } = require("child_process");
const { gerarNomeUnico } = require("./arquivos");
const { erro } = require("../core/notificacao");
const iconv = require("iconv-lite");
const { print } = require("pdf-to-printer");
const { logger, getLogDir } = require("../core/logger");
const { resolvePrinter, snapshotPrinters } = require("../helpers/impressoras");
const { naoServeParaCupom } = require("../helpers/tipoImpressora");
function criarArquivoTemporario(buffer, ext, contextoLog) {
  const erros = [];
  const baseLogDir =
    getLogDir && typeof getLogDir === "function" ? getLogDir() : null;
  const candidatos = [
    // 1) exatamente a mesma pasta dos logs (mais chance de permissão ok)
    baseLogDir,
    // 2) subpasta "spool" junto aos logs
    baseLogDir ? path.join(baseLogDir, "spool") : null,
    // 3) caminhos baseados no TMP
    path.join(os.tmpdir(), "prayer"),
    path.join(os.tmpdir(), "prayer", "spool"),
  ].filter(Boolean);

  for (const dir of candidatos) {
    try {
      fs.mkdirSync(dir, { recursive: true });
      const filePath = path.join(dir, gerarNomeUnico(ext));
      fs.writeFileSync(filePath, buffer);
      const ok = fs.existsSync(filePath);
      const size = ok ? fs.statSync(filePath).size : 0;
      if (ok && size === buffer.length) {
        logger.info("Arquivo temporário criado com sucesso", {
          arquivo: filePath,
          tamanhoBytes: size,
          diretorio: dir,
          tipo: contextoLog?.tipo || "ARQUIVO",
          ...(contextoLog || {}),
        });
        return filePath;
      }
      erros.push({
        dir,
        motivo: `verificação falhou (ok=${ok}, size=${size})`,
      });
    } catch (e) {
      erros.push({ dir, erro: e && e.message });
    }
  }
  logger.error("Falha crítica: impossível criar arquivo temporário", {
    diretoriosTentados: candidatos,
    errosEncontrados: erros,
    tipoArquivo: contextoLog?.tipo || "DESCONHECIDO",
    ...(contextoLog || {}),
  });
  return null;
}

async function imprimirCuponTermica(base64, impressora) {
  if (!base64 || !impressora) {
    logger.error("Parâmetros obrigatórios ausentes para cupom térmico", {
      hasBase64: !!base64,
      hasImpressora: !!impressora,
      tipo: "CUPOM TÉRMICO PDF"
    });
    return { status: "error", message: "Base64 ou impressora não informados" };
  }

  try {
    // snapshot para contexto
    snapshotPrinters(logger);

    const alvo = resolvePrinter(impressora);
    if (!alvo || !alvo.queueName) {
      logger.error("Impressora não localizada no sistema", {
        impressoraSolicitada: impressora,
        dadosEncontrados: alvo,
        tipo: "PDF"
      });
      return { status: "error", message: "Impressora (fila) não encontrada" };
    }

    const bufferPDF = Buffer.from(base64, "base64");
    const caminhoPDF = criarArquivoTemporario(bufferPDF, "pdf", {
      tipo: "PDF",
    });
    if (!caminhoPDF) {
      return {
        status: "error",
        message: "Falha ao criar arquivo temporário (PDF)",
      };
    }

    logger.info("Iniciando impressão de cupom térmico PDF", {
      arquivo: caminhoPDF,
      impressora: alvo.queueName,
      tamanhoBytes: bufferPDF.length,
      tipo: "PDF TÉRMICO"
    });
    // Envia via printer.printDirect
    try {
      await print(caminhoPDF, {
        printer: alvo.queueName, // NOME DA FILA aqui
        scale: "fit",
        silent: true,
        monochrome: true,
      }).then(() => logger.info("PDF térmico enviado para fila de impressão", {
        impressora: alvo.queueName,
        metodo: "pdf-to-printer",
        status: "SUCESSO"
      }));
    } finally {
      // Remove o arquivo temporário
      try {
        fs.unlinkSync(caminhoPDF);
      } catch (_) { }
    }

    return {
      status: "success",
      message: "PDF enviado para a impressora",
      acao: "imprimirPDF",
    };
  } catch (e) {
    logger.error("Falha na impressão do cupom térmico PDF", {
      erro: e && e.message,
      impressora,
      stack: e && e.stack,
      tipo: "PDF TÉRMICO"
    });
    return { status: "error", message: e.message };
  }
}

async function imprimirTexto(dados) {
  const { impressora, msg } = dados;
  logger.info("Nova solicitação de impressão recebida", {
    impressora,
    size: (msg || "").length,
    tipo: "TEXTO RAW"
  });
  if (!impressora || !msg) {
    console.error("Impressora ou mensagem não informada!");
    logger.error("Dados obrigatórios não informados", {
      impressora: !!impressora,
      hasMsg: !!msg,
    });
    return { status: "error", message: "Dados inválidos" };
  }

  // Resolução canônica do destino
  let alvo;
  try {
    alvo = resolvePrinter(impressora);
  } catch (e) {
    logger.error("Nome de impressora inválido", {
      error: e.message,
      impressora,
    });
    return { status: "error", message: "Nome de impressora inválido" };
  }
  if (!alvo || !(alvo.sharePath || alvo.queueName)) {
    logger.error("Impressora não localizada", { impressora, alvo });
    return { status: "error", message: "Impressora não localizada" };
  }
  // Cupom em bytes numa laser/jato de tinta não sai e ninguém sabe por quê (HP Laser, Aparecida 02/12/2026).
  if (alvo.meta && naoServeParaCupom(alvo.meta)) {
    logger.warn("Cupom recusado: impressora de folha", { impressora, driver: alvo.meta.DriverName });
    return { status: "error", message: `"${alvo.queueName}" é impressora de folha, não de cupom. No ClickERP, escolha a impressora térmica (a de bobina).` };
  }

  // Térmicas (ELGIN/Epson) vêm de fábrica em CP850: em UTF-8 o "ç" saía como "Ã§".
  // ESC t 2 escolhe a tabela 850 na impressora: sem ele a Epson da Karen usou outra e "ação" saiu "a‡Æo" (07/12/2026).
  const buffer = Buffer.concat([Buffer.from([0x1b, 0x74, 0x02]), iconv.encode(msg, "CP850")]);
  const filePath = criarArquivoTemporario(buffer, "txt", { tipo: "RAW" });
  if (!filePath) {
    return {
      status: "error",
      message: "Falha ao criar arquivo temporário (TXT)",
    };
  }
  const hex = Buffer.from(String(impressora), "utf8").toString("hex");
  logger.info("Arquivo temporário preparado para impressão", {
    impressora,
    filePath,
    bytes: buffer.length,
    nomeHex: hex,
    alvo,
    msg: msg.substring(0, 150) // primeiros 150 chars do conteúdo
  });

  // 1º: bytes direto na FILA (winspool RAW) — não precisa compartilhar a impressora.
  // 2º (reserva): copy /b para o compartilhamento, como era antes.
  let motivoFila = null;
  if (alvo.queueName) {
    try {
      const escritos = await enviarRawParaFila(alvo.queueName, filePath);
      logger.info("Impressão concluída com sucesso", { impressora, queueName: alvo.queueName, bytes: escritos, metodo: "winspool RAW" });
      apagar(filePath);
      return { status: "success", message: "Impresso com sucesso", acao: "imprimir" };
    } catch (e) {
      motivoFila = e.message;
      logger.error("Falha ao enviar RAW direto para a fila", { impressora, queueName: alvo.queueName, erro: motivoFila });
    }
  }

  return new Promise((resolve) => {
    const destino = alvo.sharePath || `\\\\localhost\\${alvo.queueName}`;
    const cmd = `copy /b "${filePath}" "${destino}"`;
    logger.info("Tentando reserva pelo compartilhamento", { impressora, cmd, destino });
    exec(cmd, (error, stdout, stderr) => {
      apagar(filePath);
      // copy devolve "0 arquivo(s) copiado(s)" com código 0 em alguns Windows: conferir a saída.
      if (error || !/\b1\b/.test(stdout || "")) {
        logger.error("Todos os métodos de impressão falharam", { impressora, motivoFila, erro: error && error.message, stdout, stderr, destino });
        return resolve({ status: "error", message: mensagemClara(motivoFila, alvo) });
      }
      logger.info("Impressão concluída com sucesso", { impressora, destino, bytes: buffer.length, metodo: "copy /b" });
      resolve({ status: "success", message: "Impresso com sucesso", acao: "imprimir" });
    });
  });
}

function apagar(f) {
  try { fs.unlinkSync(f); } catch (_) { }
}

// Motivo legível para a loja/ClickERP em vez de "falha" calada.
function mensagemClara(motivoFila, alvo) {
  const m = String(motivoFila || "");
  if (/OpenPrinter falhou: 1801/.test(m)) return `Impressora "${alvo.queueName}" não encontrada no Windows.`;
  if (alvo.WorkOffline) return `Impressora "${alvo.queueName}" está offline. Confira cabo e energia.`;
  if (m) return `Não consegui imprimir em "${alvo.queueName}": ${m}`;
  return `Impressora "${alvo.queueName || ""}" sem fila e sem compartilhamento no Windows.`;
}

// Script em arquivo temporário: nome da fila e caminho vão como PARÂMETRO, nunca no texto do comando.
const RAW_PS = `param([string]$Printer, [string]$Arquivo)
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class PrayerRawPrinter {
  [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
  public class DOCINFO { public string pDocName; public string pOutputFile; public string pDataType; }
  [DllImport("winspool.drv", SetLastError=true, CharSet=CharSet.Unicode)] public static extern bool OpenPrinter(string n, out IntPtr h, IntPtr d);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool ClosePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true, CharSet=CharSet.Unicode)] public static extern int StartDocPrinter(IntPtr h, int level, DOCINFO di);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndDocPrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool StartPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool EndPagePrinter(IntPtr h);
  [DllImport("winspool.drv", SetLastError=true)] public static extern bool WritePrinter(IntPtr h, byte[] b, int n, out int w);
  public static int Send(string printer, byte[] data) {
    IntPtr h;
    if (!OpenPrinter(printer, out h, IntPtr.Zero)) throw new Exception("OpenPrinter falhou: " + Marshal.GetLastWin32Error());
    try {
      var di = new DOCINFO { pDocName = "PrayerApp RAW", pDataType = "RAW" };
      if (StartDocPrinter(h, 1, di) == 0) throw new Exception("StartDocPrinter falhou: " + Marshal.GetLastWin32Error());
      try {
        StartPagePrinter(h);
        int w; if (!WritePrinter(h, data, data.Length, out w)) throw new Exception("WritePrinter falhou: " + Marshal.GetLastWin32Error());
        EndPagePrinter(h);
        return w;
      } finally { EndDocPrinter(h); }
    } finally { ClosePrinter(h); }
  }
}
"@
$bytes = [System.IO.File]::ReadAllBytes($Arquivo)
$w = [PrayerRawPrinter]::Send($Printer, $bytes)
if ($w -ne $bytes.Length) { throw "Escreveu $w de $($bytes.Length) bytes" }
Write-Output "OK $w"
`;

function enviarRawParaFila(fila, arquivo) {
  const ps1 = path.join(os.tmpdir(), `prayer-raw-${process.pid}.ps1`);
  fs.writeFileSync(ps1, RAW_PS, "utf8");
  return new Promise((resolve, reject) => {
    execFile(
      "powershell.exe",
      ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", ps1, "-Printer", fila, "-Arquivo", arquivo],
      { timeout: 30000, windowsHide: true },
      (err, stdout, stderr) => {
        const m = /OK (\d+)/.exec(stdout || "");
        if (m) return resolve(Number(m[1]));
        const linhas = String(stderr || (err && err.message) || stdout || "").split(/\r?\n/);
        const msg = linhas.find((l) => /falhou|Escreveu/.test(l)) || linhas[0];
        reject(new Error((msg || "falha no envio RAW").replace(/^.*Exception[^:]*:\s*/, "").replace(/^"|"$/g, "").trim()));
      }
    );
  });
}

// Bytes já prontos (o cupom em imagem ESC/POS) direto na fila, pelo mesmo caminho do texto RAW.
async function enviarBytesRaw(impressora, buffer) {
  const alvo = resolvePrinter(impressora);
  if (!alvo || !alvo.queueName) throw new Error("Impressora (fila) não encontrada");
  const arquivo = criarArquivoTemporario(buffer, "bin", { tipo: "RAW IMAGEM" });
  if (!arquivo) throw new Error("Falha ao criar arquivo temporário (imagem)");
  try {
    return await enviarRawParaFila(alvo.queueName, arquivo);
  } finally {
    apagar(arquivo);
  }
}

module.exports = {
  imprimirTexto,
  imprimirCuponTermica,
  enviarBytesRaw,
};
