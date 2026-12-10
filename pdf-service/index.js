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
 * Escapa de forma segura los caracteres especiales de LaTeX (\ & % $ # _ { } ~ ^ " ' `)
 * preservando las comillas literales y normalizando caracteres Unicode problemáticos para XeTeX.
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
    '^': '\\textasciicircum{}',
    '"': '\\textquotedbl{}',
    "'": '\\textquotesingle{}',
    '`': '\\textasciigrave{}'
  };

  return text.replace(/[\\&%$#_{}~^"'`]/g, (ch) => replacements[ch] || ch);
}

const NAMED_HTML_ENTITIES = {
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  aacute: 'á',
  eacute: 'é',
  iacute: 'í',
  oacute: 'ó',
  uacute: 'ú',
  ntilde: 'ñ',
  uuml: 'ü',
  Aacute: 'Á',
  Eacute: 'É',
  Iacute: 'Í',
  Oacute: 'Ó',
  Uacute: 'Ú',
  Ntilde: 'Ñ',
  Uuml: 'Ü',
  iquest: '¿',
  iexcl: '¡',
  ldquo: '“',
  rdquo: '”',
  lsquo: '‘',
  rsquo: '’',
  laquo: '«',
  raquo: '»',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  bull: '•',
  middot: '·'
};

function decodeHtmlEntities(str) {
  return String(str || '').replace(/&(#x[0-9a-f]+|#\d+|[a-z0-9]+);/gi, (full, entity) => {
    const lower = entity.toLowerCase();
    if (lower.startsWith('#x')) {
      const code = Number.parseInt(lower.slice(2), 16);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    }
    if (lower.startsWith('#')) {
      const code = Number.parseInt(lower.slice(1), 10);
      return Number.isFinite(code) && code > 0 ? String.fromCodePoint(code) : '';
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, entity)) {
      return NAMED_HTML_ENTITIES[entity];
    }
    if (Object.prototype.hasOwnProperty.call(NAMED_HTML_ENTITIES, lower)) {
      return NAMED_HTML_ENTITIES[lower];
    }
    return full;
  });
}

const VOID_HTML_TAGS = new Set([
  'br',
  'hr',
  'img',
  'input',
  'meta',
  'link',
  'wbr',
  'col',
  'source',
  'track',
  'embed',
  'param',
  'area',
  'base'
]);

const BLOCK_HTML_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'ul',
  'ol',
  'li',
  'pre',
  'hr',
  'section',
  'article'
]);

function parseTagAttributes(attrRaw) {
  const attrs = {};
  const attrRegex = /([a-zA-Z_:][\w:.-]*)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match;
  while ((match = attrRegex.exec(attrRaw)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

/**
 * Parser HTML puro (sin marcadores/tokens temporales) para construir un árbol DOM ligero.
 */
function parseHtml(html) {
  const cleaned = String(html || '').replace(/<!--[\s\S]*?-->/g, '');
  const root = { type: 'element', tag: 'root', attrs: {}, children: [] };
  const stack = [root];

  const tagRegex = /<(\/?)\s*([a-zA-Z][a-zA-Z0-9:-]*)([^<>]*?)(\/?)>/g;
  let lastIndex = 0;
  let match;

  while ((match = tagRegex.exec(cleaned)) !== null) {
    if (match.index > lastIndex) {
      const textChunk = decodeHtmlEntities(cleaned.slice(lastIndex, match.index));
      if (textChunk) {
        stack[stack.length - 1].children.push({ type: 'text', value: textChunk });
      }
    }

    const isClose = match[1] === '/';
    const tag = match[2].toLowerCase();
    const attrRaw = match[3] || '';
    const isSelfClosing = match[4] === '/' || VOID_HTML_TAGS.has(tag);

    if (isClose) {
      for (let idx = stack.length - 1; idx >= 1; idx--) {
        if (stack[idx].tag === tag) {
          stack.length = idx;
          break;
        }
      }
    } else {
      const node = {
        type: 'element',
        tag,
        attrs: parseTagAttributes(attrRaw),
        children: []
      };
      stack[stack.length - 1].children.push(node);
      if (!isSelfClosing) {
        stack.push(node);
      }
    }

    lastIndex = tagRegex.lastIndex;
  }

  if (lastIndex < cleaned.length) {
    const tailText = decodeHtmlEntities(cleaned.slice(lastIndex));
    if (tailText) {
      stack[stack.length - 1].children.push({ type: 'text', value: tailText });
    }
  }

  return root.children;
}

function getTextAlign(attrs) {
  const style = String(attrs?.style || '').toLowerCase();
  const match = /text-align\s*:\s*(left|center|right|justify)/.exec(style);
  return match ? match[1] : '';
}

function wrapAlignment(latexBody, align) {
  if (!latexBody) return '';
  if (align === 'center') return `{\\centering ${latexBody}\\par}\n`;
  if (align === 'right') return `{\\raggedleft ${latexBody}\\par}\n`;
  if (align === 'left') return `{\\raggedright ${latexBody}\\par}\n`;
  return `${latexBody}\\par\n`;
}

function sanitizeHrefForLatex(rawHref) {
  const href = String(rawHref || '').trim();
  if (!/^(https?:\/\/|mailto:)/i.test(href)) return '';
  return href.replace(/[\\{}%#]/g, (ch) => {
    if (ch === '\\') return '';
    if (ch === '%') return '\\%';
    if (ch === '#') return '\\#';
    if (ch === '{') return '\\{';
    if (ch === '}') return '\\}';
    return ch;
  });
}

function extractRawText(nodes = []) {
  let out = '';
  for (const node of nodes) {
    if (!node) continue;
    if (node.type === 'text') {
      out += node.value;
    } else if (node.type === 'element') {
      if (node.tag === 'br') {
        out += '\n';
      } else {
        out += extractRawText(node.children || []);
        if (node.tag === 'p' || node.tag === 'div') {
          out += '\n';
        }
      }
    }
  }
  return out;
}

function renderInlineFragment(node) {
  if (!node) return '';
  if (node.type === 'text') {
    const collapsed = node.value.replace(/\s+/g, ' ');
    return escapeLatex(collapsed);
  }
  if (node.type !== 'element') return '';

  const tag = node.tag;
  if (tag === 'br') return '\n';

  if (tag === 'code') {
    const codeText = extractRawText(node.children || []).replace(/\s+/g, ' ').trim();
    return codeText ? `\\twInlineCode{${escapeLatex(codeText)}}` : '';
  }

  const inner = renderInlineSequence(node.children || [], { trimEnds: false });
  return wrapInlineTag(tag, node.attrs, inner);
}

/**
 * Convierte una secuencia de nodos en línea dividiendo de forma segura los <br>
 * para evitar errores de LaTeX ("There's no line here to end").
 */
function renderInlineSequence(nodes = [], { trimEnds = true } = {}) {
  const segments = [''];

  const appendNode = (node) => {
    if (!node) return;
    if (node.type === 'element' && node.tag === 'br') {
      segments.push('');
      return;
    }
    if (node.type === 'element' && !BLOCK_HTML_TAGS.has(node.tag) && node.tag !== 'code' && node.tag !== 'a') {
      // Si un wrapper inline (span, strong, em...) contiene <br>, dividir si está a nivel raíz o renderizar limpio
      const hasBrChild = (node.children || []).some((ch) => ch.type === 'element' && ch.tag === 'br');
      if (hasBrChild) {
        const innerLines = renderInlineSequence(node.children || [], { trimEnds: true });
        if (innerLines) segments[segments.length - 1] += wrapInlineTag(node.tag, node.attrs, innerLines);
        return;
      }
    }
    segments[segments.length - 1] += renderInlineFragment(node);
  };

  for (const node of nodes) {
    appendNode(node);
  }

  if (segments.length === 1) {
    const single = segments[0];
    return trimEnds ? single.trim() : single;
  }

  // Limpiar líneas vacías en extremos para no emitir \newline huérfanos
  const cleanedSegs = segments.map((s) => s.trim());
  while (cleanedSegs.length > 0 && !cleanedSegs[0]) cleanedSegs.shift();
  while (cleanedSegs.length > 0 && !cleanedSegs[cleanedSegs.length - 1]) cleanedSegs.pop();

  if (cleanedSegs.length === 0) return '';

  let out = '';
  for (let i = 0; i < cleanedSegs.length; i++) {
    const seg = cleanedSegs[i];
    if (!seg) {
      if (out && !out.endsWith('\\par\n')) {
        out += '\\par\n';
      }
      continue;
    }
    if (!out) {
      out = seg;
    } else if (out.endsWith('\\par\n')) {
      out += seg;
    } else {
      out += `\\newline ${seg}`;
    }
  }
  return out;
}

function wrapInlineTag(tag, attrs, inner) {
  if (!inner) return '';
  const singleParaInner = inner.replace(/\\par\s*/g, '\\newline ').trim();
  const horizontalInner = singleParaInner.replace(/\\newline\s*/g, ' ').trim();
  if (tag === 'strong' || tag === 'b') return `\\textbf{${singleParaInner}}`;
  if (tag === 'em' || tag === 'i') return `\\textit{${singleParaInner}}`;
  if (tag === 'u') return `\\uline{${horizontalInner}}`;
  if (tag === 's' || tag === 'strike' || tag === 'del') return `\\sout{${horizontalInner}}`;
  if (tag === 'a') {
    const safeUrl = sanitizeHrefForLatex(attrs?.href);
    return safeUrl ? `\\href{${safeUrl}}{\\textcolor{twBlue}{\\uline{${horizontalInner}}}}` : inner;
  }
  return inner;
}

function renderListNode(listNode) {
  const env = listNode.tag === 'ol' ? 'enumerate' : 'itemize';
  const items = [];
  for (const child of listNode.children || []) {
    if (child.type !== 'element' || child.tag !== 'li') continue;
    const itemLatex = renderBlockSequence(child.children || [], { insideListItem: true }).trim();
    if (itemLatex) {
      items.push(`\\item\\relax ${itemLatex}`);
    }
  }
  if (items.length === 0) return '';
  return `\\begin{${env}}\n${items.join('\n')}\n\\end{${env}}\n`;
}

function renderPreNode(preNode) {
  const rawCode = extractRawText(preNode.children || []).replace(/\r\n?/g, '\n');
  const trimmedLines = rawCode.split('\n');
  while (trimmedLines.length > 0 && !trimmedLines[0].trim()) trimmedLines.shift();
  while (trimmedLines.length > 0 && !trimmedLines[trimmedLines.length - 1].trim()) {
    trimmedLines.pop();
  }
  if (trimmedLines.length === 0) return '';

  const formattedLines = trimmedLines.map((line) => {
    const leadingSpaces = (/^[ ]+/.exec(line)?.[0] || '').length;
    const indent = leadingSpaces > 0 ? `\\hspace*{${(leadingSpaces * 0.48).toFixed(2)}em}` : '';
    const escapedRest = escapeLatex(line.slice(leadingSpaces));
    return escapedRest || indent ? `${indent}${escapedRest}\\par` : '\\vspace{4pt}';
  });

  return `\\twCodeBlock{${formattedLines.join('\n')}}\n`;
}

function renderBlockSequence(nodes = [], { insideListItem = false } = {}) {
  const parts = [];
  let inlineBuf = [];

  const flushInline = () => {
    if (inlineBuf.length === 0) return;
    const inlineLatex = renderInlineSequence(inlineBuf, { trimEnds: true });
    inlineBuf = [];
    if (inlineLatex) {
      parts.push(insideListItem ? inlineLatex : `${inlineLatex}\\par\n`);
    }
  };

  for (const node of nodes) {
    if (!node) continue;
    if (node.type === 'text' || (node.type === 'element' && !BLOCK_HTML_TAGS.has(node.tag))) {
      inlineBuf.push(node);
      continue;
    }

    flushInline();
    const tag = node.tag;

    if (tag === 'hr') {
      parts.push('\\twRule\n');
    } else if (tag === 'h1' || tag === 'h2' || tag === 'h3' || tag === 'h4' || tag === 'h5' || tag === 'h6') {
      const headingText = renderBlockSequence(node.children || [], { insideListItem: true }).trim();
      if (headingText) {
        const sizeCmd = tag === 'h1' ? '\\large' : tag === 'h2' ? '\\normalsize' : '\\small';
        const align = getTextAlign(node.attrs);
        const styled = `\\par\\vspace{3pt}{${sizeCmd}\\bfseries\\color{twTitle}${headingText}}`;
        parts.push(wrapAlignment(styled, align));
      }
    } else if (tag === 'p' || tag === 'div' || tag === 'section' || tag === 'article') {
      const hasBlockChildren = (node.children || []).some(
        (ch) => ch.type === 'element' && BLOCK_HTML_TAGS.has(ch.tag)
      );
      if (hasBlockChildren) {
        const nested = renderBlockSequence(node.children || [], { insideListItem });
        if (nested) parts.push(nested);
      } else {
        const text = renderInlineSequence(node.children || [], { trimEnds: true });
        if (text) {
          if (insideListItem) {
            parts.push(text);
          } else {
            parts.push(wrapAlignment(text, getTextAlign(node.attrs)));
          }
        }
      }
    } else if (tag === 'blockquote') {
      const quoteBody = renderBlockSequence(node.children || [], { insideListItem: false }).trim();
      if (quoteBody) {
        const cleanQuote = quoteBody.replace(/(\\par\s*)+$/, '').trim();
        if (cleanQuote) {
          parts.push(`\\twQuote{${cleanQuote}}\n`);
        }
      }
    } else if (tag === 'ul' || tag === 'ol') {
      const listLatex = renderListNode(node);
      if (listLatex) parts.push(listLatex);
    } else if (tag === 'pre') {
      const preLatex = renderPreNode(node);
      if (preLatex) parts.push(preLatex);
    }
  }

  flushInline();
  return parts.join(insideListItem ? '\\par\n' : '');
}

function looksLikeHtml(str) {
  return /<\/?(?:p|br|div|strong|b|em|i|u|s|strike|del|ul|ol|li|blockquote|h[1-6]|hr|code|pre|span|a)\b[^>]*>/i.test(
    String(str || '')
  );
}

function formatPlainTextToLatex(text) {
  const raw = String(text || '').replace(/\r\n?/g, '\n').trim();
  if (!raw) return '';
  return raw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => `${escapeLatex(line)}\\par`)
    .join('\n');
}

function stripHtmlForMetrics(raw) {
  return decodeHtmlEntities(String(raw || '').replace(/<[^>]+>/g, ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Convierte HTML rico de TipTap (<p>, listas, citas, encabezados, enlaces, código)
 * directamente a LaTeX seguro mediante árbol DOM, sin tokens intermedios.
 */
export function htmlToLatex(html) {
  const raw = String(html || '').trim();
  if (!raw) return '';
  const nodes = parseHtml(raw);
  const rendered = renderBlockSequence(nodes, { insideListItem: false }).trim();
  return rendered.replace(/(\\par\s*)+$/, '\\par').trim();
}

export function buildCoverLatex(payload) {
  const title = escapeLatex(payload?.title || 'Mi diario');
  const subtitle = escapeLatex(payload?.subtitle || 'Exportación completa del diario personal');
  const ownerName = escapeLatex(payload?.ownerName || payload?.username || 'Propietario');
  const exportedAt = escapeLatex(payload?.exportedAtLabel || new Date().toLocaleDateString('es-ES'));
  const summaryLines = Array.isArray(payload?.summary) ? payload.summary : [];

  const summaryRows = summaryLines
    .map(
      (item) =>
        `\\textbf{\\color{twTitle}${escapeLatex(item.label || '')}} & ` +
        `\\twPill{${escapeLatex(String(item.value ?? ''))}} \\\\`
    )
    .join('\n');

  return `
\\thispagestyle{cover}
\\twCoverBackdrop
\\vspace*{12mm}

\\begin{tcolorbox}[
  enhanced,
  colback=white!65!twSky,
  colframe=twSkyBorder,
  boxrule=0.8pt,
  arc=6pt,
  left=8pt,right=8pt,top=8pt,bottom=8pt,
  shadow={0pt}{-2pt}{0pt}{twSkyDark}
]
  \\begin{tcolorbox}[
    enhanced,
    colback=white,
    colframe=twCardBorder,
    boxrule=0.8pt,
    arc=4pt,
    left=14pt,right=14pt,top=14pt,bottom=14pt,
    title style={top color=twTopbarTop, bottom color=twTopbarBot},
    titlerule=1.5pt,
    titlerule style={twBlueBright},
    toptitle=9pt,bottomtitle=9pt,lefttitle=14pt,righttitle=14pt,
    title={%
      {\\color{twBlueBright}\\small\\bfseries MI DIARIO PERSONAL · ARCHIVO COMPLETO}%
      \\par\\vspace{4pt}%
      {\\color{white}\\Huge\\bfseries ${title}}%
      \\par\\vspace{3pt}%
      {\\color{twSky}\\normalsize ${subtitle}}%
    }
  ]
    \\twMetaBar{%
      \\textbf{\\color{twTitle}Autor:} {\\color{twBlueDeep}\\textbf{${ownerName}}}%
      \\hfill%
      \\textbf{\\color{twTitle}Exportado:} {\\color{twMuted}${exportedAt}}%
    }
    ${
      summaryRows
        ? `\\vspace{4pt}
           {\\small\\bfseries\\color{twMuted}RESUMEN DEL ARCHIVO}
           \\par\\vspace{4pt}
           \\begin{tabularx}{\\linewidth}{@{}Xr@{}}
           ${summaryRows}
           \\end{tabularx}`
        : ''
    }
  \\end{tcolorbox}
\\end{tcolorbox}

\\vfill
\\begin{center}
  \\begin{tcolorbox}[
    enhanced,
    width=0.72\\linewidth,
    colback=twPanelBg,
    colframe=twCardBorder,
    boxrule=0.6pt,
    arc=4pt,
    left=10pt,right=10pt,top=6pt,bottom=6pt,
    halign=center
  ]
    \\footnotesize\\color{twBlueDeep}\\bfseries
    Edición impresa del diario
    \\par\\vspace{1pt}
    \\normalfont\\color{twMuted}
    Compilado con LaTeX + Tectonic
  \\end{tcolorbox}
\\end{center}
\\clearpage
`;
}

export function buildSectionsLatex(sections = []) {
  if (!Array.isArray(sections) || sections.length === 0) {
    return '\\twSectionHeader{Diario vacío}{No hay registros para exportar.}{0 registros}\n';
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

          let bodyLatex = '';
          let rawMetricSource = '';
          if (entry?.html && String(entry.html).trim()) {
            bodyLatex = htmlToLatex(entry.html);
            rawMetricSource = stripHtmlForMetrics(entry.html);
          } else if (looksLikeHtml(entry?.body)) {
            bodyLatex = htmlToLatex(entry.body);
            rawMetricSource = stripHtmlForMetrics(entry.body);
          } else {
            bodyLatex = formatPlainTextToLatex(entry?.body);
            rawMetricSource = String(entry?.body || '').trim();
          }

          const extraLines = Array.isArray(entry?.details)
            ? entry.details
                .filter((d) => d && (d.label || d.value))
                .map(
                  (d) =>
                    `\\textbf{\\color{twBlueDeep}${escapeLatex(d.label || '')}:} ${escapeLatex(
                      d.value || ''
                    )}`
                )
                .join(' \\hspace{10pt}·\\hspace{10pt} ')
            : '';

          const metaBox = extraLines ? `\\twMetaBar{${extraLines}}` : '';
          const ratingBar = Number.isFinite(Number(entry?.ratingValue))
            ? `\\twRatingBar{${Number(entry.ratingValue)}}{10}`
            : '';

          const fullBody = [metaBox, ratingBar, bodyLatex].filter(Boolean).join('\n');

          const lineEstimate =
            (rawMetricSource.match(/\n/g) || []).length +
            (bodyLatex.match(/\\par|\\item/g) || []).length;
          const isVeryLong = rawMetricSource.length > 1500 || lineEstimate > 26;
          const cardEnv = isVeryLong ? 'twCardLong' : 'twCard';
          const prefixNeed = isVeryLong ? '\\Needspace{45mm}\n' : '';

          return `${prefixNeed}\\begin{${cardEnv}}{${entryTitle}}{${entryMeta}}\n${
            fullBody || '{\\footnotesize\\color{twMuted}Sin contenido adicional.}'
          }\n\\end{${cardEnv}}`;
        })
        .join('\n');

      return `${header}\n${cards}\n`;
    })
    .join('\n\\clearpage\n');
}

export async function canDecodedUserExportPdf(decoded, firestoreDb = admin.firestore()) {
  if (!decoded || !decoded.uid) return false;
  if (
    decoded.email &&
    decoded.email_verified === true &&
    decoded.email.trim().toLowerCase() === DEFAULT_OWNER_EMAIL
  ) {
    return true;
  }
  if (cachedOwnerUid && decoded.uid === cachedOwnerUid) {
    return true;
  }

  try {
    const snap = await firestoreDb.collection('users').doc(decoded.uid).get();
    if (snap.exists) {
      const userData = snap.data() || {};
      if (userData.role === 'owner') {
        cachedOwnerUid = decoded.uid;
        return true;
      }
      if (userData.approved === true && userData.canExportPdf === true) {
        return true;
      }
      return false;
    }
  } catch {
    // Fallback al propietario resuelto si hay error transitorio consultando el perfil
  }

  const ownerUid = await resolveOwnerUid();
  return Boolean(ownerUid && decoded.uid === ownerUid);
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

  const allowed = await canDecodedUserExportPdf(decoded);
  if (!allowed) {
    return res.status(403).json({ error: 'No tienes permiso para exportar el diario a PDF.' });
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
