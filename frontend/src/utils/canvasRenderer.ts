import type { Point, DrawPath, CanvasConfig } from '../types';

function generateId(): string {
  return Math.random().toString(36).substring(2, 11);
}

export class CanvasRenderer {
  private ctx: CanvasRenderingContext2D;
  private config: CanvasConfig;
  private paths: DrawPath[] = [];
  private currentPath: DrawPath | null = null;

  constructor(canvas: HTMLCanvasElement, config: CanvasConfig) {
    this.config = config;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('无法获取 Canvas 上下文');
    }
    this.ctx = ctx;

    this.setupCanvas(canvas);
    this.clear();
  }

  private setupCanvas(canvas: HTMLCanvasElement): void {
    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();

    canvas.width = this.config.width * dpr;
    canvas.height = this.config.height * dpr;

    this.ctx.scale(dpr, dpr);

    canvas.style.width = `${this.config.width}px`;
    canvas.style.height = `${this.config.height}px`;
  }

  getContext(): CanvasRenderingContext2D {
    return this.ctx;
  }

  getConfig(): CanvasConfig {
    return this.config;
  }

  setConfig(config: Partial<CanvasConfig>): void {
    this.config = { ...this.config, ...config };
  }

  clear(): void {
    this.ctx.fillStyle = this.config.backgroundColor;
    this.ctx.fillRect(0, 0, this.config.width, this.config.height);
    this.paths = [];
  }

  reset(): void {
    this.clear();
    this.paths = [];
  }

  startPath(point: Point, color: string, strokeWidth: number, type: 'pen' | 'eraser'): DrawPath {
    this.currentPath = {
      id: generateId(),
      points: [point],
      color,
      strokeWidth,
      type
    };
    return this.currentPath;
  }

  continuePath(point: Point): void {
    if (!this.currentPath) return;
    this.currentPath.points.push(point);
    this.drawPathSegment(this.currentPath, this.currentPath.points.length - 2);
  }

  endPath(): DrawPath | null {
    const path = this.currentPath;
    if (path && path.points.length > 1) {
      this.paths.push(path);
    }
    this.currentPath = null;
    return path;
  }

  private drawPathSegment(path: DrawPath, startIndex: number): void {
    if (startIndex < 0 || startIndex >= path.points.length - 1) return;

    const points = path.points;
    const isEraser = path.type === 'eraser';

    this.ctx.save();

    if (isEraser) {
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.strokeStyle = path.color;
    }

    this.ctx.lineWidth = path.strokeWidth;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    this.ctx.beginPath();

    for (let i = startIndex; i < points.length; i++) {
      const point = points[i];
      const prevPoint = i > 0 ? points[i - 1] : null;
      const nextPoint = i < points.length - 1 ? points[i + 1] : null;

      if (i === 0) {
        this.ctx.moveTo(point.x, point.y);
      } else if (!nextPoint) {
        this.ctx.lineTo(point.x, point.y);
      } else if (prevPoint) {
        const xc = (prevPoint.x + point.x) / 2;
        const yc = (prevPoint.y + point.y) / 2;
        const xc2 = (point.x + nextPoint.x) / 2;
        const yc2 = (point.y + nextPoint.y) / 2;

        this.ctx.quadraticCurveTo(prevPoint.x, prevPoint.y, xc, yc);

        if (i === points.length - 2) {
          this.ctx.quadraticCurveTo(point.x, point.y, xc2, yc2);
        }
      }
    }

    this.ctx.stroke();
    this.ctx.restore();
  }

  drawPath(path: DrawPath): void {
    if (path.points.length < 2) return;

    const isEraser = path.type === 'eraser';

    this.ctx.save();

    if (isEraser) {
      this.ctx.globalCompositeOperation = 'destination-out';
      this.ctx.strokeStyle = 'rgba(0,0,0,1)';
    } else {
      this.ctx.globalCompositeOperation = 'source-over';
      this.ctx.strokeStyle = path.color;
    }

    this.ctx.lineWidth = path.strokeWidth;
    this.ctx.lineCap = 'round';
    this.ctx.lineJoin = 'round';

    if (path.points.length === 2) {
      this.ctx.beginPath();
      this.ctx.moveTo(path.points[0].x, path.points[0].y);
      this.ctx.lineTo(path.points[1].x, path.points[1].y);
      this.ctx.stroke();
    } else {
      this.ctx.beginPath();
      this.ctx.moveTo(path.points[0].x, path.points[0].y);

      for (let i = 1; i < path.points.length - 1; i++) {
        const xc = (path.points[i].x + path.points[i + 1].x) / 2;
        const yc = (path.points[i].y + path.points[i + 1].y) / 2;
        this.ctx.quadraticCurveTo(path.points[i].x, path.points[i].y, xc, yc);
      }

      this.ctx.stroke();
    }

    this.ctx.restore();
  }

  drawPaths(paths: DrawPath[]): void {
    paths.forEach(path => this.drawPath(path));
  }

  addPath(path: DrawPath): void {
    this.paths.push(path);
    this.drawPath(path);
  }

  getPaths(): DrawPath[] {
    return [...this.paths];
  }

  toDataURL(type: string = 'image/png', quality?: number): string {
    const canvas = this.ctx.canvas;
    return canvas.toDataURL(type, quality);
  }

  getCanvas(): HTMLCanvasElement {
    return this.ctx.canvas;
  }

  resize(width: number, height: number): void {
    const imageData = this.ctx.getImageData(0, 0, this.config.width, this.config.height);

    this.config.width = width;
    this.config.height = height;

    const dpr = window.devicePixelRatio || 1;
    const canvas = this.ctx.canvas;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    this.ctx.fillStyle = this.config.backgroundColor;
    this.ctx.fillRect(0, 0, width, height);
    this.ctx.putImageData(imageData, 0, 0);
  }
}
