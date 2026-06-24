# ai-vue-backend

Express + DeepSeek 心理咨询 AI 助手后端服务。

## 技术栈

- Node.js (ESM)
- Express 4
- uuid
- CORS

## 目录结构

```
ai-vue-backend/
├── src/
│   ├── index.js    # 入口，路由 & 中间件
│   └── db.js       # JSON 文件存储封装
├── data.json       # 运行时数据（不入库，已在 .gitignore）
├── package.json
└── .gitignore
```

## 本地启动

```bash
npm install
npm run dev      # 等同 npm start，使用 node src/index.js
```

默认监听 `http://localhost:3000`，需要 DeepSeek API Key 时通过环境变量配置（参考 `.env`）。

## 接口概览

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | /api/sessions | 创建会话 |
| GET  | /api/sessions | 会话列表 |
| GET  | /api/sessions/:id/messages | 会话消息历史 |
| POST | /api/sessions/:id/messages | 用户提问（SSE 流式回复） |
| POST | /api/sessions/:id/mood | 情绪评分 |
| ...  | ... | 其余参考 src/index.js |

## 数据存储

使用本地 `data.json` 持久化，重启后数据保留；适合 demo / 个人项目。
