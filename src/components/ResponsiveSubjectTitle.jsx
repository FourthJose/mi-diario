import React, { useLayoutEffect, useRef, useState } from 'react';

let sharedMeasureCanvas = null;

function measureTextWidth(text, computedStyle) {
  if (!text) return 0;
  if (typeof document === 'undefined') return text.length * 7;
  if (!sharedMeasureCanvas) {
    sharedMeasureCanvas = document.createElement('canvas');
  }
  const ctx = sharedMeasureCanvas.getContext('2d');
  if (!ctx) return text.length * 7;

  const fontStyle = computedStyle.fontStyle || 'normal';
  const fontVariant = computedStyle.fontVariant || 'normal';
  const fontWeight = computedStyle.fontWeight || '700';
  const fontSize = computedStyle.fontSize || '11px';
  const fontFamily = computedStyle.fontFamily || 'sans-serif';
  ctx.font = `${fontStyle} ${fontVariant} ${fontWeight} ${fontSize} ${fontFamily}`;

  let width = ctx.measureText(text).width;
  const letterSpacing = Number.parseFloat(computedStyle.letterSpacing);
  if (Number.isFinite(letterSpacing) && letterSpacing !== 0 && text.length > 1) {
    width += letterSpacing * (text.length - 1);
  }
  return width;
}

/**
 * Muestra `title` completo si cabe dentro del contenedor;
 * si entra en overflow y existe `shortTitle`, muestra `shortTitle`
 * (y sobre él recorta CSS `truncate` si tampoco cabe).
 */
export default function ResponsiveSubjectTitle({
  title = '',
  shortTitle = '',
  className = '',
  as: Tag = 'span'
}) {
  const elRef = useRef(null);
  const fullText = String(title || '');
  const altText = String(shortTitle || '').trim();
  const hasShort = Boolean(altText && altText !== fullText);
  const [useShort, setUseShort] = useState(false);

  useLayoutEffect(() => {
    const el = elRef.current;
    if (!el || !hasShort) {
      setUseShort(false);
      return undefined;
    }

    let rafId = 0;
    const evaluate = () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      rafId = window.requestAnimationFrame(() => {
        const node = elRef.current;
        if (!node) return;
        const availW = node.clientWidth;
        if (availW <= 0) return;
        const cs = window.getComputedStyle(node);
        const fullW = measureTextWidth(fullText, cs);
        setUseShort(fullW > availW + 0.5);
      });
    };

    evaluate();

    let ro = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(evaluate);
      ro.observe(el);
    }
    window.addEventListener('resize', evaluate);
    if (document.fonts && typeof document.fonts.ready?.then === 'function') {
      document.fonts.ready.then(evaluate).catch(() => {});
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      if (ro) ro.disconnect();
      window.removeEventListener('resize', evaluate);
    };
  }, [fullText, altText, hasShort]);

  return (
    <Tag ref={elRef} className={className}>
      {hasShort && useShort ? altText : fullText}
    </Tag>
  );
}
