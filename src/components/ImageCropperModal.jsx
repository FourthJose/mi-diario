import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { X, Check, ZoomIn, ZoomOut, RotateCcw, Crop } from 'lucide-react';
import { resolveCropSourceUrl, cropImageToFile } from '../utils/cropImage';

const ASPECT_PRESETS = [
  { id: 'free', label: 'Libre', value: null },
  { id: '1:1', label: '1:1', value: 1 },
  { id: '3:4', label: '3:4', value: 3 / 4 },
  { id: '4:3', label: '4:3', value: 4 / 3 },
  { id: '16:9', label: '16:9', value: 16 / 9 },
  { id: 'original', label: 'Original', value: 'original' }
];

const MIN_CROP_NORM = 0.04;

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function buildCenteredCrop(natW, natH, aspect) {
  if (!aspect || !natW || !natH) {
    return { x: 0, y: 0, w: 1, h: 1 };
  }
  const imgRatio = natW / natH;
  if (imgRatio > aspect) {
    const w = clamp(aspect / imgRatio, MIN_CROP_NORM, 1);
    return { x: (1 - w) / 2, y: 0, w, h: 1 };
  }
  const h = clamp(imgRatio / aspect, MIN_CROP_NORM, 1);
  return { x: 0, y: (1 - h) / 2, w: 1, h };
}

export default function ImageCropperModal({
  open,
  imageSrc,
  fileName = 'imagen.png',
  defaultAspect = null,
  preserveAlpha = false,
  title = 'Recortar imagen',
  onApply,
  onCancel
}) {
  const viewportRef = useRef(null);
  const imgRef = useRef(null);
  const dragRef = useRef(null);

  const [viewportSize, setViewportSize] = useState({ w: 600, h: 360 });
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 });
  const [aspectId, setAspectId] = useState('free');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [crop, setCrop] = useState({ x: 0, y: 0, w: 1, h: 1 });
  const [applying, setApplying] = useState(false);
  const [loadError, setLoadError] = useState('');

  const resolvedSrc = useMemo(() => resolveCropSourceUrl(imageSrc), [imageSrc]);

  const getInitialAspectId = useCallback(() => {
    if (defaultAspect === null || defaultAspect === undefined) return 'free';
    const match = ASPECT_PRESETS.find(
      (p) => typeof p.value === 'number' && Math.abs(p.value - defaultAspect) < 0.01
    );
    return match ? match.id : 'free';
  }, [defaultAspect]);

  useEffect(() => {
    if (!open) return;
    setNaturalSize({ w: 0, h: 0 });
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setCrop({ x: 0, y: 0, w: 1, h: 1 });
    setAspectId(getInitialAspectId());
    setApplying(false);
    setLoadError('');
  }, [open, imageSrc, getInitialAspectId]);

  useEffect(() => {
    if (!open || !viewportRef.current) return;
    const el = viewportRef.current;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewportSize({ w: rect.width, h: rect.height });
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e) => {
      if (e.key === 'Escape' && !applying) {
        e.stopPropagation();
        onCancel();
      }
    };
    window.addEventListener('keydown', handleKey, true);
    return () => window.removeEventListener('keydown', handleKey, true);
  }, [open, applying, onCancel]);

  const activeAspect = useMemo(() => {
    const preset = ASPECT_PRESETS.find((p) => p.id === aspectId);
    if (!preset) return null;
    if (preset.value === 'original') {
      return naturalSize.w && naturalSize.h ? naturalSize.w / naturalSize.h : null;
    }
    return preset.value;
  }, [aspectId, naturalSize]);

  const baseSize = useMemo(() => {
    if (!naturalSize.w || !naturalSize.h) return { w: 0, h: 0 };
    const pad = 28;
    const availW = Math.max(120, viewportSize.w - pad * 2);
    const availH = Math.max(120, viewportSize.h - pad * 2);
    const scale = Math.min(availW / naturalSize.w, availH / naturalSize.h);
    return {
      w: naturalSize.w * scale,
      h: naturalSize.h * scale
    };
  }, [naturalSize, viewportSize]);

  const stageW = baseSize.w * zoom;
  const stageH = baseSize.h * zoom;

  const clampPan = useCallback(
    (nextPan, nextZoom = zoom) => {
      const w = baseSize.w * nextZoom;
      const h = baseSize.h * nextZoom;
      const maxPanX = Math.max(0, (w - viewportSize.w) / 2 + 40);
      const maxPanY = Math.max(0, (h - viewportSize.h) / 2 + 40);
      return {
        x: clamp(nextPan.x, -maxPanX, maxPanX),
        y: clamp(nextPan.y, -maxPanY, maxPanY)
      };
    },
    [baseSize, viewportSize, zoom]
  );

  const handleImageLoad = (e) => {
    const natW = e.currentTarget.naturalWidth;
    const natH = e.currentTarget.naturalHeight;
    setNaturalSize({ w: natW, h: natH });
    setLoadError('');
    const initId = getInitialAspectId();
    const preset = ASPECT_PRESETS.find((p) => p.id === initId);
    const ratio =
      preset?.value === 'original'
        ? natW / natH
        : typeof preset?.value === 'number'
        ? preset.value
        : null;
    setCrop(buildCenteredCrop(natW, natH, ratio));
  };

  const handleSelectAspect = (preset) => {
    setAspectId(preset.id);
    if (!naturalSize.w || !naturalSize.h) return;
    const ratio =
      preset.value === 'original'
        ? naturalSize.w / naturalSize.h
        : preset.value;
    if (!ratio) return;
    setCrop(buildCenteredCrop(naturalSize.w, naturalSize.h, ratio));
  };

  const handleZoomChange = (nextVal) => {
    const clampedZoom = clamp(Number(nextVal) || 1, 1, 4);
    setZoom(clampedZoom);
    if (clampedZoom <= 1.001) {
      setPan({ x: 0, y: 0 });
    } else {
      setPan((prev) => clampPan(prev, clampedZoom));
    }
  };

  const handleReset = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setCrop(buildCenteredCrop(naturalSize.w, naturalSize.h, activeAspect));
  };

  const startDrag = (mode, handle, e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!stageW || !stageH) return;
    dragRef.current = {
      mode,
      handle,
      startX: e.clientX,
      startY: e.clientY,
      startCrop: { ...crop },
      startPan: { ...pan }
    };
  };

  useEffect(() => {
    if (!open) return;

    const onPointerMove = (e) => {
      const drag = dragRef.current;
      if (!drag || !stageW || !stageH) return;

      const dxPx = e.clientX - drag.startX;
      const dyPx = e.clientY - drag.startY;

      if (drag.mode === 'pan') {
        setPan(clampPan({ x: drag.startPan.x + dxPx, y: drag.startPan.y + dyPx }));
        return;
      }

      const dx = dxPx / stageW;
      const dy = dyPx / stageH;
      const sc = drag.startCrop;

      if (drag.mode === 'move') {
        setCrop({
          x: clamp(sc.x + dx, 0, 1 - sc.w),
          y: clamp(sc.y + dy, 0, 1 - sc.h),
          w: sc.w,
          h: sc.h
        });
        return;
      }

      if (drag.mode === 'resize') {
        const hnd = drag.handle;
        let left = sc.x;
        let top = sc.y;
        let right = sc.x + sc.w;
        let bottom = sc.y + sc.h;

        if (!activeAspect) {
          if (hnd.includes('w')) left = clamp(sc.x + dx, 0, right - MIN_CROP_NORM);
          if (hnd.includes('e')) right = clamp(sc.x + sc.w + dx, left + MIN_CROP_NORM, 1);
          if (hnd.includes('n')) top = clamp(sc.y + dy, 0, bottom - MIN_CROP_NORM);
          if (hnd.includes('s')) bottom = clamp(sc.y + sc.h + dy, top + MIN_CROP_NORM, 1);

          setCrop({
            x: left,
            y: top,
            w: right - left,
            h: bottom - top
          });
          return;
        }

        // Mantener relación de aspecto exacta (w_px / h_px = activeAspect)
        const imgRatio = naturalSize.w / naturalSize.h;
        const normRatio = activeAspect / imgRatio; // crop.w / crop.h = normRatio

        const minW = Math.max(MIN_CROP_NORM, MIN_CROP_NORM * normRatio);
        const minH = minW / normRatio;

        let newW = sc.w;
        let newH = sc.h;

        if (hnd === 'n' || hnd === 's') {
          const rawH = hnd === 'n' ? sc.h - dy : sc.h + dy;
          const anchorY = hnd === 'n' ? bottom : top;
          const maxHByY = hnd === 'n' ? anchorY : 1 - anchorY;
          const centerX = sc.x + sc.w / 2;
          const maxWByX = 2 * Math.min(centerX, 1 - centerX);
          const maxH = Math.min(maxHByY, maxWByX / normRatio);
          newH = clamp(rawH, minH, Math.max(minH, maxH));
          newW = newH * normRatio;
          const newX = clamp(centerX - newW / 2, 0, 1 - newW);
          const newY = hnd === 'n' ? anchorY - newH : anchorY;
          setCrop({ x: newX, y: newY, w: newW, h: newH });
          return;
        }

        if (hnd === 'w' || hnd === 'e') {
          const rawW = hnd === 'w' ? sc.w - dx : sc.w + dx;
          const anchorX = hnd === 'w' ? right : left;
          const maxWByX = hnd === 'w' ? anchorX : 1 - anchorX;
          const centerY = sc.y + sc.h / 2;
          const maxHByY = 2 * Math.min(centerY, 1 - centerY);
          const maxW = Math.min(maxWByX, maxHByY * normRatio);
          newW = clamp(rawW, minW, Math.max(minW, maxW));
          newH = newW / normRatio;
          const newX = hnd === 'w' ? anchorX - newW : anchorX;
          const newY = clamp(centerY - newH / 2, 0, 1 - newH);
          setCrop({ x: newX, y: newY, w: newW, h: newH });
          return;
        }

        // Esquinas (nw, ne, se, sw)
        const anchorX = hnd.includes('w') ? right : left;
        const anchorY = hnd.includes('n') ? bottom : top;
        const maxWByX = hnd.includes('w') ? anchorX : 1 - anchorX;
        const maxHByY = hnd.includes('n') ? anchorY : 1 - anchorY;
        const maxW = Math.min(maxWByX, maxHByY * normRatio);

        const candWByX = hnd.includes('w') ? sc.w - dx : sc.w + dx;
        const candWByY = (hnd.includes('n') ? sc.h - dy : sc.h + dy) * normRatio;
        const chosenW = Math.abs(dx) >= Math.abs(dy) ? candWByX : candWByY;

        newW = clamp(chosenW, minW, Math.max(minW, maxW));
        newH = newW / normRatio;

        const newX = hnd.includes('w') ? anchorX - newW : anchorX;
        const newY = hnd.includes('n') ? anchorY - newH : anchorY;
        setCrop({ x: newX, y: newY, w: newW, h: newH });
      }
    };

    const onPointerUp = () => {
      dragRef.current = null;
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };
  }, [open, stageW, stageH, activeAspect, naturalSize, clampPan]);

  if (!open) return null;

  const outPxW = naturalSize.w ? Math.max(1, Math.round(crop.w * naturalSize.w)) : 0;
  const outPxH = naturalSize.h ? Math.max(1, Math.round(crop.h * naturalSize.h)) : 0;

  const handleConfirm = async () => {
    if (!imgRef.current || !naturalSize.w || applying) return;
    setApplying(true);
    setLoadError('');
    try {
      const file = await cropImageToFile({
        imageEl: imgRef.current,
        crop,
        fileName,
        preserveAlpha
      });
      await onApply(file);
    } catch (err) {
      setLoadError(err.message || 'No se pudo recortar la imagen.');
      setApplying(false);
    }
  };

  const handles = [
    { id: 'nw', cls: '-top-1.5 -left-1.5 cursor-nwse-resize' },
    { id: 'n', cls: '-top-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
    { id: 'ne', cls: '-top-1.5 -right-1.5 cursor-nesw-resize' },
    { id: 'e', cls: 'top-1/2 -right-1.5 -translate-y-1/2 cursor-ew-resize' },
    { id: 'se', cls: '-bottom-1.5 -right-1.5 cursor-nwse-resize' },
    { id: 's', cls: '-bottom-1.5 left-1/2 -translate-x-1/2 cursor-ns-resize' },
    { id: 'sw', cls: '-bottom-1.5 -left-1.5 cursor-nesw-resize' },
    { id: 'w', cls: 'top-1/2 -left-1.5 -translate-y-1/2 cursor-ew-resize' }
  ];

  const stageLeft = (viewportSize.w - stageW) / 2 + pan.x;
  const stageTop = (viewportSize.h - stageH) / 2 + pan.y;

  return (
    <div className="fixed inset-0 z-60 bg-black/65 flex items-center justify-center p-3 sm:p-5">
      <div className="tw-modal max-w-3xl w-full max-h-[94vh] flex flex-col overflow-hidden">
        <div className="tw-modal-header px-5 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <Crop size={16} className="text-[#0084B4]" />
            <div>
              <h2 className="tw-emboss text-[15px] font-bold text-[#222222] leading-tight">
                {title}
              </h2>
              <p className="text-[11px] text-[#666666]">
                Ajusta la proporción, haz zoom o recorta el área que prefieras
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={applying}
            onClick={onCancel}
            className="p-1.5 rounded-[4px] border border-transparent text-[#666666] hover:text-[#222222] hover:border-[#B6C9D4] hover:bg-white/70 transition-colors cursor-pointer"
            aria-label="Cerrar"
          >
            <X size={18} />
          </button>
        </div>

        <div className="tw-subbar px-4 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shrink-0">
          <div className="tw-segmented">
            {ASPECT_PRESETS.map((preset, idx) => {
              const active = aspectId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => handleSelectAspect(preset)}
                  className={`px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                    idx > 0 ? 'border-l border-[#B8C4CC]' : ''
                  } ${active ? 'tw-seg-btn-active' : 'tw-seg-btn'}`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => handleZoomChange(zoom - 0.25)}
              disabled={zoom <= 1}
              className="tw-btn-secondary p-1 disabled:opacity-40 cursor-pointer"
              title="Alejar"
            >
              <ZoomOut size={13} />
            </button>
            <input
              type="range"
              min="1"
              max="4"
              step="0.05"
              value={zoom}
              onChange={(e) => handleZoomChange(e.target.value)}
              className="w-24 sm:w-28 accent-[#0084B4] cursor-pointer"
              aria-label="Zoom"
            />
            <button
              type="button"
              onClick={() => handleZoomChange(zoom + 0.25)}
              disabled={zoom >= 4}
              className="tw-btn-secondary p-1 disabled:opacity-40 cursor-pointer"
              title="Acercar"
            >
              <ZoomIn size={13} />
            </button>
            <span className="text-[11px] font-bold text-[#444444] w-10 text-right">
              {zoom.toFixed(1)}x
            </span>
            <button
              type="button"
              onClick={handleReset}
              className="tw-btn-secondary inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold cursor-pointer"
              title="Restablecer recorte y zoom"
            >
              <RotateCcw size={12} />
              <span>Restablecer</span>
            </button>
          </div>
        </div>

        <div className="p-4 bg-[#1E252B] flex-1 flex flex-col items-center justify-center min-h-[340px]">
          {loadError && (
            <div className="mb-3 w-full p-2.5 rounded-[4px] bg-[#FDF2F2] border border-[#E0B4B4] text-xs font-bold text-[#9F3A38] text-center">
              {loadError}
            </div>
          )}

          <div
            ref={viewportRef}
            onWheel={(e) => {
              e.preventDefault();
              const delta = e.deltaY < 0 ? 0.15 : -0.15;
              handleZoomChange(zoom + delta);
            }}
            onPointerDown={(e) => {
              if (zoom > 1) startDrag('pan', null, e);
            }}
            className="relative w-full h-[360px] sm:h-[400px] overflow-hidden rounded-[4px] border border-white/15 select-none touch-none"
            style={{
              backgroundImage:
                'linear-gradient(45deg, #2A323A 25%, transparent 25%), linear-gradient(-45deg, #2A323A 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #2A323A 75%), linear-gradient(-45deg, transparent 75%, #2A323A 75%)',
              backgroundSize: '16px 16px',
              backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0px',
              backgroundColor: '#22282E',
              cursor: zoom > 1 ? 'grab' : 'default'
            }}
          >
            <div
              style={{
                position: 'absolute',
                left: `${stageLeft}px`,
                top: `${stageTop}px`,
                width: stageW ? `${stageW}px` : '100%',
                height: stageH ? `${stageH}px` : '100%'
              }}
            >
              <img
                ref={imgRef}
                src={resolvedSrc}
                alt="Recorte"
                onLoad={handleImageLoad}
                onError={() =>
                  setLoadError('No se pudo cargar la imagen para recortarla.')
                }
                draggable={false}
                className={
                  stageW
                    ? 'w-full h-full block pointer-events-none select-none'
                    : 'max-w-full max-h-full opacity-0 pointer-events-none'
                }
              />

              {stageW > 0 && (
                <div
                  onPointerDown={(e) => startDrag('move', null, e)}
                  style={{
                    position: 'absolute',
                    left: `${crop.x * 100}%`,
                    top: `${crop.y * 100}%`,
                    width: `${crop.w * 100}%`,
                    height: `${crop.h * 100}%`,
                    boxShadow: '0 0 0 9999px rgba(0, 0, 0, 0.58)'
                  }}
                  className="border-2 border-[#33CCFF] cursor-move"
                >
                  {/* Guías regla de tercios */}
                  <div className="absolute inset-0 pointer-events-none">
                    <div className="absolute left-1/3 top-0 bottom-0 w-px bg-white/30" />
                    <div className="absolute left-2/3 top-0 bottom-0 w-px bg-white/30" />
                    <div className="absolute top-1/3 left-0 right-0 h-px bg-white/30" />
                    <div className="absolute top-2/3 left-0 right-0 h-px bg-white/30" />
                  </div>

                  {handles.map((h) => (
                    <div
                      key={h.id}
                      onPointerDown={(e) => startDrag('resize', h.id, e)}
                      className={`absolute w-3 h-3 bg-white border border-[#0084B4] rounded-[2px] shadow-xs ${h.cls}`}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="tw-modal-footer px-5 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-[11px] font-semibold text-[#666666]">
            {naturalSize.w > 0 ? (
              <span>
                Salida estimada: <strong className="text-[#333333]">{outPxW} × {outPxH} px</strong>
                {zoom > 1 && ' · Arrastra fuera del recuadro para mover la imagen'}
              </span>
            ) : (
              <span>Cargando imagen...</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={applying}
              onClick={onCancel}
              className="tw-btn-secondary px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              Descartar
            </button>
            <button
              type="button"
              disabled={applying || !naturalSize.w || Boolean(loadError)}
              onClick={handleConfirm}
              className="tw-btn-primary inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-bold disabled:opacity-50 cursor-pointer"
            >
              <Check size={14} />
              <span>{applying ? 'Aplicando...' : 'Aplicar recorte'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
