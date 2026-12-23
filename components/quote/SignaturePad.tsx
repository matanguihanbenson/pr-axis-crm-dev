"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent } from "react";
import { Button } from "@/components/ui/Button";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";

type Point = { x: number; y: number };

/**
 * A signature box for the customer's page. A finger or the mouse draws on a
 * canvas, and a typed name draws the same kind of image for anyone who cannot
 * draw. The image is a PNG data URL the accept action stores with the name.
 */
export function SignaturePad({
  typedName,
  onChange,
}: {
  typedName: string;
  onChange: (next: string | null) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const strokesRef = useRef<Point[][]>([]);
  const drawingRef = useRef(false);
  const [mode, setMode] = useState<"draw" | "type">("draw");
  const [hasInk, setHasInk] = useState(false);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;
    const ratio = canvas.width / Math.max(1, canvas.clientWidth);

    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#111111";
    context.lineWidth = 2 * ratio;
    context.lineCap = "round";
    context.lineJoin = "round";

    for (const stroke of strokesRef.current) {
      const [first, ...rest] = stroke;
      if (!first) continue;
      context.beginPath();
      context.moveTo(first.x, first.y);
      for (const point of rest) context.lineTo(point.x, point.y);
      context.stroke();
    }

    if (mode === "type" && typedName.trim()) {
      context.fillStyle = "#111111";
      context.font = `italic ${Math.round(canvas.height * 0.34)}px "Segoe Script", "Bradley Hand", cursive`;
      context.textBaseline = "middle";
      context.fillText(typedName.trim(), canvas.width * 0.06, canvas.height * 0.55);
    }
  }, [mode, typedName]);

  const resize = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * ratio));
    const height = Math.max(1, Math.round(canvas.clientHeight * ratio));
    if (canvas.width === width && canvas.height === height) {
      paint();
      return;
    }
    canvas.width = width;
    canvas.height = height;
    paint();
  }, [paint]);

  useEffect(() => {
    resize();
  }, [resize]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => resize());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [resize]);

  useEffect(() => {
    if (mode !== "type") return;
    paint();
    const canvas = canvasRef.current;
    onChange(typedName.trim() && canvas ? canvas.toDataURL("image/png") : null);
  }, [mode, typedName, paint, onChange]);

  function pointFrom(event: PointerEvent<HTMLCanvasElement>): Point | null {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return null;
    return {
      x: (event.clientX - rect.left) * (canvas.width / rect.width),
      y: (event.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  function startStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (mode !== "draw") return;
    const point = pointFrom(event);
    if (!point) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drawingRef.current = true;
    strokesRef.current = [...strokesRef.current, [point]];
    paint();
  }

  function extendStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current || mode !== "draw") return;
    const point = pointFrom(event);
    if (!point) return;
    const strokes = strokesRef.current;
    const current = strokes[strokes.length - 1];
    if (!current) return;
    current.push(point);
    paint();
  }

  function endStroke(event: PointerEvent<HTMLCanvasElement>) {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const canvas = canvasRef.current;
    const inked = strokesRef.current.some((stroke) => stroke.length > 1);
    setHasInk(inked);
    onChange(inked && canvas ? canvas.toDataURL("image/png") : null);
  }

  function clear() {
    strokesRef.current = [];
    setHasInk(false);
    paint();
    onChange(null);
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="text-sm font-medium text-ink">{QUOTE_CUSTOMER.signatureLabel}</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="min-h-11"
          onClick={() => setMode((current) => (current === "draw" ? "type" : "draw"))}
        >
          {mode === "draw" ? QUOTE_CUSTOMER.useTyped : QUOTE_CUSTOMER.useDrawn}
        </Button>
      </div>
      <canvas
        ref={canvasRef}
        aria-label={QUOTE_CUSTOMER.signatureLabel}
        role="img"
        className="h-36 w-full touch-none rounded-control border border-hairline bg-white"
        onPointerDown={startStroke}
        onPointerMove={extendStroke}
        onPointerUp={endStroke}
        onPointerCancel={endStroke}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-muted">{QUOTE_CUSTOMER.signatureHint}</p>
        {mode === "draw" ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="min-h-11"
            disabled={!hasInk}
            onClick={clear}
          >
            {QUOTE_CUSTOMER.clearSignature}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
