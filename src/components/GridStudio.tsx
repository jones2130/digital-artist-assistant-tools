import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Grid,
  Upload,
  Download,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  Trash2,
  Image as ImageIcon,
  Tag,
  RotateCcw,
  Maximize2,
  Move,
  ArrowLeftRight,
} from 'lucide-react';

const COLOR_PRESETS = [
  { label: 'White', value: '#ffffff' },
  { label: 'Black', value: '#000000' },
  { label: 'Sky Blue', value: '#38bdf8' },
  { label: 'Red', value: '#ef4444' },
  { label: 'Yellow', value: '#facc15' },
  { label: 'Green', value: '#4ade80' },
  { label: 'Magenta', value: '#ec4899' },
];

const GRID_PRESETS = [
  { label: '3×3', rows: 3, cols: 3 },
  { label: '4×4', rows: 4, cols: 4 },
  { label: '6×6', rows: 6, cols: 6 },
  { label: '8×8', rows: 8, cols: 8 },
];

type AspectPresetKey =
  | 'original'
  | '1:1'
  | '4:5'
  | '3:4'
  | '2:3'
  | '8.5:11'
  | '16:9'
  | 'custom';

interface AspectPresetOption {
  key: AspectPresetKey;
  label: string;
  w?: number;
  h?: number;
}

const ASPECT_PRESETS: AspectPresetOption[] = [
  { key: 'original', label: 'Original Image (Default)' },
  { key: '4:5', label: '4:5 (8×10, 16×20)', w: 4, h: 5 },
  { key: '3:4', label: '3:4 (9×12, 18×24)', w: 3, h: 4 },
  { key: '2:3', label: '2:3 (4×6, 8×12)', w: 2, h: 3 },
  { key: '8.5:11', label: '8.5:11 (US Letter)', w: 8.5, h: 11 },
  { key: '1:1', label: '1:1 (Square)', w: 1, h: 1 },
  { key: '16:9', label: '16:9 (Widescreen)', w: 16, h: 9 },
  { key: 'custom', label: 'Custom Ratio...' },
];

type FitMode = 'cover' | 'contain';

export const GridStudio: React.FC = () => {
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [imageName, setImageName] = useState<string>('');
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null);
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);

  // Canvas / Paper Aspect Ratio & Framing
  const [aspectPreset, setAspectPreset] = useState<AspectPresetKey>('original');
  const [customRatioW, setCustomRatioW] = useState<number>(8);
  const [customRatioH, setCustomRatioH] = useState<number>(10);
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [fitMode, setFitMode] = useState<FitMode>('cover');
  const [zoom, setZoom] = useState<number>(100);
  const [panOffset, setPanOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isPanning, setIsPanning] = useState<boolean>(false);

  // Grid Controls (1 to 8 rows and columns)
  const [rows, setRows] = useState<number>(4);
  const [columns, setColumns] = useState<number>(4);
  const [lockSquare, setLockSquare] = useState<boolean>(false);

  // Grid Appearance
  const [gridColor, setGridColor] = useState<string>('#38bdf8');
  const [thickness, setThickness] = useState<number>(2);
  const [opacity, setOpacity] = useState<number>(85);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [showLabels, setShowLabels] = useState<boolean>(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panStartRef = useRef<{ clientX: number; clientY: number; startX: number; startY: number } | null>(null);

  // Clean up object URL on unmount or when replaced
  useEffect(() => {
    return () => {
      if (imageUrl) {
        URL.revokeObjectURL(imageUrl);
      }
    };
  }, [imageUrl]);

  // Compute target canvas dimensions based on aspect ratio selection
  const canvasDimensions = useMemo(() => {
    if (!imageDimensions) return null;

    const { width: imgW, height: imgH } = imageDimensions;
    if (aspectPreset === 'original') {
      return { width: imgW, height: imgH };
    }

    let wRatio = 1;
    let hRatio = 1;

    if (aspectPreset === 'custom') {
      wRatio = Math.max(0.1, customRatioW || 1);
      hRatio = Math.max(0.1, customRatioH || 1);
    } else {
      const found = ASPECT_PRESETS.find((p) => p.key === aspectPreset);
      if (found && found.w && found.h) {
        wRatio = found.w;
        hRatio = found.h;
      }
    }

    if (isFlipped) {
      [wRatio, hRatio] = [hRatio, wRatio];
    }

    const targetRatio = wRatio / hRatio;
    const baseMax = Math.max(imgW, imgH);

    if (targetRatio >= 1) {
      return {
        width: Math.round(baseMax),
        height: Math.max(1, Math.round(baseMax / targetRatio)),
      };
    } else {
      return {
        width: Math.max(1, Math.round(baseMax * targetRatio)),
        height: Math.round(baseMax),
      };
    }
  }, [imageDimensions, aspectPreset, customRatioW, customRatioH, isFlipped]);

  const canPan = aspectPreset !== 'original' || zoom !== 100;

  const drawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img || !canvasDimensions) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { width, height } = canvasDimensions;
    const imgW = img.naturalWidth;
    const imgH = img.naturalHeight;

    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }

    ctx.clearRect(0, 0, width, height);

    // Fill background for contain mode or zoomed-out framing
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    // Calculate uniform scale preserving original image aspect ratio
    const baseScale =
      fitMode === 'cover'
        ? Math.max(width / imgW, height / imgH)
        : Math.min(width / imgW, height / imgH);

    const effectiveScale = baseScale * (zoom / 100);
    const drawW = imgW * effectiveScale;
    const drawH = imgH * effectiveScale;

    const drawX = (width - drawW) / 2 + panOffset.x;
    const drawY = (height - drawH) / 2 + panOffset.y;

    ctx.drawImage(img, drawX, drawY, drawW, drawH);

    if (!showGrid) return;

    // Scale line width relative to canvas resolution so thickness feels consistent
    const scaleFactor = Math.max(width, height) / 900;
    const effectiveLineWidth = Math.max(thickness, thickness * scaleFactor);

    ctx.save();
    ctx.strokeStyle = gridColor;
    ctx.globalAlpha = opacity / 100;
    ctx.lineWidth = effectiveLineWidth;

    // Outer border frame
    const halfLine = effectiveLineWidth / 2;
    ctx.strokeRect(halfLine, halfLine, width - effectiveLineWidth, height - effectiveLineWidth);

    // Vertical column lines
    for (let c = 1; c < columns; c++) {
      const x = (c / columns) * width;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }

    // Horizontal row lines
    for (let r = 1; r < rows; r++) {
      const y = (r / rows) * height;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    // Optional cell labels (A1, B1, ...)
    if (showLabels) {
      const cellW = width / columns;
      const cellH = height / rows;
      const fontSize = Math.max(12, Math.round(Math.min(cellW, cellH) * 0.14));
      const pad = Math.max(6, fontSize * 0.45);

      ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
      ctx.textBaseline = 'top';

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < columns; c++) {
          const label = `${String.fromCharCode(65 + c)}${r + 1}`;
          const x = c * cellW + pad;
          const y = r * cellH + pad;

          ctx.lineWidth = Math.max(2, fontSize * 0.18);
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.strokeText(label, x, y);

          ctx.fillStyle = gridColor;
          ctx.fillText(label, x, y);
        }
      }
    }

    ctx.restore();
  }, [
    canvasDimensions,
    fitMode,
    zoom,
    panOffset,
    rows,
    columns,
    gridColor,
    thickness,
    opacity,
    showGrid,
    showLabels,
  ]);

  useEffect(() => {
    drawCanvas();
  }, [drawCanvas, imageUrl]);

  const loadFile = (file: File) => {
    if (!file.type.startsWith('image/')) return;

    const nextUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imageRef.current = img;
      setImageDimensions({ width: img.naturalWidth, height: img.naturalHeight });
      setImageName(file.name);
      setImageUrl(nextUrl);
      setPanOffset({ x: 0, y: 0 });
      setZoom(100);
    };
    img.src = nextUrl;
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      loadFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      loadFile(file);
    }
  };

  const handleClearImage = () => {
    imageRef.current = null;
    setImageUrl(null);
    setImageName('');
    setImageDimensions(null);
    setPanOffset({ x: 0, y: 0 });
    setZoom(100);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleAspectPresetChange = (nextKey: AspectPresetKey) => {
    setAspectPreset(nextKey);
    setIsFlipped(false);
    setPanOffset({ x: 0, y: 0 });
    setZoom(100);
  };

  const handleResetFraming = () => {
    setPanOffset({ x: 0, y: 0 });
    setZoom(100);
  };

  // Pointer-based drag-to-pan on canvas
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canPan || !imageUrl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsPanning(true);
    panStartRef.current = {
      clientX: e.clientX,
      clientY: e.clientY,
      startX: panOffset.x,
      startY: panOffset.y,
    };
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isPanning || !panStartRef.current || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const scaleX = canvasRef.current.width / rect.width;
    const scaleY = canvasRef.current.height / rect.height;

    const dx = (e.clientX - panStartRef.current.clientX) * scaleX;
    const dy = (e.clientY - panStartRef.current.clientY) * scaleY;

    setPanOffset({
      x: panStartRef.current.startX + dx,
      y: panStartRef.current.startY + dy,
    });
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPanning) {
      setIsPanning(false);
      panStartRef.current = null;
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    }
  };

  const handleRowsChange = (value: number) => {
    const clamped = Math.min(8, Math.max(1, value));
    setRows(clamped);
    if (lockSquare) {
      setColumns(clamped);
    }
  };

  const handleColumnsChange = (value: number) => {
    const clamped = Math.min(8, Math.max(1, value));
    setColumns(clamped);
    if (lockSquare) {
      setRows(clamped);
    }
  };

  const handleResetSettings = () => {
    setRows(4);
    setColumns(4);
    setLockSquare(false);
    setGridColor('#38bdf8');
    setThickness(2);
    setOpacity(85);
    setShowGrid(true);
    setShowLabels(false);
  };

  const handleDownload = () => {
    const canvas = canvasRef.current;
    if (!canvas || !imageUrl) return;

    const baseName = imageName ? imageName.replace(/\.[^/.]+$/, '') : 'reference';
    const link = document.createElement('a');
    link.download = `${baseName}-grid-${columns}x${rows}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();

    if (typeof (window as any).triggerTipModal === 'function') {
      (window as any).triggerTipModal();
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left Column: Controls */}
      <div className="lg:col-span-1 bg-slate-800/80 border border-slate-700 p-5 rounded-2xl flex flex-col gap-5 text-slate-200">
        <div>
          <h2 className="text-xl font-bold text-indigo-400 flex items-center gap-2">
            <Grid className="w-5 h-5 text-indigo-400" /> Drawing Grid Studio
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Upload a reference image and overlay a customizable grid (up to 8×8) for the grid method of drawing.
          </p>
        </div>

        {/* Image Upload */}
        <div className="flex flex-col gap-2">
          <label className="text-xs font-semibold text-slate-300">Reference Image</label>
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDraggingFile(true);
            }}
            onDragLeave={() => setIsDraggingFile(false)}
            onDrop={handleDrop}
            className={`relative border-2 border-dashed rounded-xl p-4 text-center transition-colors cursor-pointer ${
              isDraggingFile
                ? 'border-indigo-400 bg-indigo-500/10'
                : 'border-slate-600 bg-slate-900/50 hover:border-indigo-500'
            }`}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              aria-label="Upload reference image"
            />
            <Upload className="w-6 h-6 text-slate-400 mx-auto mb-1" />
            <span className="text-xs text-slate-300 font-medium block">
              {imageUrl ? 'Click or Drag to Replace Image' : 'Click or Drag Image Here'}
            </span>
          </div>

          {imageUrl && imageDimensions && (
            <div className="flex items-center justify-between gap-2 bg-slate-900/70 p-2.5 rounded-lg border border-slate-700">
              <div className="flex items-center gap-2.5 min-w-0">
                <img
                  src={imageUrl}
                  alt="Uploaded reference thumbnail"
                  className="w-10 h-10 object-cover rounded-md shrink-0 border border-slate-700"
                />
                <div className="text-xs min-w-0">
                  <p className="font-semibold text-slate-200 truncate">{imageName}</p>
                  <p className="text-slate-400 text-[11px] font-mono">
                    {imageDimensions.width} × {imageDimensions.height} px
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleClearImage}
                title="Remove image"
                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors shrink-0"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Canvas / Paper Aspect Ratio & Framing */}
        <div className="border-t border-slate-700 pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-indigo-300 flex items-center gap-1.5">
              <Maximize2 className="w-3.5 h-3.5" /> Paper / Canvas Aspect
            </h3>
            {aspectPreset !== 'original' && aspectPreset !== '1:1' && (
              <button
                type="button"
                onClick={() => {
                  setIsFlipped((prev) => !prev);
                  setPanOffset({ x: 0, y: 0 });
                }}
                className="flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold bg-slate-900 border border-slate-700 text-slate-300 hover:border-indigo-500 hover:text-indigo-300 transition-colors"
                title="Swap width and height orientation"
              >
                <ArrowLeftRight className="w-3 h-3" /> Flip
              </button>
            )}
          </div>

          <select
            value={aspectPreset}
            onChange={(e) => handleAspectPresetChange(e.target.value as AspectPresetKey)}
            aria-label="Paper or canvas aspect ratio"
            className="bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            {ASPECT_PRESETS.map((preset) => (
              <option key={preset.key} value={preset.key}>
                {preset.label}
              </option>
            ))}
          </select>

          {aspectPreset === 'custom' && (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="custom-ratio-w" className="text-[11px] text-slate-400 block mb-1">
                  Width Ratio
                </label>
                <input
                  id="custom-ratio-w"
                  type="number"
                  min={1}
                  max={100}
                  step="0.5"
                  value={customRatioW}
                  onChange={(e) => setCustomRatioW(Math.max(0.1, parseFloat(e.target.value) || 1))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div>
                <label htmlFor="custom-ratio-h" className="text-[11px] text-slate-400 block mb-1">
                  Height Ratio
                </label>
                <input
                  id="custom-ratio-h"
                  type="number"
                  min={1}
                  max={100}
                  step="0.5"
                  value={customRatioH}
                  onChange={(e) => setCustomRatioH(Math.max(0.1, parseFloat(e.target.value) || 1))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 font-mono focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          )}

          {aspectPreset !== 'original' && (
            <div className="flex flex-col gap-3 bg-slate-900/50 border border-slate-700/70 rounded-xl p-3">
              {/* Fit Mode */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setFitMode('cover');
                    setPanOffset({ x: 0, y: 0 });
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    fitMode === 'cover'
                      ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Fill Canvas (Crop)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setFitMode('contain');
                    setPanOffset({ x: 0, y: 0 });
                  }}
                  className={`py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                    fitMode === 'contain'
                      ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  Fit Whole Image
                </button>
              </div>

              {/* Zoom Slider */}
              <div>
                <div className="flex justify-between text-xs text-slate-300 mb-1">
                  <label htmlFor="image-zoom-slider">Image Scale</label>
                  <span className="font-mono text-indigo-400 font-semibold">{zoom}%</span>
                </div>
                <input
                  id="image-zoom-slider"
                  type="range"
                  min={50}
                  max={250}
                  step={5}
                  value={zoom}
                  onChange={(e) => setZoom(parseInt(e.target.value, 10))}
                  className="w-full accent-indigo-500 bg-slate-900 rounded-lg h-2 cursor-pointer"
                />
              </div>

              {/* Pan Hint & Recenter */}
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span className="flex items-center gap-1">
                  <Move className="w-3 h-3 text-indigo-400" /> Drag preview to pan
                </span>
                {(panOffset.x !== 0 || panOffset.y !== 0 || zoom !== 100) && (
                  <button
                    type="button"
                    onClick={handleResetFraming}
                    className="text-indigo-400 hover:text-indigo-300 font-semibold"
                  >
                    Recenter
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Grid Rows & Columns */}
        <div className="border-t border-slate-700 pt-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-indigo-300">Grid Divisions (1–8)</h3>
            <button
              type="button"
              onClick={() => {
                const next = !lockSquare;
                setLockSquare(next);
                if (next) setColumns(rows);
              }}
              className={`flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                lockSquare
                  ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
              }`}
              title="Lock rows and columns to the same count"
            >
              {lockSquare ? <Lock className="w-3 h-3" /> : <Unlock className="w-3 h-3" />}
              {lockSquare ? 'Locked' : 'Sync'}
            </button>
          </div>

          {/* Rows Slider */}
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <label htmlFor="grid-rows-slider">Rows</label>
              <span className="font-mono text-indigo-400 font-semibold">{rows}</span>
            </div>
            <input
              id="grid-rows-slider"
              type="range"
              min={1}
              max={8}
              step={1}
              value={rows}
              onChange={(e) => handleRowsChange(parseInt(e.target.value, 10))}
              className="w-full accent-indigo-500 bg-slate-900 rounded-lg h-2 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-0.5 px-0.5">
              <span>1</span>
              <span>2</span>
              <span>3</span>
              <span>4</span>
              <span>5</span>
              <span>6</span>
              <span>7</span>
              <span>8</span>
            </div>
          </div>

          {/* Columns Slider */}
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <label htmlFor="grid-columns-slider">Columns</label>
              <span className="font-mono text-indigo-400 font-semibold">{columns}</span>
            </div>
            <input
              id="grid-columns-slider"
              type="range"
              min={1}
              max={8}
              step={1}
              value={columns}
              onChange={(e) => handleColumnsChange(parseInt(e.target.value, 10))}
              className="w-full accent-indigo-500 bg-slate-900 rounded-lg h-2 cursor-pointer"
            />
            <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-0.5 px-0.5">
              <span>1</span>
              <span>2</span>
              <span>3</span>
              <span>4</span>
              <span>5</span>
              <span>6</span>
              <span>7</span>
              <span>8</span>
            </div>
          </div>

          {/* Quick Presets */}
          <div className="grid grid-cols-4 gap-1.5 pt-1">
            {GRID_PRESETS.map((preset) => {
              const isActive = rows === preset.rows && columns === preset.cols;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => {
                    setRows(preset.rows);
                    setColumns(preset.cols);
                  }}
                  className={`py-1.5 rounded-lg text-xs font-mono font-semibold border transition-colors ${
                    isActive
                      ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-600 hover:text-slate-200'
                  }`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Grid Style: Color, Thickness, Opacity */}
        <div className="border-t border-slate-700 pt-4 flex flex-col gap-3.5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-indigo-300">Grid Line Style</h3>
            <button
              type="button"
              onClick={handleResetSettings}
              className="flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200 transition-colors"
              title="Reset grid settings to defaults"
            >
              <RotateCcw className="w-3 h-3" /> Reset
            </button>
          </div>

          {/* Color Picker & Presets */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <label htmlFor="grid-color-picker" className="text-xs text-slate-300">
                Line Color
              </label>
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-slate-400 uppercase">{gridColor}</span>
                <input
                  id="grid-color-picker"
                  type="color"
                  value={gridColor}
                  onChange={(e) => setGridColor(e.target.value)}
                  className="w-8 h-7 rounded cursor-pointer bg-slate-900 border border-slate-600 p-0.5"
                />
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {COLOR_PRESETS.map((swatch) => (
                <button
                  key={swatch.value}
                  type="button"
                  onClick={() => setGridColor(swatch.value)}
                  title={swatch.label}
                  aria-label={`Set grid color to ${swatch.label}`}
                  className={`w-6 h-6 rounded-full border-2 transition-transform hover:scale-110 ${
                    gridColor.toLowerCase() === swatch.value.toLowerCase()
                      ? 'border-indigo-400 ring-2 ring-indigo-500/40 scale-110'
                      : 'border-slate-600'
                  }`}
                  style={{ backgroundColor: swatch.value }}
                />
              ))}
            </div>
          </div>

          {/* Line Thickness Slider */}
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <label htmlFor="grid-thickness-slider">Line Thickness</label>
              <span className="font-mono text-indigo-400 font-semibold">{thickness} px</span>
            </div>
            <input
              id="grid-thickness-slider"
              type="range"
              min={1}
              max={10}
              step={0.5}
              value={thickness}
              onChange={(e) => setThickness(parseFloat(e.target.value))}
              className="w-full accent-indigo-500 bg-slate-900 rounded-lg h-2 cursor-pointer"
            />
          </div>

          {/* Line Opacity Slider */}
          <div>
            <div className="flex justify-between text-xs text-slate-300 mb-1">
              <label htmlFor="grid-opacity-slider">Line Opacity</label>
              <span className="font-mono text-indigo-400 font-semibold">{opacity}%</span>
            </div>
            <input
              id="grid-opacity-slider"
              type="range"
              min={10}
              max={100}
              step={5}
              value={opacity}
              onChange={(e) => setOpacity(parseInt(e.target.value, 10))}
              className="w-full accent-indigo-500 bg-slate-900 rounded-lg h-2 cursor-pointer"
            />
          </div>

          {/* Visibility & Labels Toggles */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowGrid((prev) => !prev)}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                showGrid
                  ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-600'
              }`}
            >
              {showGrid ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              {showGrid ? 'Grid On' : 'Grid Off'}
            </button>

            <button
              type="button"
              onClick={() => setShowLabels((prev) => !prev)}
              className={`flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border transition-colors ${
                showLabels
                  ? 'bg-indigo-500/20 border-indigo-500 text-indigo-300'
                  : 'bg-slate-900 border-slate-700 text-slate-400 hover:border-slate-600'
              }`}
            >
              <Tag className="w-3.5 h-3.5" />
              {showLabels ? 'Labels On' : 'Labels Off'}
            </button>
          </div>
        </div>

        {/* Download Button */}
        <div className="border-t border-slate-700 pt-4">
          <button
            type="button"
            onClick={handleDownload}
            disabled={!imageUrl}
            className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl font-bold text-sm transition-all ${
              imageUrl
                ? 'bg-indigo-600 hover:bg-indigo-500 text-white shadow-lg shadow-indigo-950/50 cursor-pointer'
                : 'bg-slate-900 text-slate-500 border border-slate-800 cursor-not-allowed'
            }`}
          >
            <Download className="w-4 h-4" /> Download Gridded Image (PNG)
          </button>
        </div>
      </div>

      {/* Right Column: Canvas Preview */}
      <div className="lg:col-span-2 bg-slate-900/90 border border-slate-800 p-4 rounded-2xl flex flex-col gap-3 min-h-[480px]">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 px-1">
          <span className="font-semibold text-slate-300">
            Live Grid Preview ({columns} × {rows} grid)
          </span>
          {canvasDimensions && (
            <span className="font-mono text-[11px]">
              Canvas: {canvasDimensions.width} × {canvasDimensions.height} px • Cell:{' '}
              {Math.round(canvasDimensions.width / columns)} ×{' '}
              {Math.round(canvasDimensions.height / rows)} px
            </span>
          )}
        </div>

        <div className="flex-1 bg-slate-950/80 border border-slate-800 rounded-xl flex items-center justify-center p-4 overflow-hidden min-h-[420px]">
          {imageUrl ? (
            <canvas
              ref={canvasRef}
              onPointerDown={handleCanvasPointerDown}
              onPointerMove={handleCanvasPointerMove}
              onPointerUp={handleCanvasPointerUp}
              onPointerCancel={handleCanvasPointerUp}
              className={`max-w-full max-h-[72vh] w-auto h-auto object-contain rounded-lg shadow-2xl select-none ${
                canPan
                  ? isPanning
                    ? 'cursor-grabbing touch-none'
                    : 'cursor-grab touch-none'
                  : ''
              }`}
            />
          ) : (
            <div className="text-center max-w-sm flex flex-col items-center gap-3 p-6">
              <div className="w-14 h-14 rounded-2xl bg-indigo-500/10 border border-indigo-500/30 flex items-center justify-center text-indigo-400">
                <ImageIcon className="w-7 h-7" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-200">No Reference Image Loaded</p>
                <p className="text-xs text-slate-400 mt-1">
                  Upload any photo or artwork on the left to overlay an adjustable drawing grid up to 8 rows by 8 columns.
                </p>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-1 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold transition-colors cursor-pointer"
              >
                Choose Image
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
