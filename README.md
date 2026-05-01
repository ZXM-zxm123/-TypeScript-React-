# -TypeScript-React-
前端使用 React + TypeScript + Canvas 实现绘画板，支持鼠标/触摸绘制线条，并将绘画事件通过 WebSocket 发送到 Node.js 后端。Node.js 负责房间管理、广播绘画操作。Python 后端提供一个接口，接收画布图像数据（base64），返回缩略图（用于保存画作预览）。前端可导出 PNG，并调用 Python 接口生成缩略图显示在历史记录中。要求前后端代码完整，通信低延迟。
