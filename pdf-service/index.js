import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import cors from 'cors';
import express from 'express';
import admin from 'firebase-admin';

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPLATE_PATH = path.join(__dirname, 'template.tex');
const DEFAULT_OWNER_EMAIL = (process.env.OWNER_EMAIL || 'josedavidcuartasyepes@gmail.com')
  .trim()
  .toLowerCase();

if (admin.apps.length === 0) {
  admin.initializeApp();
}

let cachedOwnerUid = (process.env.OWNER_UID || '').trim() || null;

async function resolveOwnerUid() {
  if (cachedOwnerUid) return cachedOwnerUid;

  try {
    const snap = await admin
      .firestore()
      .collection('users')
      .where('role', '==', 'owner')
      .limit(1)
      .get();
    if (!snap.empty) {
      cachedOwnerUid = snap.docs[0].id;
      return cachedOwnerUid;
    }
  } catch {
    // Fallback al correo del propietario en Firebase Auth
  }

  try {
    const ownerUser = await admin.auth().getUserByEmail(DEFAULT_OWNER_EMAIL);
    if (ownerUser?.uid) {
      cachedOwnerUid = ownerUser.uid;
      return cachedOwnerUid;
    }
  } catch {
    // Ignorar si aún no se resuelve por email
  }

  return null;
}

/**
 * Escapa de forma segura los caracteres especiales de LaTeX (\ & % $ # _ { } ~ ^)
 * y normaliza caracteres Unicode problemáticos para XeTeX.
 */
export function escapeLatex(raw) {
  if (raw === null || raw === undefined) return '';
  let text = String(raw);

  // Eliminar caracteres de control invisibles y emojis no-BMP sin glifo en Liberation Sans
  text = text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '');
  text = text.replace(/[\u{10000}-\u{10FFFF}]/gu, '');

  const replacements = {
    '\\': '\\textbackslash{}',
    '&': '\\&',
    '%': '\\%',
    '$': '\\$',
    '#': '\\#',
    _: '\\_',
    '{': '\\{',
    '}': '\\}',
    '~': '\\textasciitilde{}',
    '^': '\\textasciicircum{}'
  };

  return text.replace(/[\\&%$#_{}~^]/g, (ch) => replacements[ch] || ch);
}

function decodeHtmlEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    });
}

function convertInlineHtmlToLatex(fragment) {
  let out = String(fragment || '');
  const tokens = [];
  const stash = (latex) => {
    const marker = `@@LATEX_TOKEN_${tokens.length}@@`;
    tokens.push(latex);
    return marker;
  };

  out = out.replace(/<br\s*\/?>/gi, () => stash('\\\\\n'));
  out = out.replace(/<(strong|b)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, inner) =>
    stash(`\\textbf{${convertInlineHtmlToLatex(inner)}}`)
  );
  out = out.replace(/<(em|i)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, inner) =>
    stash(`\\textit{${convertInlineHtmlToLatex(inner)}}`)
  );
  out = out.replace(/<(u)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, inner) =>
    stash(`\\underline{${convertInlineHtmlToLatex(inner)}}`)
  );
  out = out.replace(/<(s|strike|del)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, _tag, inner) =>
    stash(convertInlineHtmlToLatex(inner))
  );
  out = out.replace(/<code\b[^>]*>([\s\S]*?)<\/code>/gi, (_, inner) =>
    stash(`\\texttt{${escapeLatex(decodeHtmlEntities(inner.replace(/<[^>]+>/g, '')))}}`)
  );

  // Cualquier etiqueta restante se elimina antes de escapar el texto plano
  out = out.replace(/<[^>]+>/g, '');
  out = escapeLatex(decodeHtmlEntities(out));

  return out.replace(/@@LATEX_TOKEN_(\d+)@@/g, (_, idx) => tokens[Number(idx)] || '');
}

/**
 * Convierte HTML rico de TipTap (<p>, listas, citas, encabezados) a LaTeX seguro.
 */
export function htmlToLatex(html) {
  const raw = String(html || '').trim();
  if (!raw) return '';

  const tokens = [];
  const stashBlock = (latex) => {
    const marker = `\n@@BLOCK_TOKEN_${tokens.length}@@\n`;
    tokens.push(latex);
    return marker;
  };

  let working = raw;

  working = working.replace(/<hr\s*\/?>/gi, () => stashBlock('\\twRule\n'));

  working = working.replace(/<h[1-3]\b[^>]*>([\s\S]*?)<\/h[1-3]>/gi, (_, inner) =>
    stashBlock(`\\par\\vspace{4pt}{\\bfseries\\color{twTitle}${convertInlineHtmlToLatex(inner)}}\\par`)
  );

  working = working.replace(/<blockquote\b[^>]*>([\s\S]*?)<\/blockquote>/gi, (_, inner) => {
    const cleanInner = inner.replace(/<\/?p\b[^>]*>/gi, ' ').trim();
    return stashBlock(`\\twQuote{${convertInlineHtmlToLatex(cleanInner)}}\n`);
  });

  working = working.replace(/<(ul|ol)\b[^>]*>([\s\S]*?)<\/\1>/gi, (_, listTag, listBody) => {
    const env = listTag.toLowerCase() === 'ol' ? 'enumerate' : 'itemize';
    const items = [];
    listBody.replace(/<li\b[^>]*>([\s\S]*?)<\/li>/gi, (__, liInner) => {
      const cleaned = liInner.replace(/<\/?p\b[^>]*>/gi, ' ').trim();
      const text = convertInlineHtmlToLatex(cleaned);
      if (text.trim()) {
        items.push(`\\item ${text}`);
      }
      return '';
    });
    if (items.length === 0) return '';
    return stashBlock(`\\begin{${env}}\n${items.join('\n')}\n\\end{${env}}\n`);
  });

  working = working.replace(/<p\b[^>]*>([\s\S]*?)<\/p>/gi, (_, inner) => {
    const text = convertInlineHtmlToLatex(inner).trim();
    return text ? stashBlock(`${text}\\par\n`) : '\n';
  });

  const leftover = convertInlineHtmlToLatex(working).trim();
  const combined = `${leftover}`.replace(/@@BLOCK_TOKEN_(\d+)@@/g, (_, idx) => tokens[Number(idx)] || '');
  return combined.replace(/\n{3,}/g, '\n\n').trim();
}

function buildCoverLatex(payload) {
  const title = escapeLatex(payload?.title || 'Mi diario');
  const subtitle = escapeLatex(payload?.subtitle || 'Exportación completa del diario personal');
  const ownerName = escapeLatex(payload?.ownerName || payload?.username || 'Propietario');
  const exportedAt = escapeLatex(payload?.exportedAtLabel || new Date().toLocaleDateString('es-ES'));
  const summaryLines = Array.isArray(payload?.summary) ? payload.summary : [];

  const summaryRows = summaryLines
    .map(
      (item) =>
        `\\textbf{\\color{twTitle}${escapeLatex(item.label || '')}} & \\color{twBlueDeep}\\textbf{${escapeLatex(
          String(item.value ?? '')
        )}} \\\\`
    )
    .join('\n');

  return `
\\thispagestyle{cover}
\\begin{tcolorbox}[
  enhanced,
  colback=twTopbar,
  colframe=black,
  boxrule=0.8pt,
  arc=4pt,
  left=14pt,right=14pt,top=14pt,bottom=14pt
]
  {\\color{twBlueBright}\\small\\bfseries MI DIARIO PERSONAL · ARCHIVO COMPLETO}
  \\par\\vspace{6pt}
  {\\color{white}\\Huge\\bfseries ${title}}
  \\par\\vspace{4pt}
  {\\color{twSky}\\large ${subtitle}}
\\end{tcolorbox}

\\vspace{10mm}

\\begin{tcolorbox}[
  enhanced,
  colback=twSubbarBg,
  colframe=twCardBorder,
  boxrule=0.8pt,
  arc=4pt,
  left=14pt,right=14pt,top=12pt,bottom=12pt
]
  \\textbf{\\color{twTitle}Autor:} ${ownerName} \\par
  \\textbf{\\color{twTitle}Fecha de exportación:} ${exportedAt}
  ${
    summaryRows
      ? `\\twRule
         \\begin{tabularx}{\\linewidth}{@{}Xr@{}}
         ${summaryRows}
         \\end{tabularx}`
      : ''
  }
\\end{tcolorbox}

\\vfill
\\begin{center}
  \\footnotesize\\color{twMuted}
  Documento generado con LaTeX + Tectonic · Estética Twitter 2010
\\end{center}
\\newpage
`;
}

function buildSectionsLatex(sections = []) {
  if (!Array.isArray(sections) || sections.length === 0) {
    return '\\twSectionHeader{Diario vacío}{No hay registros para exportar.}{0 entradas}\n';
  }

  return sections
    .map((sec) => {
      const secTitle = escapeLatex(sec?.title || 'Sección');
      const secDesc = escapeLatex(sec?.description || '');
      const entries = Array.isArray(sec?.entries) ? sec.entries : [];
      const countBadge = `${entries.length} ${entries.length === 1 ? 'registro' : 'registros'}`;

      const header = `\\twSectionHeader{${secTitle}}{${secDesc}}{${escapeLatex(countBadge)}}`;
      if (entries.length === 0) {
        return `${header}\n{\\small\\itshape\\color{twMuted}Sin registros en esta sección.}\\par\\vspace{6pt}\n`;
      }

      const cards = entries
        .map((entry) => {
          const entryTitle = escapeLatex(entry?.title || 'Entrada');
          const entryMeta = escapeLatex(entry?.meta || '');
          const bodyLatex = entry?.html
            ? htmlToLatex(entry.html)
            : escapeLatex(entry?.body || '').replace(/\n+/g, '\\par\n');

          const extraLines = Array.isArray(entry?.details)
            ? entry.details
                .filter((d) => d && (d.label || d.value))
                .map(
                  (d) =>
                    `\\textbf{\\color{twMuted}${escapeLatex(d.label || '')}:} ${escapeLatex(
                      d.value || ''
                    )}`
                )
                .join(' \\par ')
            : '';

          const fullBody = [extraLines, bodyLatex].filter(Boolean).join('\n\\twRule\n');
          return `\\begin{twCard}{${entryTitle}}{${entryMeta}}\n${
            fullBody || '{\\footnotesize\\color{twMuted}Sin contenido adicional.}'
          }\n\\end{twCard}`;
        })
        .join('\n');

      return `${header}\n${cards}\n`;
    })
    .join('\n\\vspace{4mm}\n');
}

const app = express();
app.use(cors({ origin: true }));
app.use(express.json({ limit: '15mb' }));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'tectonic-pdf' });
});

app.post('/export-pdf', async (req, res) => {
  const authHeader = String(req.headers.authorization || '');
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return res.status(401).json({ error: 'Token Bearer requerido.' });
  }

  let decoded;
  try {
    decoded = await admin.auth().verifyIdToken(token);
  } catch (err) {
    return res.status(401).json({ error: 'Token inválido o expirado.' });
  }

  const ownerUid = await resolveOwnerUid();
  if (!ownerUid || decoded.uid !== ownerUid) {
    return res.status(403).json({ error: 'Solo el propietario del diario puede exportar a PDF.' });
  }

  const payload = req.body || {};
  let tmpDir = '';

  try {
    const template = await fs.readFile(TEMPLATE_PATH, 'utf8');
    const coverLatex = buildCoverLatex(payload);
    const bodyLatex = buildSectionsLatex(payload.sections);
    const finalTex = template.replace('%%CONTENIDO_DIARIO%%', `${coverLatex}\n${bodyLatex}`);

    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'mi-diario-pdf-'));
    const texPath = path.join(tmpDir, 'diario.tex');
    const pdfPath = path.join(tmpDir, 'diario.pdf');

    await fs.writeFile(texPath, finalTex, 'utf8');
    await execFileAsync('tectonic', ['--outdir', tmpDir, texPath], {
      timeout: 120000,
      maxBuffer: 20 * 1024 * 1024
    });

    const pdfBuffer = await fs.readFile(pdfPath);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'attachment; filename="mi-diario.pdf"');
    res.setHeader('Cache-Control', 'no-store');
    return res.status(200).send(pdfBuffer);
  } catch (err) {
    console.error('Error compilando PDF con Tectonic:', err?.stderr || err?.message || err);
    return res.status(500).json({
      error: 'No se pudo compilar el PDF del diario.',
      details: err?.message || 'Error interno en Tectonic'
    });
  } finally {
    if (tmpDir) {
      await fs.rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
  }
});

const port = Number(process.env.PORT) || 8080;
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  app.listen(port, () => {
    console.log(`tectonic-pdf escuchando en el puerto ${port}`);
  });
}
