import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const ROOT_DIR = path.resolve(import.meta.dirname, '..');
const SOURCE_LOGO = path.join(ROOT_DIR, 'public', 'logo_masc.png');
const RES_DIR = path.join(ROOT_DIR, 'android', 'app', 'src', 'main', 'res');

const GRADIENT_TOP = '#FFDE00';
const GRADIENT_BOTTOM = '#D48700';

const FOREGROUND_DENSITIES = [
  { dir: 'mipmap-mdpi', size: 108 },
  { dir: 'mipmap-hdpi', size: 162 },
  { dir: 'mipmap-xhdpi', size: 216 },
  { dir: 'mipmap-xxhdpi', size: 324 },
  { dir: 'mipmap-xxxhdpi', size: 432 }
];

const LEGACY_DENSITIES = [
  { dir: 'mipmap-mdpi', size: 48 },
  { dir: 'mipmap-hdpi', size: 72 },
  { dir: 'mipmap-xhdpi', size: 96 },
  { dir: 'mipmap-xxhdpi', size: 144 },
  { dir: 'mipmap-xxxhdpi', size: 192 }
];

function createGradientSvg(size, rounded = false) {
  const r = size / 2;
  const clipDef = rounded
    ? `<defs><clipPath id="clip"><circle cx="${r}" cy="${r}" r="${r}" /></clipPath>`
    : '<defs>';
  const rectClip = rounded ? ' clip-path="url(#clip)"' : '';

  return Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
      ${clipDef}
        <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${GRADIENT_TOP}" />
          <stop offset="100%" stop-color="${GRADIENT_BOTTOM}" />
        </linearGradient>
      </defs>
      <rect width="${size}" height="${size}" fill="url(#bg)"${rectClip} />
    </svg>`
  );
}

async function generateIcons() {
  await fs.access(SOURCE_LOGO);

  // 1. Capas foreground adaptativas (fondo transparente con zona segura 72/108)
  for (const { dir, size } of FOREGROUND_DENSITIES) {
    const outDir = path.join(RES_DIR, dir);
    await fs.mkdir(outDir, { recursive: true });

    const safeSize = Math.round(size * (72 / 108));
    const offset = Math.round((size - safeSize) / 2);

    const fgLayer = await sharp(SOURCE_LOGO)
      .resize(safeSize, safeSize, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      })
      .png()
      .toBuffer();

    await sharp({
      create: {
        width: size,
        height: size,
        channels: 4,
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      }
    })
      .composite([{ input: fgLayer, left: offset, top: offset }])
      .png()
      .toFile(path.join(outDir, 'ic_launcher_foreground.png'));
  }

  // 2. Iconos legados (cuadrado completo y circular) para Android < 8.0
  for (const { dir, size } of LEGACY_DENSITIES) {
    const outDir = path.join(RES_DIR, dir);
    await fs.mkdir(outDir, { recursive: true });

    const logoLayer = await sharp(SOURCE_LOGO)
      .resize(size, size, {
        fit: 'contain',
        background: { r: 0, g: 0, b: 0, alpha: 0 }
      })
      .png()
      .toBuffer();

    await sharp(createGradientSvg(size, false))
      .composite([{ input: logoLayer, left: 0, top: 0 }])
      .png()
      .toFile(path.join(outDir, 'ic_launcher.png'));

    await sharp(createGradientSvg(size, true))
      .composite([{ input: logoLayer, left: 0, top: 0 }])
      .png()
      .toFile(path.join(outDir, 'ic_launcher_round.png'));
  }

  console.log('Android launcher icons generated successfully.');
}

generateIcons().catch((err) => {
  console.error(err);
  process.exit(1);
});
