import { readFileSync, writeFileSync, existsSync } from 'fs'
import { join, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const DATA_PATH = join(__dirname, '..', 'data.json')

function init() {
  if (!existsSync(DATA_PATH)) {
    writeFileSync(DATA_PATH, JSON.stringify({ sessions: {}, messages: {} }, null, 2), 'utf-8')
  }
  return JSON.parse(readFileSync(DATA_PATH, 'utf-8'))
}

function save(data) {
  writeFileSync(DATA_PATH, JSON.stringify(data, null, 2), 'utf-8')
}

export function getSessions(page = 1, size = 20) {
  const data = init()
  const list = Object.entries(data.sessions)
    .map(([id, s]) => ({ id, ...s }))
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))
  const total = list.length
  const offset = (page - 1) * size
  return {
    records: list.slice(offset, offset + size).map(s => ({
      id: s.id,
      sessionTitle: s.title || '',
      startedAt: s.createdAt,
    })),
    total,
  }
}

export function createSession(id, title, initialMessage) {
  const data = init()
  data.sessions[id] = { title: title || '', createdAt: new Date().toISOString() }
  if (!data.messages[id]) data.messages[id] = []
  if (initialMessage) {
    data.messages[id].push({
      role: 'user',
      content: initialMessage,
      createdAt: new Date().toISOString(),
    })
  }
  save(data)
}

export function addMessage(sessionId, role, content) {
  const data = init()
  if (!data.messages[sessionId]) data.messages[sessionId] = []
  data.messages[sessionId].push({ role, content, createdAt: new Date().toISOString() })
  save(data)
}

export function getMessages(sessionId) {
  const data = init()
  return (data.messages[sessionId] || []).map((m, i) => ({ id: i + 1, ...m }))
}

export function getLastUserMessage(sessionId) {
  const data = init()
  const msgs = data.messages[sessionId] || []
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i].role === 'user') return msgs[i]
  }
  return null
}
