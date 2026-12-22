import { NextResponse } from 'next/server';
import { versionAgeDays, ytDlp } from '@/lib/ytdlp';

export const dynamic = 'force-dynamic';

const STALE_DAYS = 30;

// Comprueba que yt-dlp arranca, que no está viejo y que hay un Node válido (sin depender de YouTube).
export async function GET() {
  try {
    const version = (await ytDlp.execPromise(['--version'])).trim();
    const age = versionAgeDays(version);
    const warnings: string[] = [];
    if (age !== undefined && age > STALE_DAYS) {
      warnings.push(`yt-dlp tiene ${age} días: ejecuta "npm run update-yt-dlp".`);
    }
    if (Number(process.versions.node.split('.')[0]) < 22) {
      warnings.push('yt-dlp necesita Node 22 o superior para YouTube.');
    }
    return NextResponse.json({ status: 'healthy', yt_dlp: version, node: process.versions.node, warnings });
  } catch (error) {
    return NextResponse.json(
      { status: 'error', message: error instanceof Error ? error.message : String(error) },
      { status: 503 }
    );
  }
}
