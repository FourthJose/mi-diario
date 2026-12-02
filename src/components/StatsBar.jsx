import React, { useMemo } from 'react';
import { formatMonthShort, compareYearMonth, normalizeYearMonth } from '../utils/dates';
import SmartEllipsis from './SmartEllipsis';

export default function StatsBar({ ratings = [], activeRange = { type: 'all' } }) {
  const stats = useMemo(() => {
    const sorted = [...ratings]
      .map((r) => ({
        date: normalizeYearMonth(r.date),
        happiness: Number(r.happiness || 0)
      }))
      .sort((a, b) => compareYearMonth(a.date, b.date));

    let rangeLabel = 'Promedio general';
    let rangeRatings = sorted;
    let rangeSub = `${sorted.length} ${sorted.length === 1 ? 'mes evaluado' : 'meses evaluados'}`;

    if (activeRange?.type === 'year' && activeRange.year) {
      rangeLabel = 'Promedio del año';
      rangeRatings = sorted.filter((r) => r.date.startsWith(`${activeRange.year}-`));
      rangeSub = `Año ${activeRange.year} · ${rangeRatings.length} ${
        rangeRatings.length === 1 ? 'mes' : 'meses'
      }`;
    } else if (activeRange?.type === '3y') {
      rangeLabel = 'Promedio de este periodo';
      rangeRatings = sorted.slice(-36);
      rangeSub = `Últimos 3 años · ${rangeRatings.length} ${
        rangeRatings.length === 1 ? 'mes' : 'meses'
      }`;
    } else if (activeRange?.type === '1y') {
      rangeLabel = 'Promedio de este periodo';
      rangeRatings = sorted.slice(-12);
      rangeSub = `Último año · ${rangeRatings.length} ${
        rangeRatings.length === 1 ? 'mes' : 'meses'
      }`;
    } else if (activeRange?.type === 'custom') {
      rangeLabel = 'Promedio de este periodo';
      const a = activeRange.start ? normalizeYearMonth(activeRange.start) : '';
      const b = activeRange.end ? normalizeYearMonth(activeRange.end) : '';
      const low = a && b ? (a <= b ? a : b) : a || b;
      const high = a && b ? (a <= b ? b : a) : a || b;
      rangeRatings = sorted.filter((r) => {
        if (low && r.date < low) return false;
        if (high && r.date > high) return false;
        return true;
      });
      const periodText =
        low && high
          ? `${formatMonthShort(low)} – ${formatMonthShort(high)}`
          : low
          ? `Desde ${formatMonthShort(low)}`
          : high
          ? `Hasta ${formatMonthShort(high)}`
          : 'Periodo personalizado';
      rangeSub = `${periodText} · ${rangeRatings.length} ${
        rangeRatings.length === 1 ? 'mes' : 'meses'
      }`;
    }

    const rangeAvg = rangeRatings.length
      ? (
          rangeRatings.reduce((acc, r) => acc + r.happiness, 0) / rangeRatings.length
        ).toFixed(2)
      : '—';

    if (!sorted.length) {
      return {
        rangeLabel,
        rangeAvg,
        rangeSub,
        latestVal: '—',
        latestDate: 'Sin registros',
        bestVal: '—',
        bestDate: 'Sin registros',
        bestYear: '—',
        bestYearSub: 'Sin registros',
        worstYear: '—',
        worstYearSub: 'Sin registros'
      };
    }

    const latest = sorted[sorted.length - 1];
    const best = sorted.reduce(
      (max, curr) => (curr.happiness > max.happiness ? curr : max),
      sorted[0]
    );

    const byYear = new Map();
    sorted.forEach((r) => {
      const year = r.date.slice(0, 4);
      const entry = byYear.get(year) || { sum: 0, count: 0 };
      entry.sum += r.happiness;
      entry.count += 1;
      byYear.set(year, entry);
    });

    const yearAverages = Array.from(byYear.entries()).map(([year, info]) => ({
      year,
      avg: info.sum / info.count,
      count: info.count
    }));

    const bestYearObj = yearAverages.reduce(
      (max, curr) => (curr.avg > max.avg ? curr : max),
      yearAverages[0]
    );
    const worstYearObj = yearAverages.reduce(
      (min, curr) => (curr.avg < min.avg ? curr : min),
      yearAverages[0]
    );

    return {
      rangeLabel,
      rangeAvg,
      rangeSub,
      latestVal: latest.happiness.toFixed(2),
      latestDate: formatMonthShort(latest.date),
      bestVal: best.happiness.toFixed(2),
      bestDate: formatMonthShort(best.date),
      bestYear: bestYearObj.year,
      bestYearSub: `Prom. ${bestYearObj.avg.toFixed(2)} / 10 (${bestYearObj.count} ${
        bestYearObj.count === 1 ? 'mes' : 'meses'
      })`,
      worstYear: worstYearObj.year,
      worstYearSub: `Prom. ${worstYearObj.avg.toFixed(2)} / 10 (${worstYearObj.count} ${
        worstYearObj.count === 1 ? 'mes' : 'meses'
      })`
    };
  }, [ratings, activeRange]);

  const items = [
    {
      label: stats.rangeLabel,
      value: stats.rangeAvg === '—' ? '—' : `${stats.rangeAvg} / 10`,
      sub: stats.rangeSub,
      valueColor: 'text-[#0084B4]'
    },
    {
      label: 'Último mes',
      value: stats.latestVal === '—' ? '—' : `${stats.latestVal} / 10`,
      sub: stats.latestDate,
      valueColor: 'text-[#333333]'
    },
    {
      label: 'Mejor mes',
      value: stats.bestVal === '—' ? '—' : `${stats.bestVal} / 10`,
      sub: stats.bestDate,
      valueColor: 'text-[#333333]'
    },
    {
      label: 'Mejor año',
      value: stats.bestYear,
      sub: stats.bestYearSub,
      valueColor: 'text-[#1F8A4C]'
    },
    {
      label: 'Peor año',
      value: stats.worstYear,
      sub: stats.worstYearSub,
      valueColor: 'text-[#BD362F]'
    }
  ];

  return (
    <section className="tw-card overflow-hidden">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#D2E3EC]">
        {items.map((item) => (
          <div
            key={item.label}
            className="px-4 py-3 bg-gradient-to-b from-white to-[#F2F8FB] shadow-[inset_0_1px_0_#FFFFFF] min-w-0"
          >
            <SmartEllipsis
              as="p"
              lines={1}
              text={item.label}
              className="tw-stat-label text-[10px] text-[#688394]"
            />
            <p className={`text-xl font-bold mt-0.5 leading-tight [text-shadow:0_1px_0_#FFFFFF] ${item.valueColor}`}>
              {item.value}
            </p>
            <SmartEllipsis
              as="p"
              lines={1}
              text={item.sub}
              className="text-[11px] text-[#778899] mt-0.5"
            />
          </div>
        ))}
      </div>
    </section>
  );
}
