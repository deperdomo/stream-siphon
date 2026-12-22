import YTDlpWrap from 'yt-dlp-wrap';
import ffmpegPath from 'ffmpeg-static';
import { existsSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

function binaryPath(): string {
  if (process.env.YT_DLP_PATH) return process.env.YT_DLP_PATH;
  // Descargado y actualizado por scripts/fetch-yt-dlp.js
  const local = join(process.cwd(), 'bin', process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  return existsSync(local) ? local : 'yt-dlp';
}

export const ytDlp = new YTDlpWrap(binaryPath());

/**
 * Sesión de YouTube, opcional. Por orden de preferencia:
 * - YT_DLP_COOKIES_FILE: ruta a un cookies.txt. yt-dlp guarda en él las cookies que
 *   YouTube va renovando, así que dura más que la variable siguiente.
 * - YT_DLP_COOKIES_FROM_BROWSER: navegador de este equipo (p. ej. "firefox").
 * - YT_DLP_COOKIES: contenido de un cookies.txt, para hosts sin disco persistente.
 */
function cookieArgs(): string[] {
  const { YT_DLP_COOKIES_FILE, YT_DLP_COOKIES_FROM_BROWSER, YT_DLP_COOKIES } = process.env;
  if (YT_DLP_COOKIES_FILE) return ['--cookies', YT_DLP_COOKIES_FILE];
  if (YT_DLP_COOKIES_FROM_BROWSER) return ['--cookies-from-browser', YT_DLP_COOKIES_FROM_BROWSER];
  if (YT_DLP_COOKIES) {
    const file = join(tmpdir(), 'yt-dlp-cookies.txt');
    writeFileSync(file, YT_DLP_COOKIES, { mode: 0o600 });
    return ['--cookies', file];
  }
  return [];
}

/** Argumentos comunes a todas las llamadas a yt-dlp. */
export function baseArgs(): string[] {
  const args = [
    // Una configuración personal de yt-dlp podría cambiar nombres, carpetas o formatos
    '--ignore-config',
    '--no-playlist',
    // YouTube exige un runtime JS; reutilizamos el Node (22 o superior) que ya ejecuta la app
    '--js-runtimes', `node:${process.execPath}`,
    ...cookieArgs(),
  ];
  if (ffmpegPath && existsSync(ffmpegPath)) args.push('--ffmpeg-location', ffmpegPath);
  return args;
}

/** Días desde que se publicó una versión de yt-dlp (son fechas: 2026.12.12). */
export function versionAgeDays(version: string): number | undefined {
  const match = /^(\d{4})\.(\d{1,2})\.(\d{1,2})/.exec(version.trim());
  if (!match) return undefined;
  const [y, m, d] = match.slice(1).map(Number);
  return Math.floor((Date.now() - Date.UTC(y, m - 1, d)) / 86_400_000);
}

// Avisos de que yt-dlp no pudo descifrar el reproductor de YouTube: versión vieja o falta el
// runtime JS. Llegan como WARNING antes de un error final que por sí solo despista.
// Idea tomada de la extensión Video Downloader de Raycast (MIT).
const PLAYER_WARNINGS = /n challenge solving failed|only images are available|(signature|nsig) extraction failed/i;
const NO_FORMATS = /requested format is not available|no video formats found|(signature|nsig) extraction failed/i;

/** Traduce errores de yt-dlp a un mensaje claro para el usuario. */
export function friendlyError(error: unknown): string {
  const output = error instanceof Error ? error.message : String(error);
  // La causa es el último ERROR; los avisos anteriores no deben decidir el mensaje
  const fatal = output.split('\n').filter((l) => l.startsWith('ERROR:')).at(-1);
  const m = fatal ?? output;

  if (/no such option/i.test(output) || (NO_FORMATS.test(m) && PLAYER_WARNINGS.test(output) && !/drm protected/i.test(output)))
    return 'yt-dlp está desactualizado en el servidor. Ejecuta "npm run update-yt-dlp" e inténtalo de nuevo.';
  if (/ENOENT/.test(m)) return 'yt-dlp no está disponible en el servidor.';
  if (/not a bot/i.test(m))
    return /cookies are no longer valid/i.test(output)
      ? 'Las cookies de YouTube del servidor han caducado. Hay que exportarlas de nuevo.'
      : 'YouTube pide verificación a la conexión de este servidor. Suele pasar en servidores en la nube; desde una conexión doméstica funciona.';
  if (/confirm your age|age.restricted/i.test(m)) return 'Este video tiene restricción de edad y no se puede descargar.';
  if (/private video/i.test(m)) return 'Este video es privado.';
  if (/drm protected/i.test(m)) return 'Este video está protegido con DRM y no se puede descargar.';
  if (/HTTP Error 429/i.test(m)) return 'Demasiadas solicitudes. Espera un momento e inténtalo de nuevo.';
  if (/HTTP Error 403/i.test(m)) return 'YouTube denegó el acceso al video. Inténtalo más tarde.';
  if (/time(d )?out/i.test(m)) return 'La operación tardó demasiado. Inténtalo de nuevo.';
  if (/video (is )?(unavailable|not available)|HTTP Error 404/i.test(m)) return 'Video no disponible. Verifica la URL.';
  return fatal ? fatal.replace(/^ERROR:\s*(\[[^\]]+\]\s*)?([\w-]{11}:\s*)?/, '') : 'No se pudo procesar el video.';
}
