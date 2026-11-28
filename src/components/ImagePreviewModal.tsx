import React, { useEffect, useRef, useState } from 'react';
import {
  X,
  ChevronLeft,
  ChevronRight,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Image as ImageIcon,
  Move,
} from 'lucide-react';
import type { ImagePreviewState } from '../types/nemo';

interface ImagePreviewModalProps {
  preview: ImagePreviewState | null;
  onClose: () => void;
  onSelectIndex: (index: number) => void;
}

export const ImagePreviewModal: React.FC<ImagePreviewModalProps> = ({
  preview,
  onClose,
  onSelectIndex,
}) => {
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [imgError, setImgError] = useState(false);

  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(
    null
  );

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setImgError(false);
    setIsDragging(false);
  }, [preview?.productId, preview?.activeIndex]);

  if (!preview) return null;

  const current = preview.images[preview.activeIndex];
  if (!current) return null;

  const resetView = () => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const adjustZoom = (delta: number) => {
    setZoom((prev) => {
      const next = Math.min(4, Math.max(1, Number((prev + delta).toFixed(2))));
      if (next === 1) {
        setPan({ x: 0, y: 0 });
      }
      return next;
    });
  };

  const handleSwitch = (idx: number) => {
    setImgError(false);
    resetView();
    onSelectIndex(idx);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (zoom <= 1) return;
    e.preventDefault();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || !dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPan({
      x: dragStartRef.current.panX + dx,
      y: dragStartRef.current.panY + dy,
    });
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // ignore if already released
    }
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.35 : -0.35;
    adjustZoom(delta);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/75 flex items-center justify-center p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Product Image Preview"
    >
      <div
        className="bg-white rounded-md border border-slate-200 max-w-4xl w-full overflow-hidden flex flex-col max-h-[92vh] shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Pan + Zoom Controls */}
        <div className="px-4 py-2.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="font-mono-tabular text-xs font-semibold text-[#2b4593]">
              {preview.productId}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-sm font-semibold text-slate-800 truncate">{current.label}</span>
            {zoom > 1 && (
              <span className="text-[11px] text-slate-500 hidden sm:inline-flex items-center gap-1 ml-1">
                <Move className="w-3 h-3" />
                <span>Drag to pan</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => adjustZoom(-0.5)}
              disabled={zoom <= 1}
              className="p-1.5 rounded hover:bg-slate-200 text-slate-700 disabled:opacity-40 cursor-pointer"
              title="Zoom Out"
            >
              <ZoomOut className="w-4 h-4" />
            </button>
            <span className="font-mono-tabular text-xs font-semibold text-slate-700 w-12 text-center">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              onClick={() => adjustZoom(0.5)}
              disabled={zoom >= 4}
              className="p-1.5 rounded hover:bg-slate-200 text-slate-700 disabled:opacity-40 cursor-pointer"
              title="Zoom In"
            >
              <ZoomIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={resetView}
              disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
              className="px-2 py-1 rounded border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 flex items-center gap-1 disabled:opacity-40 cursor-pointer ml-1"
              title="Reset Zoom & Pan"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Reset</span>
            </button>

            <div className="h-4 w-px bg-slate-300 mx-1" />

            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded hover:bg-slate-200 text-slate-600 cursor-pointer"
              title="Close Preview"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Interactive Pan + Zoom Viewport */}
        <div
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          onWheel={handleWheel}
          className={`relative bg-[#fafafa] flex-1 min-h-[380px] h-[58vh] flex items-center justify-center overflow-hidden select-none ${
            zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-zoom-in'
          }`}
          onClick={() => {
            if (zoom === 1) adjustZoom(1);
          }}
        >
          {preview.images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleSwitch(
                  preview.activeIndex <= 0 ? preview.images.length - 1 : preview.activeIndex - 1
                );
              }}
              className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 shadow-sm cursor-pointer z-10"
              title="Previous Image"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
          )}

          {imgError ? (
            <div className="flex flex-col items-center justify-center text-slate-400 gap-2 p-8">
              <ImageIcon className="w-10 h-10" />
              <p className="text-xs font-medium text-slate-600">Unable to load image URL</p>
              <p className="text-[11px] font-mono-tabular text-slate-400 max-w-md break-all text-center">
                {current.url}
              </p>
            </div>
          ) : (
            <img
              src={current.url}
              alt={`${preview.productId} ${current.label}`}
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setImgError(true)}
              style={{
                transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                transition: isDragging ? 'none' : 'transform 120ms cubic-bezier(0.16, 1, 0.3, 1)',
              }}
              className="max-h-[54vh] max-w-[85%] object-contain bg-white shadow-sm pointer-events-none"
            />
          )}

          {preview.images.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleSwitch(
                  preview.activeIndex >= preview.images.length - 1 ? 0 : preview.activeIndex + 1
                );
              }}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white border border-slate-300 text-slate-700 hover:bg-slate-100 shadow-sm cursor-pointer z-10"
              title="Next Image"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Thumbnails & URL Footer */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 overflow-x-auto">
            {preview.images.map((img, idx) => (
              <button
                key={`${img.label}-${idx}`}
                type="button"
                onClick={() => handleSwitch(idx)}
                className={`px-2.5 py-1 rounded border text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                  idx === preview.activeIndex
                    ? 'border-[#2b4593] bg-[#e8ecf9] text-[#24347a]'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <span>{img.label}</span>
              </button>
            ))}
          </div>
          <div className="text-[11px] font-mono-tabular text-slate-500 truncate max-w-sm">
            Scroll or click + to zoom · Drag to inspect corners
          </div>
        </div>
      </div>
    </div>
  );
};
