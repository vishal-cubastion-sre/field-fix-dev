import { useCallback, useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import { Eraser, PenLine } from 'lucide-react';
import { Button } from '../ui/button';

const CANVAS_W = 520;
const CANVAS_H = 160;

type Point = { x: number; y: number };

function clientToCanvas(canvas: HTMLCanvasElement, clientX: number, clientY: number): Point {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return {
    x: (clientX - rect.left) * scaleX,
    y: (clientY - rect.top) * scaleY,
  };
}

export interface SignatureCanvasHandle {
  isEmpty: () => boolean;
  clear: () => void;
  toPngDataUrl: () => string | null;
}

interface SignatureCanvasProps {
  initialDataUrl?: string | null;
  onChange?: (hasInk: boolean) => void;
  className?: string;
}

/**
 * Reusable canvas-based signature pad. Draws strokes and returns a PNG data URL.
 * Stateless to the surrounding form — parent calls `ref.current.toPngDataUrl()`.
 */
export const SignatureCanvas = forwardRef<SignatureCanvasHandle, SignatureCanvasProps>(
  function SignatureCanvas({ initialDataUrl, onChange, className }, ref) {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const drawingRef = useRef(false);
    const lastPointRef = useRef<Point | null>(null);
    const [hasStroke, setHasStroke] = useState(false);

    const getCtx = useCallback(() => {
      const canvas = canvasRef.current;
      if (!canvas) return null;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.strokeStyle = '#111827';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      return ctx;
    }, []);

    const clearCanvas = useCallback(() => {
      const canvas = canvasRef.current;
      const ctx = getCtx();
      if (!canvas || !ctx) return;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.strokeStyle = '#111827';
      setHasStroke(false);
      onChange?.(false);
    }, [getCtx, onChange]);

    const drawLine = useCallback(
      (from: Point, to: Point) => {
        const ctx = getCtx();
        if (!ctx) return;
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(to.x, to.y);
        ctx.stroke();
        if (!hasStroke) {
          setHasStroke(true);
          onChange?.(true);
        }
      },
      [getCtx, hasStroke, onChange],
    );

    const startStroke = useCallback((p: Point) => {
      drawingRef.current = true;
      lastPointRef.current = p;
    }, []);

    const extendStroke = useCallback(
      (p: Point) => {
        if (!drawingRef.current || !lastPointRef.current) return;
        drawLine(lastPointRef.current, p);
        lastPointRef.current = p;
      },
      [drawLine],
    );

    const endStroke = useCallback(() => {
      drawingRef.current = false;
      lastPointRef.current = null;
    }, []);

    useImperativeHandle(
      ref,
      () => ({
        isEmpty: () => !hasStroke,
        clear: clearCanvas,
        toPngDataUrl: () => {
          const canvas = canvasRef.current;
          if (!canvas || !hasStroke) return null;
          return canvas.toDataURL('image/png');
        },
      }),
      [hasStroke, clearCanvas],
    );

    // Initialize: paint background + optionally load existing signature
    useEffect(() => {
      clearCanvas();
      if (initialDataUrl) {
        const canvas = canvasRef.current;
        const ctx = getCtx();
        if (canvas && ctx) {
          const img = new Image();
          img.onload = () => {
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            setHasStroke(true);
            onChange?.(true);
          };
          img.src = initialDataUrl;
        }
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;

      const onMouseDown = (e: MouseEvent) => {
        e.preventDefault();
        startStroke(clientToCanvas(canvas, e.clientX, e.clientY));
      };
      const onMouseMove = (e: MouseEvent) => {
        if (!drawingRef.current) return;
        extendStroke(clientToCanvas(canvas, e.clientX, e.clientY));
      };
      const onMouseUp = () => endStroke();

      const onTouchStart = (e: TouchEvent) => {
        e.preventDefault();
        const t = e.touches[0];
        if (!t) return;
        startStroke(clientToCanvas(canvas, t.clientX, t.clientY));
      };
      const onTouchMove = (e: TouchEvent) => {
        e.preventDefault();
        const t = e.touches[0];
        if (!t || !drawingRef.current) return;
        extendStroke(clientToCanvas(canvas, t.clientX, t.clientY));
      };
      const onTouchEnd = () => endStroke();

      canvas.addEventListener('mousedown', onMouseDown);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      canvas.addEventListener('touchstart', onTouchStart, { passive: false });
      canvas.addEventListener('touchmove', onTouchMove, { passive: false });
      canvas.addEventListener('touchend', onTouchEnd);

      return () => {
        canvas.removeEventListener('mousedown', onMouseDown);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
        canvas.removeEventListener('touchstart', onTouchStart);
        canvas.removeEventListener('touchmove', onTouchMove);
        canvas.removeEventListener('touchend', onTouchEnd);
      };
    }, [startStroke, extendStroke, endStroke]);

    return (
      <div className={className}>
        <div className="overflow-hidden rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 p-2">
          <canvas
            ref={canvasRef}
            width={CANVAS_W}
            height={CANVAS_H}
            className="block w-full max-w-full cursor-crosshair touch-none rounded bg-white"
            style={{ height: CANVAS_H }}
            aria-label="Signature drawing area"
          />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <Button type="button" variant="outline" size="sm" onClick={clearCanvas}>
            <Eraser className="mr-1.5 h-4 w-4" />
            Clear
          </Button>
          <span className="inline-flex items-center gap-1">
            <PenLine className="h-3.5 w-3.5" />
            Draw with mouse or finger
          </span>
        </div>
      </div>
    );
  },
);
