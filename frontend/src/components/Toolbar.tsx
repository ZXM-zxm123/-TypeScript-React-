import React from 'react';
import type { DrawingTool } from '../types';

interface ToolbarProps {
  tool: DrawingTool;
  onToolChange: (tool: DrawingTool) => void;
  onClear: () => void;
  onExport: () => void;
  onSaveHistory: () => void;
  disabled?: boolean;
}

const COLORS = [
  '#000000', '#ffffff', '#ff0000', '#00ff00', '#0000ff',
  '#ffff00', '#ff00ff', '#00ffff', '#ff8800', '#8800ff',
  '#888888', '#cccccc'
];

const STROKE_WIDTHS = [1, 2, 4, 6, 10, 16, 24];

export const Toolbar: React.FC<ToolbarProps> = ({
  tool,
  onToolChange,
  onClear,
  onExport,
  onSaveHistory,
  disabled = false
}) => {
  const handleToolTypeChange = (type: 'pen' | 'eraser') => {
    onToolChange({ ...tool, type });
  };

  const handleColorChange = (color: string) => {
    onToolChange({ ...tool, color, type: 'pen' });
  };

  const handleStrokeWidthChange = (strokeWidth: number) => {
    onToolChange({ ...tool, strokeWidth });
  };

  return (
    <div className="toolbar">
      <div className="toolbar-section">
        <span className="toolbar-label">工具</span>
        <div className="tool-buttons">
          <button
            className={`tool-button ${tool.type === 'pen' ? 'active' : ''}`}
            onClick={() => handleToolTypeChange('pen')}
            disabled={disabled}
            title="画笔"
          >
            ✏️
          </button>
          <button
            className={`tool-button ${tool.type === 'eraser' ? 'active' : ''}`}
            onClick={() => handleToolTypeChange('eraser')}
            disabled={disabled}
            title="橡皮擦"
          >
            🧹
          </button>
        </div>
      </div>

      <div className="toolbar-section">
        <span className="toolbar-label">颜色</span>
        <div className="color-picker">
          {COLORS.map(color => (
            <button
              key={color}
              className={`color-swatch ${tool.color === color && tool.type === 'pen' ? 'active' : ''}`}
              style={{ backgroundColor: color, border: color === '#ffffff' ? '1px solid #ccc' : 'none' }}
              onClick={() => handleColorChange(color)}
              disabled={disabled}
              title={color}
            />
          ))}
        </div>
      </div>

      <div className="toolbar-section">
        <span className="toolbar-label">粗细</span>
        <div className="stroke-widths">
          {STROKE_WIDTHS.map(width => (
            <button
              key={width}
              className={`stroke-width-button ${tool.strokeWidth === width ? 'active' : ''}`}
              onClick={() => handleStrokeWidthChange(width)}
              disabled={disabled}
              title={`${width}px`}
            >
              <span
                style={{
                  width: `${Math.min(width * 2, 20)}px`,
                  height: `${Math.min(width * 2, 20)}px`,
                  borderRadius: '50%',
                  backgroundColor: '#333'
                }}
              />
            </button>
          ))}
        </div>
      </div>

      <div className="toolbar-section actions">
        <button
          className="action-button clear"
          onClick={onClear}
          disabled={disabled}
          title="清空画布"
        >
          清空
        </button>
        <button
          className="action-button export"
          onClick={onExport}
          disabled={disabled}
          title="导出 PNG"
        >
          导出
        </button>
        <button
          className="action-button save"
          onClick={onSaveHistory}
          disabled={disabled}
          title="保存到历史记录"
        >
          保存
        </button>
      </div>
    </div>
  );
};
