import { Capacitor, registerPlugin } from '@capacitor/core';
import { Directory, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { auth } from './firebase';
import { fetchDiaryForPdfExport } from './storage';
import { formatMonthLong, getGoalStatus } from './dates';
import {
  formatEventRecurrenceSummary,
  formatEventTimeLabel,
  formatFullDateSpanish,
  formatMinutesTo12h,
  formatScheduleRangeLabel,
  getScheduleFreePeriods,
  getScheduleOperatingConfig,
  getTodayIso,
  WEEKDAY_LABELS_LONG
} from './agenda';

const MediaExport = registerPlugin('MediaExport');

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No se pudo convertir el PDF a Base64.'));
    reader.onloadend = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.readAsDataURL(blob);
  });
}

function triggerWebBlobDownload(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 2500);
}

/**
 * Organiza toda la estructura del diario en secciones y entradas ordenadas
 * listas para compilarse en el microservicio LaTeX + Tectonic.
 */
export function buildDiaryPdfPayload(diaryData = {}, profile = null) {
  const thoughts = [...(diaryData.dailyThoughts || [])].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || ''))
  );
  const ratings = [...(diaryData.ratings || [])].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || ''))
  );
  const occurrences = [...(diaryData.occurrences || [])].sort((a, b) =>
    String(a.date || '').localeCompare(String(b.date || ''))
  );
  const goals = [...(diaryData.goals || [])].sort((a, b) =>
    String(a.targetDate || a.createdAt || '').localeCompare(
      String(b.targetDate || b.createdAt || '')
    )
  );
  const characters = [...(diaryData.characters || [])].sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || ''), 'es')
  );
  const schedules = [...(diaryData.schedules || [])];
  const agendaEvents = [...(diaryData.agendaEvents || [])].sort((a, b) =>
    String(a.title || '').localeCompare(String(b.title || ''), 'es')
  );

  const sections = [];

  sections.push({
    id: 'pensamientos',
    title: 'Mis pensamientos',
    description: 'Entradas personales ordenadas cronológicamente por fecha.',
    entries: thoughts.map((t) => ({
      title: formatFullDateSpanish(t.date) || t.date || 'Entrada',
      meta: t.date || '',
      html: t.content || ''
    }))
  });

  const goalStatusLabels = {
    completed: 'Completado',
    failed: 'Fallido',
    pending: 'Pendiente / En curso'
  };

  sections.push({
    id: 'objetivos',
    title: 'Objetivos',
    description: 'Metas personales, categoría, fecha objetivo y progreso registrado.',
    entries: goals.map((g) => {
      const statusKey = getGoalStatus(g);
      return {
        title: g.title || 'Objetivo',
        meta: goalStatusLabels[statusKey] || 'Pendiente',
        details: [
          g.category ? { label: 'Categoría', value: g.category } : null,
          g.targetDate ? { label: 'Fecha límite', value: formatMonthLong(g.targetDate) } : null,
          g.isSpecial ? { label: 'Destacado', value: 'Sí' } : null
        ].filter(Boolean),
        html: g.description || ''
      };
    })
  });

  const agendaEntries = [];
  for (const sch of schedules) {
    const opCfg = getScheduleOperatingConfig(sch);
    const opDaysLabel = opCfg.days.map((d) => WEEKDAY_LABELS_LONG[d] || '').filter(Boolean).join(', ');
    const frees = getScheduleFreePeriods(sch);
    const subjLines = (sch.subjects || []).map((sub) => {
      const slotsDesc = (sub.slots || [])
        .map(
          (sl) =>
            `${WEEKDAY_LABELS_LONG[Number(sl.dayOfWeek)] || 'Día'} ${formatMinutesTo12h(
              sl.startMin
            )}–${formatMinutesTo12h(sl.endMin)}${sl.room ? ` (${sl.room})` : ''}`
        )
        .join('; ');
      return `• ${sub.title}${sub.group ? ` [${sub.group}]` : ''}: ${slotsDesc}`;
    });

    agendaEntries.push({
      title: `Horario: ${sch.name || 'Periodo'}`,
      meta: formatScheduleRangeLabel(sch),
      details: [
        {
          label: 'Operación',
          value: `${opDaysLabel} · ${formatMinutesTo12h(opCfg.startMin)} – ${formatMinutesTo12h(
            opCfg.endMin
          )}`
        },
        frees.length > 0
          ? {
              label: 'Días libres',
              value: frees.map((f) => `${f.name} (${f.startDate} a ${f.endDate})`).join('; ')
            }
          : null
      ].filter(Boolean),
      body: subjLines.join('\n')
    });
  }

  for (const ev of agendaEvents) {
    agendaEntries.push({
      title: `Evento: ${ev.title || 'Evento'}`,
      meta: formatEventTimeLabel(ev),
      details: [{ label: 'Recurrencia', value: formatEventRecurrenceSummary(ev) }],
      body: ev.details || ''
    });
  }

  sections.push({
    id: 'agenda',
    title: 'Agenda y horarios',
    description: 'Periodos de horario fijo, días libres y eventos recurrentes o puntuales.',
    entries: agendaEntries
  });

  sections.push({
    id: 'acontecimientos',
    title: 'Acontecimientos',
    description: 'Sucesos e hitos importantes ordenados por fecha.',
    entries: occurrences.map((occ) => {
      const hasPresent = Boolean(String(occ.description || '').replace(/<[^>]+>/g, '').trim());
      const hasFuture = Boolean(
        String(occ.futureDescription || '').replace(/<[^>]+>/g, '').trim()
      );
      const combinedHtml = [
        hasPresent ? occ.description : '',
        hasFuture
          ? `<h3>Visión futura / planes</h3>${occ.futureDescription}`
          : ''
      ]
        .filter(Boolean)
        .join('');
      return {
        title: occ.title || 'Acontecimiento',
        meta: `${formatMonthLong(occ.date) || occ.date || ''}${
          occ.endDate ? ` – ${formatMonthLong(occ.endDate)}` : ''
        }`,
        details: [
          occ.category ? { label: 'Categoría', value: occ.category } : null,
          { label: 'Estado', value: occ.active !== false ? 'Activo' : 'Finalizado' }
        ].filter(Boolean),
        html: combinedHtml
      };
    })
  });

  sections.push({
    id: 'ratings',
    title: 'Ratings mensuales',
    description: 'Registro histórico de calificación mensual de felicidad (1 a 10).',
    entries: ratings.map((r) => ({
      title: formatMonthLong(r.date) || r.date || 'Mes',
      meta: `${r.happiness}/10`,
      ratingValue: Number(r.happiness),
      body: `Calificación registrada para ${formatMonthLong(r.date) || r.date}: ${r.happiness} de 10.`
    }))
  });

  sections.push({
    id: 'personajes',
    title: 'Mis personajes',
    description: 'Índice de personajes favoritos registrados.',
    entries: characters.map((ch) => ({
      title: ch.name || 'Personaje',
      meta: [ch.source, ch.rating ? `${ch.rating}/10` : ''].filter(Boolean).join(' · '),
      details: [
        ch.category ? { label: 'Categoría', value: ch.category } : null,
        ch.source ? { label: 'Origen', value: ch.source } : null
      ].filter(Boolean),
      html: ch.description || ch.notes || ''
    }))
  });

  const todayIso = getTodayIso();
  return {
    title: 'Mi diario',
    subtitle: 'Exportación completa · Trayectoria, agenda y pensamientos',
    ownerName: profile?.username ? `@${profile.username}` : profile?.email || 'Propietario',
    exportedAtLabel: formatFullDateSpanish(todayIso) || todayIso,
    summary: [
      { label: 'Entradas en Mis pensamientos', value: thoughts.length },
      { label: 'Objetivos registrados', value: goals.length },
      { label: 'Horarios y eventos', value: agendaEntries.length },
      { label: 'Acontecimientos', value: occurrences.length },
      { label: 'Ratings mensuales', value: ratings.length },
      { label: 'Personajes', value: characters.length }
    ],
    sections
  };
}

/**
 * Exporta el diario completo a PDF llamando al microservicio Tectonic LaTeX:
 * - Permitido para el propietario (`owner`) o usuarios/admins aprobados con `canExportPdf`.
 * - Usa una única lectura remota a Firestore (`fetchDiaryForPdfExport`).
 * - Web: descarga el Blob PDF. Android: guarda en Directory.Cache y abre Share.
 */
export async function exportDiaryToPdf({
  currentData = null,
  profile = null,
  onProgress = null
} = {}) {
  const hasPdfPermission = Boolean(
    profile &&
      (profile.role === 'owner' ||
        (profile.approved === true && profile.canExportPdf === true))
  );
  if (!hasPdfPermission) {
    throw new Error('No tienes permiso para exportar el diario a PDF.');
  }
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Debes iniciar sesión para exportar el diario.');
  }

  const serviceBaseUrl = String(
    (typeof import.meta.env !== 'undefined' ? import.meta.env.VITE_PDF_SERVICE_URL : '') || ''
  )
    .trim()
    .replace(/\/+$/, '');

  if (!serviceBaseUrl) {
    throw new Error(
      'Falta configurar VITE_PDF_SERVICE_URL con la URL del microservicio de PDF.'
    );
  }

  onProgress?.('Leyendo diario (1 lectura)...');
  const fullData = await fetchDiaryForPdfExport(currentData);
  const payload = buildDiaryPdfPayload(fullData, profile);

  onProgress?.('Compilando PDF con LaTeX...');
  const idToken = await currentUser.getIdToken();

  const response = await fetch(`${serviceBaseUrl}/export-pdf`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`
    },
    body: JSON.stringify(payload)
  });

  if (!response.ok) {
    let errDetail = '';
    try {
      const errJson = await response.json();
      errDetail = errJson?.error || errJson?.details || '';
    } catch {
      errDetail = await response.text().catch(() => '');
    }
    throw new Error(errDetail || `El servicio PDF respondió con error (${response.status}).`);
  }

  const pdfBlob = await response.blob();
  const fileName = `mi-diario-${getTodayIso()}.pdf`;

  if (Capacitor.isNativePlatform()) {
    const base64Data = await blobToBase64(pdfBlob);

    onProgress?.('Guardando PDF en Descargas...');
    let savedDownload = null;
    let downloadError = null;
    try {
      savedDownload = await MediaExport.savePdf({
        base64: base64Data,
        fileName
      });
    } catch (err) {
      downloadError = err;
    }

    onProgress?.('Preparando para compartir...');
    let cachedUri = '';
    let shareError = null;
    try {
      const cached = await Filesystem.writeFile({
        path: fileName,
        data: base64Data,
        directory: Directory.Cache
      });
      cachedUri = cached.uri;
      await Share.share({
        title: 'Mi diario (PDF)',
        text: 'Exportación completa de Mi diario',
        files: [cached.uri],
        dialogTitle: 'Compartir PDF de Mi diario'
      });
    } catch (err) {
      shareError = err;
    }

    if (!savedDownload && !cachedUri) {
      throw downloadError || shareError || new Error('No se pudo guardar ni compartir el PDF.');
    }

    return {
      platform: 'native',
      fileName: savedDownload?.fileName || fileName,
      uri: cachedUri,
      savedLocation: savedDownload?.location || ''
    };
  }

  triggerWebBlobDownload(pdfBlob, fileName);
  return { platform: 'web', fileName };
}
