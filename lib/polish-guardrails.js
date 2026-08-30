'use strict'

const crypto = require('crypto')

const DEFAULTS = {
  maxPerSession: 5,
  maxPerField: 2,
  cooldownMs: 8000,
  maxPerHourIp: 40,
  sessionTtlMs: 4 * 60 * 60 * 1000,
  minWords: 4,
  minChars: 20,
  maxChars: 6000,
  maxRepeatCharRatio: 0.45,
}

const FIELD_MINIMUMS = {
  notes: { minWords: 2, minChars: 10 },
}

function envInt(name, fallback) {
  const value = Number(process.env[name])
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function getLimits() {
  return {
    maxPerSession: envInt('POLISH_MAX_PER_SESSION', DEFAULTS.maxPerSession),
    maxPerField: envInt('POLISH_MAX_PER_FIELD', DEFAULTS.maxPerField),
    cooldownMs: envInt('POLISH_COOLDOWN_MS', DEFAULTS.cooldownMs),
    maxPerHourIp: envInt('POLISH_MAX_PER_HOUR_IP', DEFAULTS.maxPerHourIp),
    sessionTtlMs: envInt('POLISH_SESSION_TTL_MS', DEFAULTS.sessionTtlMs),
    minWords: envInt('POLISH_MIN_WORDS', DEFAULTS.minWords),
    minChars: envInt('POLISH_MIN_CHARS', DEFAULTS.minChars),
    maxChars: DEFAULTS.maxChars,
  }
}

function getSigningSecret() {
  return (
    process.env.POLISH_SIGNING_SECRET ||
    process.env.ADMIN_TOKEN ||
    process.env.SUPABASE_SECRET_KEY ||
    'dev-polish-secret-change-me'
  )
}

function hashText(text) {
  return crypto.createHash('sha256').update(text.trim()).digest('hex').slice(0, 16)
}

function hashIp(ip) {
  return crypto.createHash('sha256').update(`${getSigningSecret()}:${ip}`).digest('hex').slice(0, 12)
}

function extractClientIp(headers = {}) {
  const forwarded = headers['x-forwarded-for'] || headers['X-Forwarded-For'] || ''
  if (forwarded) return String(forwarded).split(',')[0].trim()
  return (
    headers['x-nf-client-connection-ip'] ||
    headers['X-Nf-Client-Connection-Ip'] ||
    headers['x-real-ip'] ||
    headers['X-Real-Ip'] ||
    'unknown'
  )
}

function countWords(text) {
  return text.trim().split(/\s+/).filter(Boolean).length
}

function repeatCharRatio(text) {
  if (!text.length) return 0
  const counts = {}
  for (const char of text) {
    counts[char] = (counts[char] || 0) + 1
  }
  const max = Math.max(...Object.values(counts))
  return max / text.length
}

function getFieldMinimums(fieldType) {
  const limits = getLimits()
  const field = FIELD_MINIMUMS[fieldType]
  return {
    minWords: field?.minWords ?? limits.minWords,
    minChars: field?.minChars ?? limits.minChars,
  }
}

function getPublicFieldLimits() {
  const limits = getLimits()
  return {
    notes: getFieldMinimums('notes'),
    default: { minWords: limits.minWords, minChars: limits.minChars },
  }
}

function isLowQualityText(text, fieldType = '') {
  const trimmed = text.trim()
  const { minChars, minWords } = getFieldMinimums(fieldType)

  if (trimmed.length < minChars) {
    return `Enter at least ${minChars} meaningful characters before polishing.`
  }

  if (countWords(trimmed) < minWords) {
    return `Add at least ${minWords} words before polishing.`
  }

  if (repeatCharRatio(trimmed) > DEFAULTS.maxRepeatCharRatio) {
    return 'Text looks like spam or filler. Please write a real description.'
  }

  if (/(.)\1{8,}/.test(trimmed)) {
    return 'Please remove repeated characters and enter a real description.'
  }

  return null
}

function signPayload(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url')
  const sig = crypto.createHmac('sha256', getSigningSecret()).update(body).digest('base64url')
  return `${body}.${sig}`
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null
  const [body, sig] = token.split('.')
  if (!body || !sig) return null

  const expected = crypto.createHmac('sha256', getSigningSecret()).update(body).digest('base64url')
  if (sig.length !== expected.length) return null
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null

  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8'))
  } catch {
    return null
  }
}

function createSessionToken(ip) {
  const limits = getLimits()
  const now = Date.now()
  return signPayload({
    v: 1,
    iat: now,
    exp: now + limits.sessionTtlMs,
    ip: hashIp(ip),
    total: 0,
    hourWindowStart: now,
    hourCount: 0,
    lastAt: 0,
    fields: {},
  })
}

function fieldKey(fieldType, text) {
  return `${fieldType}:${hashText(text)}`
}

function buildGuardrailError(message, statusCode = 429, extra = {}) {
  const error = new Error(message)
  error.statusCode = statusCode
  Object.assign(error, extra)
  return error
}

function validatePolishRequest({ sessionToken, fieldType, text, headers = {} }) {
  const limits = getLimits()
  const trimmed = String(text || '').trim()
  const ip = extractClientIp(headers)

  const validFields = new Set(['notes', 'useCase', 'responsibilities', 'skillsTools'])
  if (!validFields.has(fieldType)) {
    throw buildGuardrailError('Invalid polish field.', 400)
  }

  if (trimmed.length > limits.maxChars) {
    throw buildGuardrailError(`Text exceeds ${limits.maxChars} characters.`, 400)
  }

  const qualityError = isLowQualityText(trimmed, fieldType)
  if (qualityError) {
    throw buildGuardrailError(qualityError, 400)
  }

  let session = verifyToken(sessionToken)
  if (!session || session.v !== 1) {
    throw buildGuardrailError('Invalid or missing polish session. Refresh the page and try again.', 401, {
      refreshSession: true,
    })
  }

  const now = Date.now()
  if (now > session.exp) {
    throw buildGuardrailError('Polish session expired. Refresh the page to continue.', 401, {
      refreshSession: true,
    })
  }

  if (session.ip !== hashIp(ip)) {
    throw buildGuardrailError('Polish session mismatch. Refresh the page.', 403, {
      refreshSession: true,
    })
  }

  if (now - session.hourWindowStart > 60 * 60 * 1000) {
    session.hourWindowStart = now
    session.hourCount = 0
  }

  if (session.hourCount >= limits.maxPerHourIp) {
    throw buildGuardrailError(
      'Hourly polish limit reached. Please finish your submission or try again later.',
      429,
      { retryAfterMs: session.hourWindowStart + 60 * 60 * 1000 - now }
    )
  }

  if (session.total >= limits.maxPerSession) {
    throw buildGuardrailError(
      `You have used all ${limits.maxPerSession} polish credits for this session. Edit text manually or submit your form.`,
      429
    )
  }

  const fKey = fieldKey(fieldType, trimmed)
  const fieldUses = session.fields[fKey] || 0
  if (fieldUses >= limits.maxPerField) {
    throw buildGuardrailError(
      'This exact text was already polished. Edit it first, then polish again (max 2 times per version).',
      429
    )
  }

  const lastHash = session.lastFieldHashes?.[fieldType]
  const currentHash = hashText(trimmed)
  if (lastHash === currentHash && (session.fields[`${fieldType}:${lastHash}`] || 0) > 0) {
    throw buildGuardrailError(
      'Change your text before polishing again on this field.',
      429
    )
  }

  if (session.lastAt && now - session.lastAt < limits.cooldownMs) {
    const retryAfterMs = limits.cooldownMs - (now - session.lastAt)
    throw buildGuardrailError(
      `Please wait ${Math.ceil(retryAfterMs / 1000)} seconds before polishing again.`,
      429,
      { retryAfterMs }
    )
  }

  return { session, ip, trimmed, limits, fKey, currentHash, now }
}

function consumePolishCredit(session, { fieldType, fKey, currentHash, now }) {
  const next = {
    ...session,
    total: session.total + 1,
    hourCount: session.hourCount + 1,
    lastAt: now,
    fields: { ...session.fields, [fKey]: (session.fields[fKey] || 0) + 1 },
    lastFieldHashes: { ...(session.lastFieldHashes || {}), [fieldType]: currentHash },
  }

  const limits = getLimits()
  return {
    sessionToken: signPayload(next),
    remaining: {
      session: Math.max(0, limits.maxPerSession - next.total),
      cooldownMs: limits.cooldownMs,
      maxPerField: limits.maxPerField,
    },
  }
}

function getPublicLimits(sessionToken, headers = {}) {
  const limits = getLimits()
  const ip = extractClientIp(headers)
  let session = verifyToken(sessionToken)

  if (!session) {
    const fresh = createSessionToken(ip)
    session = verifyToken(fresh)
    return {
      enabled: true,
      sessionToken: fresh,
      limits: {
        maxPerSession: limits.maxPerSession,
        maxPerField: limits.maxPerField,
        cooldownMs: limits.cooldownMs,
        minChars: limits.minChars,
        minWords: limits.minWords,
        fieldLimits: getPublicFieldLimits(),
      },
      remaining: {
        session: limits.maxPerSession,
        cooldownMs: 0,
      },
    }
  }

  const cooldownRemaining =
    session.lastAt && Date.now() - session.lastAt < limits.cooldownMs
      ? limits.cooldownMs - (Date.now() - session.lastAt)
      : 0

  return {
    enabled: true,
    sessionToken: signPayload(session),
    limits: {
      maxPerSession: limits.maxPerSession,
      maxPerField: limits.maxPerField,
      cooldownMs: limits.cooldownMs,
      minChars: limits.minChars,
      minWords: limits.minWords,
      fieldLimits: getPublicFieldLimits(),
    },
    remaining: {
      session: Math.max(0, limits.maxPerSession - session.total),
      cooldownMs: cooldownRemaining,
    },
  }
}

module.exports = {
  getLimits,
  getFieldMinimums,
  getPublicFieldLimits,
  hashText,
  extractClientIp,
  createSessionToken,
  validatePolishRequest,
  consumePolishCredit,
  getPublicLimits,
  isLowQualityText,
}
