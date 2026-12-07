import { createHash, randomUUID } from 'node:crypto';
import sharp from 'sharp';
import type { Prisma } from '@prisma/client';

export async function writePuzzleTiles(tx: Prisma.TransactionClient, puzzleId: string, original: Uint8Array, rows = 8, columns = 10) {
  const tileWidth = 256;
  const tileHeight = 256;
  const normalized = await sharp(Buffer.from(original), { limitInputPixels: 4096 * 4096 }).rotate().resize(columns * tileWidth, rows * tileHeight, { fit: 'cover', position: 'centre' }).png().toBuffer();
  const tiles = await Promise.all(Array.from({ length: rows * columns }, async (_, tileIndex) => {
    const left = (tileIndex % columns) * tileWidth;
    const top = Math.floor(tileIndex / columns) * tileHeight;
    const bytes = await sharp(normalized).extract({ left, top, width: tileWidth, height: tileHeight }).webp({ quality: 82, effort: 4 }).toBuffer();
    return { id: randomUUID(), puzzleId, tileIndex, mimeType: 'image/webp', bytes: new Uint8Array(bytes), sha256: createHash('sha256').update(bytes).digest('hex') };
  }));
  await tx.dailyPuzzleTile.deleteMany({ where: { puzzleId } });
  await tx.dailyPuzzleTile.createMany({ data: tiles });
  return tiles.length;
}
