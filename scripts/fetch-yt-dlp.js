// Descarga el binario autónomo de yt-dlp a ./bin (local al proyecto) y lo mantiene al día:
// YouTube cambia su reproductor cada pocas semanas y las versiones viejas dejan de funcionar.
// Se ejecuta en postinstall, predev y prestart; `npm run update-yt-dlp` fuerza la última versión.
// Nunca rompe el comando que lo lanza: si falla la descarga, sigue el binario anterior.
const { spawnSync } = require('child_process');
const { mkdirSync, writeFileSync, renameSync, rmSync, existsSync } = require('fs');
const { join } = require('path');

const MAX_AGE_DAYS = 14;
const force = process.argv.includes('--force');

const assets = {
  'linux-x64': 'yt-dlp_linux',
  'linux-arm64': 'yt-dlp_linux_aarch64',
  'darwin-x64': 'yt-dlp_macos',
  'darwin-arm64': 'yt-dlp_macos',
  'win32-x64': 'yt-dlp.exe',
  'win32-arm64': 'yt-dlp_arm64.exe',
};
const asset = assets[`${process.platform}-${process.arch}`];
const isWindows = process.platform === 'win32';
const binDir = join(__dirname, '..', 'bin');
const dest = join(binDir, isWindows ? 'yt-dlp.exe' : 'yt-dlp');

const versionOf = (binary) => {
  const { status, stdout } = spawnSync(binary, ['--version'], { encoding: 'utf8' });
  return status === 0 ? stdout.trim() : undefined;
};

// Las versiones son fechas (2026.12.12), así que la antigüedad se sabe sin conexión
const ageInDays = (version) => {
  const [y, m, d] = version.split('.').map(Number);
  return (Date.now() - Date.UTC(y, m - 1, d)) / 86_400_000;
};

(async () => {
  if (!asset || process.env.YT_DLP_PATH) return;
  const current = existsSync(dest) ? versionOf(dest) : undefined;
  if (!force) {
    if (current && ageInDays(current) <= MAX_AGE_DAYS) return;
    // Docker ya lo instala en el PATH (y el binario glibc no funciona en Alpine)
    if (!current && !isWindows && versionOf('yt-dlp')) return;
  }

  const res = await fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`, {
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);

  // Se comprueba en un archivo aparte antes de sustituir el binario que ya funciona
  mkdirSync(binDir, { recursive: true });
  const temp = join(binDir, isWindows ? 'yt-dlp.new.exe' : 'yt-dlp.new');
  try {
    writeFileSync(temp, Buffer.from(await res.arrayBuffer()), { mode: 0o755 });
    const version = versionOf(temp);
    if (!version) throw new Error('el binario descargado no arranca');
    renameSync(temp, dest);
    console.log(`yt-dlp ${current ? `${current} → ` : ''}${version} en ${dest}`);
  } finally {
    rmSync(temp, { force: true });
  }
})().catch((e) => {
  console.warn('No se pudo actualizar yt-dlp:', e.message);
  if (force) process.exitCode = 1;
});
