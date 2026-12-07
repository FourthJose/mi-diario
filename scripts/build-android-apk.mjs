import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const rootDir = process.cwd();
const androidDir = path.join(rootDir, 'android');
const pkgPath = path.join(rootDir, 'package.json');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));

if (!fs.existsSync(androidDir)) {
  console.error('Error: no existe la carpeta android/. Ejecuta primero "npx cap add android".');
  process.exit(1);
}

const defaultSdk =
  process.platform === 'win32'
    ? path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk')
    : path.join(process.env.HOME || '', 'Android', 'Sdk');

const sdkPath = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || (fs.existsSync(defaultSdk) ? defaultSdk : '');

if (!sdkPath || !fs.existsSync(sdkPath)) {
  console.error(
    [
      'No se encontró Android SDK instalado en este equipo (ANDROID_HOME / ANDROID_SDK_ROOT).',
      'Opciones para generar Mi-Diario.apk:',
      '  1. Sube tus cambios a GitHub y deja que el workflow .github/workflows/build-android-apk.yml compile y publique el APK automáticamente.',
      '  2. O instala Android Studio en este equipo y abre el proyecto con: npm run cap:open'
    ].join('\n')
  );
  process.exit(1);
}

const isWin = process.platform === 'win32';
const gradleCmd = isWin ? 'gradlew.bat' : './gradlew';
const res = spawnSync(gradleCmd, ['assembleDebug'], {
  cwd: androidDir,
  stdio: 'inherit',
  shell: isWin,
  env: {
    ...process.env,
    ANDROID_HOME: sdkPath,
    ANDROID_SDK_ROOT: sdkPath
  }
});

if (res.status !== 0) {
  process.exit(res.status || 1);
}

const builtApk = path.join(
  androidDir,
  'app',
  'build',
  'outputs',
  'apk',
  'debug',
  'app-debug.apk'
);

if (!fs.existsSync(builtApk)) {
  console.error(`No se encontró el APK compilado en ${builtApk}`);
  process.exit(1);
}

const downloadsDir = path.join(rootDir, 'public', 'downloads');
fs.mkdirSync(downloadsDir, { recursive: true });
const outApk = path.join(downloadsDir, 'mi-diario.apk');
fs.copyFileSync(builtApk, outApk);

const releaseMeta = {
  version: pkg.version || '2.2.3',
  apkUrl: '/downloads/mi-diario.apk',
  updatedAt: new Date().toISOString()
};
fs.writeFileSync(
  path.join(downloadsDir, 'android-release.json'),
  JSON.stringify(releaseMeta, null, 2)
);

console.log(`APK generado y copiado a: ${outApk}`);
