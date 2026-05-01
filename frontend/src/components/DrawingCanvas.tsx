import React, { useRef, useEffect, useCallback, forwardRef, useImperativeHandle } from 'react';
import { CanvasRenderer } from '../utils/canvasRenderer';
import type { Point, DrawPath, CanvasConfig, DrawingTool } from '../types';

export interface DrawingCanvasRef {
  clear: () => void;
  exportImage: () => string;
  getCanvas: () => HTMLCanvasElement;
  addPath: (path: DrawPath) => void;
  getRenderer: () => CanvasRenderer | null;
}

interface DrawingCanvasProps {
  width?: number;
  height?: number;
  backgroundColor?: string;
  tool: DrawingTool;
  onPathComplete?: (path: DrawPath) => void;
  disabled?: boolean;
  className?: string;
}

const DEFAULT_CONFIG: CanvasConfig = {
  width: 800,
  height: 600,
  backgroundColor: '#ffffff'
};

export const DrawingCanvas = forwardRef<DrawingCanvasRef, DrawingCanvasProps>((props, ref) => {
  const {
    width = DEFAULT_CONFIG.width,
    height = DEFAULT_CONFIG.height,
    backgroundColor = DEFAULT_CONFIG.backgroundColor,
    tool,
    onPathComplete,
    disabled = false,
    className = ''
  } = props;

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<CanvasRenderer | null>(null);
  const isDrawingRef = useRef(false);

  const getCanvasPoint = useCallback((e: React.MouseEvent | React.TouchEvent): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    let clientX: number, clientY: number;

    if ('touches' in e) {
      e.preventDefault();
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }

    const scaleX = width / rect.width;
    const scaleY = height / rect.height;

    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY,
      pressure: 'pressure' in e ? (e as unknown as { pressure: number }).pressure : 1
    };
  }, [width, height]);

  const handleStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (disabled || !rendererRef.current) return;

    isDrawingRef.current = true;
    const point = getCanvasPoint(e);

    rendererRef.current.startPath(
      point,
      tool.type === 'eraser' ? '#ffffff' : tool.color,
      tool.strokeWidth,
      tool.type
    );
  }, [disabled, tool, getCanvasPoint]);

  const handleMove = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawingRef.current || disabled || !rendererRef.current) return;

    const point = getCanvasPoint(e);
    rendererRef.current.continuePath(point);
  }, [disabled, getCanvasPoint]);

  const handleEnd = useCallback(() => {
    if (!isDrawingRef.current || !rendererRef.current) return;

    isDrawingRef.current = false;
    const path = rendererRef.current.endPath();

    if (path && onPathComplete) {
      onPathComplete(path);
    }
  }, [onPathComplete]);

  useImperativeHandle(ref, () => ({
    clear: () => {
      if (rendererRef.current) {
        rendererRef.current.clear();
      }
    },
    exportImage: (): string => {
      if (!rendererRef.current) return '';
      return rendererRef.current.toDataURL('image/png');
    },
    getCanvas: (): HTMLCanvasElement => {
      return canvasRef.current!;
    },
    addPath: (path: DrawPath) => {
      if (rendererRef.current) {
        rendererRef.current.addPath(path);
      }
    },
    getRenderer: (): CanvasRenderer | null => {
      return rendererRef.current;
    }
  }));

  useEffect(() => {
    if (!canvasRef.current) return;

    rendererRef.current = new CanvasRenderer(canvasRef.current, {
      width,
      height,
      backgroundColor
    });

    return () => {
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setConfig({ backgroundColor });
    }
  }, [backgroundColor]);

  return (
    <canvas
      ref={canvasRef}
      className={`drawing-canvas ${className}`}
      style={{
        cursor: tool.type === 'eraser' ? 'crosshair' : 'crosshair',
        touchAction: 'none'
      }}
      onMouseDown={handleStart}
      onMouseMove={handleMove}
      onMouseUp={handleEnd}
      onMouseLeave={handleEnd}
      onTouchStart={handleStart}
      onTouchMove={handleMove}
      onTouchEnd={handleEnd}
    />
  );
});

DrawingCanvas.displayName = 'DrawingCanvas';
