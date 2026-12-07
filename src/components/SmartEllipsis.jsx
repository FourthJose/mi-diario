import React, { useRef, useLayoutEffect } from 'react';

export function appendSmartEllipsis(rawSlice) {
  const trimmed = String(rawSlice || '').trimEnd();
  if (!trimmed) return '...';
  if (trimmed.endsWith('...') || trimmed.endsWith('…')) return trimmed;
  if (trimmed.endsWith('..')) return `${trimmed}.`;
  if (trimmed.endsWith('.')) return `${trimmed}..`;
  return `${trimmed}...`;
}

export default function SmartEllipsis({
  text,
  lines = 1,
  as = 'p',
  className = '',
  style,
  title
}) {
  const ref = useRef(null);
  const str = String(text ?? '');
  const fontSizeDep = style?.fontSize;
  const lineHeightDep = style?.lineHeight;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const compute = () => {
      el.textContent = str;
      const clientW = el.clientWidth;
      if (!str || clientW <= 0) return;

      const fits = () => {
        if (lines <= 1) {
          return el.scrollWidth <= clientW + 1;
        }
        const style = window.getComputedStyle(el);
        let lineHeight = parseFloat(style.lineHeight);
        if (Number.isNaN(lineHeight) || lineHeight <= 0) {
          const fontSize = parseFloat(style.fontSize) || 14;
          lineHeight = fontSize * 1.5;
        }
        const maxHeight = lineHeight * lines + 1.5;
        return el.scrollHeight <= maxHeight;
      };

      if (fits()) return;

      let low = 0;
      let high = str.length;
      let best = '';

      while (low <= high) {
        const mid = Math.floor((low + high) / 2);
        const candidate = appendSmartEllipsis(str.slice(0, mid));
        el.textContent = candidate;
        if (fits()) {
          best = candidate;
          low = mid + 1;
        } else {
          high = mid - 1;
        }
      }

      el.textContent = best || '...';
    };

    compute();

    let lastWidth = el.clientWidth;
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => {
        if (el.clientWidth !== lastWidth) {
          lastWidth = el.clientWidth;
          compute();
        }
      });
      ro.observe(el);
      return () => ro.disconnect();
    }

    window.addEventListener('resize', compute);
    return () => window.removeEventListener('resize', compute);
  }, [str, lines, className, fontSizeDep, lineHeightDep]);

  const Tag = as;
  const baseClass =
    lines <= 1
      ? 'block overflow-hidden whitespace-nowrap'
      : 'block overflow-hidden';

  return (
    <Tag
      ref={ref}
      title={title}
      style={style}
      className={`${baseClass} ${className}`.trim()}
    >
      {str}
    </Tag>
  );
}
