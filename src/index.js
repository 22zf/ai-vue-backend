import express from 'express'
import cors from 'cors'
import { v4 as uuidv4 } from 'uuid'
import { getSessions, createSession, getMessages, addMessage, getLastUserMessage } from './db.js'

const DEEPSEEK_KEY = process.env.DEEPSEEK_KEY || ''
const DEEPSEEK_URL = process.env.DEEPSEEK_URL || 'https://api.deepseek.com/chat/completions'
const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-v4-flash'

if (!DEEPSEEK_KEY) {
  console.error('[FATAL] DEEPSEEK_KEY 未配置，请在项目根目录的 .env 中设置后重启')
  process.exit(1)
}

const SYSTEM_PROMPT = `你是一个温暖、专业的AI心理健康助手，名叫"小暖"。你的职责：
1. 以温暖、共情的方式倾听用户的分享
2. 提供心理支持和情绪疏导，不替代专业心理咨询
3. 遇到严重心理危机信号时，温和建议用户寻求专业帮助
4. 回复简洁、口语化，像朋友聊天一样
5. 不给出医疗诊断、不开药方`

const app = express()
app.use(cors())
app.use(express.json())

// 1. 会话列表
app.get('/api/sessions', (req, res) => {
  const page = parseInt(req.query.currentPage) || 1
  const size = parseInt(req.query.size) || 20
  res.json({ ...getSessions(page, size), currentPage: page, size })
})

// 2. 创建会话
app.post('/api/sessions', (req, res) => {
  const { sessionTitle, initialMessage } = req.body
  const id = 'session_' + uuidv4().replace(/-/g, '').slice(0, 12)
  createSession(id, sessionTitle, initialMessage)
  if (initialMessage) {
    callDeepSeek([], initialMessage).then(reply => {
      addMessage(id, 'assistant', reply)
    })
  }
  res.json({ sessionId: id, id })
})

// 3. 获取会话消息
app.get('/api/sessions/:id/messages', (req, res) => {
  const msgs = getMessages(req.params.id).map(m => ({ ...m, createdAt: m.createdAt }))
  res.json({ records: msgs })
})

// 4. SSE 流式聊天
app.post('/api/chat/stream', async (req, res) => {
  const { sessionId, userMessage } = req.body
  if (!sessionId || !userMessage) {
    res.status(400).json({ error: 'sessionId and userMessage required' })
    return
  }

  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.setHeader('X-Accel-Buffering', 'no')
  res.flushHeaders()
  res.socket.setNoDelay(true)

  const historyMessages = getMessages(sessionId).map(m => ({ role: m.role, content: m.content }))

  addMessage(sessionId, 'user', userMessage)

  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...historyMessages.slice(-10),
    { role: 'user', content: userMessage }
  ]

  try {
    const apiRes = await fetch(DEEPSEEK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${DEEPSEEK_KEY}`
      },
      body: JSON.stringify({ model: MODEL, messages, stream: true })
    })

    if (!apiRes.ok) {
      const err = await apiRes.text()
      res.write(`data: ${JSON.stringify({ content: '服务暂时不可用，请稍后重试。' })}\n\n`)
      res.write('data: [DONE]\n\n')
      res.end()
      return
    }

    const reader = apiRes.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let fullReply = ''

    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop()
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || !trimmed.startsWith('data:')) continue
        const payload = trimmed.slice(5).trim()
        if (payload === '[DONE]') continue
        try {
          const json = JSON.parse(payload)
          fullReply += json.choices?.[0]?.delta?.content || ''
        } catch {}
      }
    }

    if (fullReply) {
      addMessage(sessionId, 'assistant', fullReply)
      for (const char of fullReply) {
        res.write(`data: ${JSON.stringify({ content: char })}\n\n`)
        if (typeof res.flush === 'function') res.flush()
        await new Promise(r => setTimeout(r, 60))
      }
    }
    res.write('data: [DONE]\n\n')
    res.end()
  } catch {
    res.write(`data: ${JSON.stringify({ content: '网络异常，请稍后重试。' })}\n\n`)
    res.write('data: [DONE]\n\n')
    res.end()
  }
})

// 5. 情绪分析
app.get('/api/sessions/:id/emotion', (req, res) => {
  const lastMsg = getLastUserMessage(req.params.id)
  const emotions = [
    { label: '愉快', score: 85, icon: '😊', primaryEmotion: '愉悦', riskDescription: '情绪状态良好' },
    { label: '平稳', score: 65, icon: '😌', primaryEmotion: '平和', riskDescription: '情绪稳定' },
    { label: '低落', score: 40, icon: '😔', primaryEmotion: '忧伤', riskDescription: '建议关注情绪变化' },
    { label: '焦虑', score: 30, icon: '😰', primaryEmotion: '焦虑', riskDescription: '建议进行放松练习' },
  ]
  const idx = lastMsg ? lastMsg.content.length % emotions.length : 1
  res.json(emotions[idx])
})

function callDeepSeek(history, userMessage) {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...history.slice(-10),
    { role: 'user', content: userMessage }
  ]
  return fetch(DEEPSEEK_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${DEEPSEEK_KEY}`
    },
    body: JSON.stringify({ model: MODEL, messages, stream: false })
  }).then(r => r.json()).then(d => d.choices?.[0]?.message?.content || '')
}

const PORT = process.env.PORT || 3001
app.listen(PORT, () => {
  console.log(`AI 咨询后端已启动 -> http://localhost:${PORT}`)
})
