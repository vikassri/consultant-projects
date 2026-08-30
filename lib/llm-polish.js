'use strict'

const FIELD_PROMPTS = {
  notes: {
    label: 'background notes',
    instruction: `Rewrite as concise professional background notes for a consulting resume portfolio.
Highlight focus areas, certifications, and solution specialties clearly.
Keep first person or neutral professional tone. 2-4 sentences unless input is longer.`,
  },
  useCase: {
    label: 'use case / business problem',
    instruction: `Rewrite as a clear, professional description of the customer's business problem and use case.
Explain the "why" in language suitable for proposals and staffing profiles.
Be specific but do not invent facts not present in the original text.`,
  },
  responsibilities: {
    label: 'project responsibilities',
    instruction: `Rewrite as a polished, detailed description of what the consultant did on this engagement.
Use strong action-oriented language suitable for a resume or proposal credential.
Preserve all factual details (technologies, deliverables, scope). Do not invent work that was not mentioned.
Prefer 1-3 short paragraphs or clear sentences — readable and explainable to a non-technical stakeholder.`,
  },
  skillsTools: {
    label: 'skills and tools',
    instruction: `Rewrite as a clean, professional list or prose summary of skills, platforms, and tools used.
Group related items logically (e.g. platform, data, cloud, AI).
Use industry-standard names. Do not add tools not mentioned in the original.`,
  },
}

const guardrails = require('./polish-guardrails')

function getLlmConfig() {
  const apiKey = process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY || ''
  if (!apiKey) {
    const error = new Error('LLM is not configured. Set GROQ_API_KEY or OPENAI_API_KEY in server environment.')
    error.statusCode = 503
    throw error
  }

  const hasGroq = Boolean(process.env.GROQ_API_KEY)
  const defaultBase = hasGroq ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1'
  const baseUrl = (process.env.LLM_API_BASE || process.env.HEADROOM_PROXY_URL || defaultBase).replace(/\/$/, '')
  const model =
    process.env.LLM_MODEL ||
    process.env.GROQ_MODEL ||
    process.env.OPENAI_MODEL ||
    (hasGroq ? 'llama-3.1-8b-instant' : 'gpt-4o-mini')

  return { apiKey, baseUrl, model }
}

function buildMessages({ fieldType, text, context = {} }) {
  const field = FIELD_PROMPTS[fieldType]
  if (!field) {
    const error = new Error(`Unknown field type "${fieldType}".`)
    error.statusCode = 400
    throw error
  }

  const contextLines = []
  if (context.projectName) contextLines.push(`Project: ${context.projectName}`)
  if (context.customerName) contextLines.push(`Customer: ${context.customerName}`)
  if (context.category) contextLines.push(`Category: ${context.category}`)
  if (context.primaryGeo) contextLines.push(`Geo: ${context.primaryGeo}`)

  const contextBlock = contextLines.length
    ? `\n\nEngagement context (use only to inform tone, do not invent details):\n${contextLines.join('\n')}`
    : ''

  return [
    {
      role: 'system',
      content: `You are an expert technical resume writer for enterprise data and AI consulting (Cloudera/CDP, cloud, on-prem, NiFi, ETL, Data Lake, GenAI).
Your task: improve the consultant's draft ${field.label} text.

Rules:
- ${field.instruction}
- Return ONLY the rewritten text — no preamble, quotes, markdown headers, or bullet labels unless bullets help readability.
- Never fabricate customers, dates, technologies, or outcomes.`,
    },
    {
      role: 'user',
      content: `Draft to improve:${contextBlock}\n\n---\n${text.trim()}\n---`,
    },
  ]
}

async function polishText(payload, headers = {}) {
  const fieldType = String(payload.fieldType || '').trim()
  const sessionToken = String(payload.sessionToken || '').trim()
  const context = payload.context && typeof payload.context === 'object' ? payload.context : {}

  const validated = guardrails.validatePolishRequest({
    sessionToken,
    fieldType,
    text: payload.text,
    headers,
  })

  const { apiKey, baseUrl, model } = getLlmConfig()
  const messages = buildMessages({ fieldType, text: validated.trimmed, context })

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages,
      temperature: 0.4,
      max_tokens: 1200,
    }),
  })

  const data = await response.json().catch(() => ({}))

  if (!response.ok) {
    const message = data?.error?.message || `LLM request failed (${response.status})`
    const error = new Error(message)
    error.statusCode = response.status >= 500 ? 502 : 400
    throw error
  }

  const polished = String(data?.choices?.[0]?.message?.content || '').trim()
  if (!polished) {
    const error = new Error('LLM returned an empty response. Try again.')
    error.statusCode = 502
    throw error
  }

  const credit = guardrails.consumePolishCredit(validated.session, {
    fieldType,
    fKey: validated.fKey,
    currentHash: validated.currentHash,
    now: validated.now,
  })

  return {
    polished,
    fieldType,
    model,
    sessionToken: credit.sessionToken,
    remaining: credit.remaining,
  }
}

function isPolishConfigured() {
  return Boolean(process.env.GROQ_API_KEY || process.env.OPENAI_API_KEY)
}

function getPolishStatus(sessionToken, headers = {}) {
  if (!isPolishConfigured()) {
    return { enabled: false }
  }
  return guardrails.getPublicLimits(sessionToken, headers)
}

module.exports = {
  polishText,
  isPolishConfigured,
  getPolishStatus,
  FIELD_PROMPTS,
}
