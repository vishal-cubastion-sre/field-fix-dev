import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Download, Eraser, PenLine } from "lucide-react";
import { Button } from "../ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/card";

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

/**
 * Standalone POC: mouse / touch signature → PNG → preview in mock cover-letter cells.
 * Route: /poc/signature (no backend; proves draw + export works in the browser).
 */
export function SignaturePocPage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<Point | null>(null);

  const [pngDataUrl, setPngDataUrl] = useState<string | null>(null);
  const [pngBytes, setPngBytes] = useState<number | null>(null);
  const [hasStroke, setHasStroke] = useState(false);

  const getCtx = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.strokeStyle = "#111827";
    ctx.lineWidth = 2.2;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    return ctx;
  }, []);

  const clearCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = getCtx();
    if (!canvas || !ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = "#111827";
    setHasStroke(false);
    setPngDataUrl(null);
    setPngBytes(null);
  }, [getCtx]);

  useEffect(() => {
    clearCanvas();
  }, [clearCanvas]);

  const drawLine = useCallback(
    (from: Point, to: Point) => {
      const ctx = getCtx();
      if (!ctx) return;
      ctx.beginPath();
      ctx.moveTo(from.x, from.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
      setHasStroke(true);
    },
    [getCtx],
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

  const capturePng = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !hasStroke) return;
    const dataUrl = canvas.toDataURL("image/png");
    setPngDataUrl(dataUrl);
    const base64 = dataUrl.split(",")[1] ?? "";
    setPngBytes(Math.round((base64.length * 3) / 4));
  }, [hasStroke]);

  const downloadPng = useCallback(() => {
    if (!pngDataUrl) return;
    const a = document.createElement("a");
    a.href = pngDataUrl;
    a.download = `signature-poc-${Date.now()}.png`;
    a.click();
  }, [pngDataUrl]);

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

    canvas.addEventListener("mousedown", onMouseDown);
    window.addEventListener("mousemove", onMouseMove);
    window.addEventListener("mouseup", onMouseUp);
    canvas.addEventListener("touchstart", onTouchStart, { passive: false });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);

    return () => {
      canvas.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("mousemove", onMouseMove);
      window.removeEventListener("mouseup", onMouseUp);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
    };
  }, [startStroke, extendStroke, endStroke]);

  const mockSlots = [
    { label: "FA staff", step: 1 },
    { label: "PST L4", step: 2 },
    { label: "QMM L4", step: 3 },
    { label: "QMM L3", step: 4 },
  ];

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 pb-16 sm:p-6">
      <div className="flex flex-wrap items-center gap-3">
        <Button variant="ghost" size="sm" className="pl-0 text-[#D80C0C] hover:bg-red-50" asChild>
          <Link to="/dashboard">
            <ArrowLeft className="mr-1 h-4 w-4" />
            Back
          </Link>
        </Button>
        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
          POC only
        </span>
      </div>

      <div>
        <h1 className="text-2xl font-bold text-slate-900">Signature draw POC</h1>
        <p className="mt-1 text-sm text-slate-600">
          Alag screen — mouse ya finger se sign karo, PNG banao, neeche cover-letter jaisi cell mein dekho.
          Backend abhi nahi; sirf prove karna hai ki browser mein ho sakta hai.
        </p>
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <PenLine className="h-4 w-4" />
            Draw signature
          </CardTitle>
          <CardDescription>White box par drag karo (desktop = mouse, tablet = finger).</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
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
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={clearCanvas}>
              <Eraser className="mr-1.5 h-4 w-4" />
              Clear
            </Button>
            <Button type="button" size="sm" onClick={capturePng} disabled={!hasStroke}>
              Capture PNG
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={downloadPng} disabled={!pngDataUrl}>
              <Download className="mr-1.5 h-4 w-4" />
              Download PNG
            </Button>
          </div>
          {pngDataUrl && (
            <p className="text-xs text-slate-500">
              PNG ready — approx. <strong>{pngBytes?.toLocaleString() ?? "—"}</strong> bytes (API par base64 bhej sakte ho).
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Mock cover letter cells</CardTitle>
          <CardDescription>
            Real flow mein har approve step par alag sign hoga; POC mein same sign sab slots mein dikha rahe hain.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {mockSlots.map(({ label, step }) => (
              <div
                key={step}
                className="flex min-h-[88px] flex-col rounded-lg border border-black bg-white p-2 text-center"
              >
                <span className="text-[10px] font-bold uppercase tracking-tight text-slate-700">{label}</span>
                <div className="mt-1 flex flex-1 items-center justify-center border border-dashed border-slate-200 bg-slate-50/50">
                  {pngDataUrl ? (
                    <img src={pngDataUrl} alt={`Signature preview step ${step}`} className="max-h-14 max-w-full object-contain" />
                  ) : (
                    <span className="text-[10px] text-slate-400">No sign yet</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      <p className="text-center text-xs text-slate-400">
        URL: <code className="rounded bg-slate-100 px-1">/poc/signature</code>
      </p>
    </div>
  );
}
