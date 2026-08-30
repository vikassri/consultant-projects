'use strict'

const store = require('./supabase-store')
const llmPolish = require('./llm-polish')

function parseJsonBody(body) {
  if (!body) return {}
  try {
    return JSON.parse(body)
  } catch (_) {
    const error = new Error('Invalid JSON body')
    error.statusCode = 400
    throw error
  }
}

function normalizeApiPath(pathname) {
  if (!pathname) return '/api'
  if (pathname.startsWith('/api/') || pathname === '/api') return pathname
  if (pathname.startsWith('/.netlify/functions/api')) {
    const suffix = pathname.slice('/.netlify/functions/api'.length)
    return suffix ? `/api${suffix}` : '/api'
  }
  return pathname
}

function getBearerToken(headers = {}) {
  const auth = headers.authorization || headers.Authorization || ''
  if (!auth.startsWith('Bearer ')) return ''
  return auth.slice(7).trim()
}

async function handleApiRequest({ method = 'GET', pathname = '/api', body = '', headers = {} } = {}) {
  const apiPath = normalizeApiPath(pathname)
  const httpMethod = method.toUpperCase()

  if (apiPath === '/api/submissions' && httpMethod === 'POST') {
    const payload = parseJsonBody(body)
    const submission = await store.createSubmission(payload)
    return { statusCode: 201, body: { submission } }
  }

  if (apiPath === '/api/submissions' && httpMethod === 'GET') {
    store.verifyAdminToken(getBearerToken(headers))
    const submissions = await store.getAllSubmissions()
    return { statusCode: 200, body: { submissions } }
  }

  const submissionMatch = apiPath.match(/^\/api\/submissions\/(\d+)$/)
  if (submissionMatch && httpMethod === 'GET') {
    store.verifyAdminToken(getBearerToken(headers))
    const submission = await store.getSubmissionById(Number(submissionMatch[1]))
    return { statusCode: 200, body: { submission } }
  }

  if (apiPath === '/api/health' && httpMethod === 'GET') {
    await store.verifyConnection()
    return {
      statusCode: 200,
      body: {
        ok: true,
        storage: 'supabase',
        polish: llmPolish.isPolishConfigured(),
      },
    }
  }

  if (apiPath === '/api/polish' && httpMethod === 'POST') {
    const payload = parseJsonBody(body)
    try {
      const result = await llmPolish.polishText(payload, headers)
      return { statusCode: 200, body: result }
    } catch (error) {
      const statusCode = error.statusCode || 500
      const responseBody = {
        error: error instanceof Error ? error.message : 'Polish failed',
        refreshSession: Boolean(error.refreshSession),
        retryAfterMs: error.retryAfterMs || 0,
      }
      if (error.refreshSession) {
        responseBody.sessionToken = llmPolish.getPolishStatus('', headers).sessionToken
      }
      return { statusCode, body: responseBody }
    }
  }

  if (apiPath === '/api/polish/status' && httpMethod === 'GET') {
    const sessionToken =
      headers['x-polish-session'] ||
      headers['X-Polish-Session'] ||
      ''
    const status = llmPolish.getPolishStatus(sessionToken, headers)
    return { statusCode: 200, body: status }
  }

  const error = new Error('API route not found.')
  error.statusCode = 404
  throw error
}

module.exports = {
  handleApiRequest,
  normalizeApiPath,
}
