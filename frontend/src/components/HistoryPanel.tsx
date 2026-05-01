import React from 'react';
import type { DrawingHistory } from '../types';

interface HistoryPanelProps {
  history: DrawingHistory[];
  onSelect?: (item: DrawingHistory) => void;
  onDelete?: (id: string) => void;
  isLoading?: boolean;
}

export const HistoryPanel: React.FC<HistoryPanelProps> = ({
  history,
  onSelect,
  onDelete,
  isLoading = false
}) => {
  const formatDate = (timestamp: number): string => {
    const date = new Date(timestamp);
    return date.toLocaleString('zh-CN', {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

  const handleDelete = (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    onDelete?.(id);
  };

  return (
    <div className="history-panel">
      <div className="history-panel-header">
        <h3>历史记录</h3>
        <span className="history-count">{history.length} 张</span>
      </div>

      {isLoading ? (
        <div className="history-loading">
          <div className="spinner"></div>
          <span>生成缩略图中...</span>
        </div>
      ) : history.length === 0 ? (
        <div className="history-empty">
          <div className="empty-icon">🖼️</div>
          <p>还没有保存的画作</p>
          <p className="empty-hint">点击"保存"按钮将当前画布保存到历史记录</p>
        </div>
      ) : (
        <div className="history-grid">
          {history.map((item) => (
            <div
              key={item.id}
              className="history-item"
              onClick={() => onSelect?.(item)}
            >
              <div className="history-thumbnail">
                <img src={item.thumbnail} alt="历史画作" />
              </div>
              <div className="history-info">
                <span className="history-date">{formatDate(item.createdAt)}</span>
                {onDelete && (
                  <button
                    className="history-delete"
                    onClick={(e) => handleDelete(e, item.id)}
                    title="删除"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
