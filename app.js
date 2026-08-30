'use strict'

const screens = {
  form: document.getElementById('screen-form'),
  success: document.getElementById('screen-success'),
  admin: document.getElementById('screen-admin'),
}

const surveyForm = document.getElementById('surveyForm')
const projectsContainer = document.getElementById('projectsContainer')
const projectTemplate = document.getElementById('projectTemplate')
const addProjectBtn = document.getElementById('addProjectBtn')
const formError = document.getElementById('formError')
const successMessage = document.getElementById('successMessage')
const submitAnotherBtn = document.getElementById('submitAnotherBtn')
const adminLink = document.getElementById('adminLink')
const adminBackBtn = document.getElementById('adminBackBtn')
const adminLoginForm = document.getElementById('adminLoginForm')
const adminTokenInput = document.getElementById('adminToken')
const adminError = document.getElementById('adminError')
const adminSummary = document.getElementById('adminSummary')
const adminTableWrap = document.getElementById('adminTableWrap')
const adminTableBody = document.getElementById('adminTableBody')
const exportCsvBtn = document.getElementById('exportCsvBtn')
const projectCounterNum = document.getElementById('projectCounterNum')
const projectCounterPlural = document.getElementById('projectCounterPlural')
const projectCounter = document.querySelector('.project-counter')
const progressFill = document.getElementById('progressFill')
const progressSteps = document.querySelectorAll('.progress-step')
const submitBtn = document.getElementById('submitBtn')

let projectCount = 0
let adminSubmissions = []
let polishEnabled = false
let polishSessionToken = sessionStorage.getItem('polishSessionToken') || ''
let polishLimits = {
  minChars: 20,
  minWords: 4,
  cooldownMs: 8000,
  maxPerSession: 5,
  fieldLimits: {
    notes: { minChars: 10, minWords: 2 },
    default: { minChars: 20, minWords: 4 },
  },
}
let polishRemaining = { session: 5, cooldownMs: 0 }
let polishCooldownTimer = null

const CONSULTANT_EMAIL_KEY = 'consultantEmail'

function countWords(text) {
  return text.trim().split(/\s+/).filter(Boolean).length
}

function savePolishSession(token) {
  if (!token) return
  polishSessionToken = token
  sessionStorage.setItem('polishSessionToken', token)
}

function getPolishMinForField(fieldType) {
  const fieldLimits = polishLimits.fieldLimits?.[fieldType] || polishLimits.fieldLimits?.default
  if (fieldLimits) return fieldLimits
  return { minChars: polishLimits.minChars, minWords: polishLimits.minWords }
}

function updatePolishCreditsUi() {
  const creditsEl = document.getElementById('polishCredits')
  if (creditsEl) {
    creditsEl.textContent = `${polishRemaining.session} polish credit${polishRemaining.session === 1 ? '' : 's'} left this session`
    creditsEl.classList.toggle('is-empty', polishRemaining.session <= 0)
  }

  const canPolish = polishEnabled && polishRemaining.session > 0 && polishRemaining.cooldownMs <= 0
  document.querySelectorAll('.btn-polish').forEach((btn) => {
    const fieldType = btn.dataset.polishType || ''
    const textarea = findPolishTextarea(btn)
    const text = textarea?.value.trim() || ''
    const mins = getPolishMinForField(fieldType)
    const meetsMin = text.length >= mins.minChars && countWords(text) >= mins.minWords
    btn.disabled = !canPolish || !meetsMin
    btn.title = !polishEnabled
      ? 'AI polish not configured on server (set GROQ_API_KEY)'
      : polishRemaining.session <= 0
        ? 'No polish credits remaining — edit manually or submit'
        : polishRemaining.cooldownMs > 0
          ? `Wait ${Math.ceil(polishRemaining.cooldownMs / 1000)}s before next polish`
          : !meetsMin
            ? `Write at least ${mins.minWords} words (${mins.minChars}+ chars) to enable polish`
            : 'Rewrite with AI to be more professional and clear'

    const hint = btn.closest('.field--polish')?.querySelector('[data-polish-min-hint]')
    if (hint) {
      hint.textContent = canPolish && !meetsMin
        ? `Polish unlocks at ${mins.minWords}+ words (${mins.minChars}+ characters).`
        : ''
      hint.classList.toggle('hidden', !canPolish || meetsMin)
    }
  })
}

function startPolishCooldown(ms) {
  polishRemaining.cooldownMs = ms
  if (polishCooldownTimer) clearInterval(polishCooldownTimer)
  updatePolishCreditsUi()
  polishCooldownTimer = setInterval(() => {
    polishRemaining.cooldownMs = Math.max(0, polishRemaining.cooldownMs - 1000)
    updatePolishCreditsUi()
    if (polishRemaining.cooldownMs <= 0) {
      clearInterval(polishCooldownTimer)
      polishCooldownTimer = null
    }
  }, 1000)
}

async function refreshPolishSession() {
  const headers = {}
  if (polishSessionToken) headers['X-Polish-Session'] = polishSessionToken

  const response = await fetch('/api/polish/status', { headers })
  const data = await response.json()

  polishEnabled = Boolean(data.enabled)
  if (data.sessionToken) savePolishSession(data.sessionToken)
  if (data.limits) {
    polishLimits = { ...polishLimits, ...data.limits }
    if (data.limits.fieldLimits) polishLimits.fieldLimits = data.limits.fieldLimits
  }
  if (data.remaining) {
    polishRemaining.session = data.remaining.session ?? polishRemaining.session
    if (data.remaining.cooldownMs > 0) startPolishCooldown(data.remaining.cooldownMs)
  }

  const introPanel = document.querySelector('.intro-panel')
  if (introPanel && !document.getElementById('polishHint')) {
    const hint = document.createElement('p')
    hint.id = 'polishHint'
    hint.className = `polish-unavailable-hint${polishEnabled ? ' hidden' : ''}`
    hint.textContent = 'Tip: Ask your admin to enable AI polish (GROQ_API_KEY) to refine paragraph fields before submitting.'
    introPanel.appendChild(hint)
  }

  if (introPanel && polishEnabled && !document.getElementById('polishCredits')) {
    const credits = document.createElement('p')
    credits.id = 'polishCredits'
    credits.className = 'polish-credits'
    credits.setAttribute('aria-live', 'polite')
    introPanel.appendChild(credits)
  }

  const hintEl = document.getElementById('polishHint')
  if (hintEl) hintEl.classList.toggle('hidden', polishEnabled)

  updatePolishCreditsUi()
}

async function checkPolishStatus() {
  try {
    await refreshPolishSession()
  } catch {
    polishEnabled = false
    updatePolishCreditsUi()
  }
}

async function handlePolishClick(button) {
  if (!polishEnabled || polishRemaining.session <= 0) return
  if (polishRemaining.cooldownMs > 0) return

  const fieldType = button.dataset.polishType
  const wrap = button.closest('.field--polish')
  const textarea = findPolishTextarea(button)
  if (!textarea || !fieldType) return

  const text = textarea.value.trim()
  const mins = getPolishMinForField(fieldType)
  if (text.length < mins.minChars || countWords(text) < mins.minWords) {
    showPolishFeedback(
      wrap,
      `Write at least ${mins.minWords} words (${mins.minChars}+ characters) before polishing.`,
      'error'
    )
    textarea.focus()
    return
  }

  const card = button.closest('.project-card')
  const context = getProjectContext(card)

  const originalText = textarea.value
  button.disabled = true
  button.classList.add('is-loading')
  hidePolishFeedback(wrap)

  try {
    const response = await fetch('/api/polish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fieldType,
        text,
        context,
        sessionToken: polishSessionToken,
      }),
    })

    const data = await response.json()

    if (data.sessionToken) savePolishSession(data.sessionToken)
    if (data.remaining) {
      polishRemaining.session = data.remaining.session ?? polishRemaining.session
      if (data.remaining.cooldownMs) startPolishCooldown(data.remaining.cooldownMs)
    }

    if (data.refreshSession && data.sessionToken) {
      savePolishSession(data.sessionToken)
    }

    if (!response.ok) {
      if (data.retryAfterMs) startPolishCooldown(data.retryAfterMs)
      updatePolishCreditsUi()
      throw new Error(data.error || 'Polish failed. Try again.')
    }

    textarea.value = data.polished.slice(0, textarea.maxLength || 6000)
    textarea.classList.add('is-polished')
    textarea.dataset.lastPolishedHash = String(data.polished.length)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
    showPolishFeedback(
      wrap,
      `Polished — ${polishRemaining.session} credit${polishRemaining.session === 1 ? '' : 's'} left. Review before submitting.`,
      'success',
      originalText
    )
    textarea.focus()
    updatePolishCreditsUi()
  } catch (error) {
    showPolishFeedback(
      wrap,
      error instanceof Error ? error.message : 'Polish failed.',
      'error'
    )
  } finally {
    button.classList.remove('is-loading')
    updatePolishCreditsUi()
  }
}

function bindPolishControls(root = document) {
  root.querySelectorAll('.btn-polish').forEach((button) => {
    if (button.dataset.polishBound) return
    button.dataset.polishBound = 'true'
    button.addEventListener('click', () => handlePolishClick(button))
  })

  root.querySelectorAll('textarea[data-polish-type]').forEach((textarea) => {
    if (textarea.dataset.polishInputBound) return
    textarea.dataset.polishInputBound = 'true'
    textarea.addEventListener('input', updatePolishCreditsUi)
  })
}

function getProjectContext(card) {
  if (!card) return {}
  return {
    projectName: card.querySelector('[data-field="projectName"]')?.value.trim() || '',
    customerName: card.querySelector('[data-field="customerName"]')?.value.trim() || '',
    technicalUseCase: card.querySelector('[data-field="technicalUseCase"]')?.value.trim() || '',
    functionalUseCase: card.querySelector('[data-field="functionalUseCase"]')?.value.trim() || '',
  }
}

function findPolishTextarea(button) {
  const wrap = button.closest('.field--polish')
  return wrap?.querySelector('textarea[data-polish-type]') || null
}

function showPolishFeedback(wrap, message, type = 'success', originalText = '') {
  const feedback = wrap?.querySelector('[data-polish-feedback]')
  if (!feedback) return

  feedback.classList.remove('hidden', 'is-success', 'is-error')
  feedback.classList.add(type === 'error' ? 'is-error' : 'is-success')

  if (type === 'success' && originalText) {
    feedback.innerHTML = `
      <span>${message}</span>
      <button type="button" class="btn-polish-revert">Revert to original</button>
    `
    feedback.querySelector('.btn-polish-revert')?.addEventListener('click', () => {
      const textarea = wrap.querySelector('textarea')
      if (textarea) {
        textarea.value = originalText
        textarea.classList.remove('is-polished')
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
      }
      feedback.classList.add('hidden')
      feedback.innerHTML = ''
    })
  } else {
    feedback.textContent = message
  }
}

function hidePolishFeedback(wrap) {
  const feedback = wrap?.querySelector('[data-polish-feedback]')
  if (feedback) {
    feedback.classList.add('hidden')
    feedback.innerHTML = ''
    feedback.classList.remove('is-success', 'is-error')
  }
}


function showScreen(name) {
  Object.entries(screens).forEach(([key, element]) => {
    element.classList.toggle('active', key === name)
  })
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

function updateProjectCounter() {
  const count = projectsContainer.querySelectorAll('.project-card').length
  projectCounterNum.textContent = String(count)
  projectCounterPlural.textContent = count === 1 ? '' : 's'
  projectCounter.classList.add('is-bump')
  setTimeout(() => projectCounter.classList.remove('is-bump'), 300)
}

function updateProgress() {
  const email = document.getElementById('employeeEmail')?.value.trim()
  const hasValidEmail = email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  const cards = projectsContainer.querySelectorAll('.project-card')
  let filledProjects = 0

  cards.forEach((card) => {
    const customer = card.querySelector('[data-field="customerName"]')?.value.trim()
    const project = card.querySelector('[data-field="projectName"]')?.value.trim()
    const isPrivate = card.querySelector('[data-field="isPrivate"]')?.checked
    if (project && (isPrivate || customer)) filledProjects += 1
  })

  let step = 0
  let fillPct = 0

  if (hasValidEmail) {
    step = 1
    fillPct = 40
  }
  if (step >= 1 && cards.length > 0) {
    step = 2
    fillPct = 40 + Math.round((filledProjects / Math.max(cards.length, 1)) * 60)
  }

  progressSteps.forEach((el, idx) => {
    el.classList.toggle('is-active', idx + 1 === step)
    el.classList.toggle('is-done', idx + 1 < step)
  })

  if (progressFill) progressFill.style.width = `${fillPct}%`
}

function updateCardPreview(card) {
  const preview = card.querySelector('[data-preview]')
  if (!preview) return
  const name = card.querySelector('[data-field="projectName"]')?.value.trim()
  const customer = card.querySelector('[data-field="customerName"]')?.value.trim()
  const isPrivate = card.querySelector('[data-field="isPrivate"]')?.checked
  if (name) {
    if (isPrivate) {
      preview.textContent = customer ? `${name} · ${customer}` : `${name} · Private`
    } else {
      preview.textContent = customer ? `${name} · ${customer}` : name
    }
    preview.classList.remove('is-empty')
  } else {
    preview.textContent = isPrivate ? 'Private project' : 'Untitled project'
    preview.classList.add('is-empty')
  }
}

function syncPrivateProjectField(card) {
  const isPrivate = card.querySelector('[data-field="isPrivate"]')?.checked
  const customerInput = card.querySelector('[data-field="customerName"]')
  const requiredMark = card.querySelector('.customer-required')

  card.classList.toggle('is-private-project', Boolean(isPrivate))
  if (customerInput) {
    customerInput.placeholder = isPrivate
      ? 'Optional — e.g. personal lab, demo, POC name'
      : 'Customer or account name'
    if (isPrivate) customerInput.removeAttribute('required')
  }
  if (requiredMark) requiredMark.classList.toggle('hidden', Boolean(isPrivate))
  updateCardPreview(card)
  updateProgress()
}

function bindCardInteractions(card) {
  const toggle = card.querySelector('.project-card__toggle')
  toggle?.addEventListener('click', () => {
    const expanded = card.dataset.expanded !== 'true'
    card.dataset.expanded = String(expanded)
    toggle.setAttribute('aria-expanded', String(expanded))
  })

  card.querySelector('.btn-remove-project')?.addEventListener('click', (event) => {
    event.stopPropagation()
    handleRemoveProject(card)
  })

  card.querySelector('[data-field="isPrivate"]')?.addEventListener('change', () => {
    syncPrivateProjectField(card)
  })

  ;['projectName', 'customerName'].forEach((field) => {
    card.querySelector(`[data-field="${field}"]`)?.addEventListener('input', () => {
      updateCardPreview(card)
      updateProgress()
    })
  })

  card.querySelector('[data-field="responsibilities"]')?.addEventListener('input', (event) => {
    const hint = card.querySelector('[data-char-for="responsibilities"]')
    if (hint) {
      const len = event.target.value.length
      hint.textContent = len > 0 ? `${len.toLocaleString()} characters` : ''
    }
    updateProgress()
  })

  card.querySelectorAll('input, textarea').forEach((input) => {
    input.addEventListener('change', updateProgress)
  })
}

function bindProjectRadioGroups(card, index) {
  const linkTypeName = `projectLinkType-${index}`
  card.querySelectorAll('[data-field="projectLinkType"]').forEach((input) => {
    input.name = linkTypeName
  })
}

function createProjectCard({ collapseOthers = false } = {}) {
  projectCount += 1
  const index = projectCount
  const fragment = projectTemplate.content.cloneNode(true)
  const card = fragment.querySelector('.project-card')
  card.dataset.projectIndex = String(index)
  card.dataset.expanded = 'true'
  card.querySelector('.project-number').textContent = String(index)
  card.querySelector('.timeline-node__num').textContent = String(index)

  bindProjectRadioGroups(card, index)

  if (collapseOthers) {
    projectsContainer.querySelectorAll('.project-card').forEach((existing) => {
      existing.dataset.expanded = 'false'
      existing.querySelector('.project-card__toggle')?.setAttribute('aria-expanded', 'false')
    })
  }

  card.classList.add('is-new')
  bindCardInteractions(card)
  bindPolishControls(card)
  projectsContainer.appendChild(fragment)
  syncPrivateProjectField(card)

  renumberProjects()
  updateRemoveButtons()
  updateProjectCounter()
  updateProgress()

  card.querySelector('[data-field="customerName"]')?.focus()
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
}

function handleRemoveProject(card) {
  const cards = projectsContainer.querySelectorAll('.project-card')
  if (cards.length <= 1) return

  card.style.transition = 'opacity 0.25s, transform 0.25s, max-height 0.35s'
  card.style.opacity = '0'
  card.style.transform = 'translateX(12px)'
  card.style.maxHeight = `${card.offsetHeight}px`

  setTimeout(() => {
    card.remove()
    renumberProjects()
    updateRemoveButtons()
    updateProjectCounter()
    updateProgress()
  }, 260)
}

function renumberProjects() {
  projectsContainer.querySelectorAll('.project-card').forEach((card, idx) => {
    const number = idx + 1
    card.querySelector('.project-number').textContent = String(number)
    card.querySelector('.timeline-node__num').textContent = String(number)
    card.dataset.projectIndex = String(number)
    bindProjectRadioGroups(card, number)
    updateCardPreview(card)
  })
  projectCount = projectsContainer.querySelectorAll('.project-card').length
}

function updateRemoveButtons() {
  const cards = projectsContainer.querySelectorAll('.project-card')
  const canRemove = cards.length > 1
  cards.forEach((card) => {
    const btn = card.querySelector('.btn-remove-project')
    if (btn) btn.disabled = !canRemove
  })
}

function getCheckedValues(card, field) {
  return Array.from(card.querySelectorAll(`[data-field="${field}"]:checked`)).map(
    (input) => input.value
  )
}

function readProjectFromCard(card) {
  const getValue = (field) => {
    const element = card.querySelector(`[data-field="${field}"]`)
    if (!element) return ''
    if (element.type === 'radio') {
      const checked = card.querySelector(`[data-field="${field}"]:checked`)
      return checked ? checked.value : ''
    }
    if (element.type === 'checkbox' && field !== 'isPrivate') return ''
    if (element.type === 'checkbox') return element.checked
    return element.value.trim()
  }

  const isPrivate = Boolean(card.querySelector('[data-field="isPrivate"]')?.checked)

  return {
    isPrivate,
    customerName: getValue('customerName'),
    projectName: getValue('projectName'),
    geo: getValue('geo'),
    cloudProvider: getValue('cloudProvider'),
    startDate: getValue('startDate'),
    endDate: getValue('endDate'),
    technicalUseCase: getValue('technicalUseCase'),
    functionalUseCase: getValue('functionalUseCase'),
    responsibilities: getValue('responsibilities'),
    clouderaEngines: getCheckedValues(card, 'clouderaEngine'),
    toolsFrameworks: getCheckedValues(card, 'toolFramework'),
    toolFrameworkOther: getValue('toolFrameworkOther'),
    sourceSystems: getCheckedValues(card, 'sourceSystem'),
    sourceSystemOther: getValue('sourceSystemOther'),
    projectLink: getValue('projectLink'),
    projectLinkType: getValue('projectLinkType'),
  }
}

function validateForm() {
  formError.textContent = ''

  const employeeEmail = document.getElementById('employeeEmail').value.trim()
  if (!employeeEmail) {
    formError.textContent = 'Please enter your work email.'
    document.getElementById('employeeEmail').focus()
    return null
  }

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(employeeEmail)) {
    formError.textContent = 'Enter a valid work email address.'
    document.getElementById('employeeEmail').focus()
    return null
  }

  const cards = projectsContainer.querySelectorAll('.project-card')
  if (!cards.length) {
    formError.textContent = 'Add at least one project.'
    return null
  }

  const projects = []
  for (const card of cards) {
    const project = readProjectFromCard(card)
    if (!project.projectName) {
      formError.textContent = 'Each project needs a name.'
      card.dataset.expanded = 'true'
      card.querySelector('.project-card__toggle')?.setAttribute('aria-expanded', 'true')
      card.querySelector('[data-field="projectName"]')?.focus()
      card.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return null
    }
    if (!project.isPrivate && !project.customerName) {
      formError.textContent = 'Enter a customer name or mark the project as private/personal.'
      card.dataset.expanded = 'true'
      card.querySelector('.project-card__toggle')?.setAttribute('aria-expanded', 'true')
      card.querySelector('[data-field="customerName"]')?.focus()
      card.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return null
    }
    projects.push(project)
  }

  localStorage.setItem(CONSULTANT_EMAIL_KEY, employeeEmail)

  return {
    employeeEmail,
    projects,
  }
}

function setSubmitLoading(isLoading) {
  submitBtn.disabled = isLoading
  submitBtn.classList.toggle('is-loading', isLoading)
}

async function handleSubmit(event) {
  event.preventDefault()
  const payload = validateForm()
  if (!payload) return

  setSubmitLoading(true)
  formError.textContent = ''

  try {
    const response = await fetch('/api/submissions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    })

    const data = await response.json()
    if (!response.ok) {
      throw new Error(data.error || 'Submission failed. Please try again.')
    }

    const count = data.submission?.projects?.length || payload.projects.length
    successMessage.textContent = `Saved ${count} project${count === 1 ? '' : 's'} for ${payload.employeeEmail}. Thank you!`
    showScreen('success')
  } catch (error) {
    formError.textContent = error instanceof Error ? error.message : 'Something went wrong.'
  } finally {
    setSubmitLoading(false)
  }
}

function resetForm() {
  surveyForm.reset()
  projectsContainer.innerHTML = ''
  projectCount = 0
  formError.textContent = ''
  createProjectCard()
  updateProgress()
}

function formatDate(isoString) {
  if (!isoString) return '—'
  return new Date(isoString).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function formatList(values) {
  if (!values?.length) return ''
  return values.join('; ')
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

const ADMIN_TOKEN_KEY = 'consultantProjectsAdminToken'

function saveAdminToken(token) {
  if (!token) return
  localStorage.setItem(ADMIN_TOKEN_KEY, token)
  sessionStorage.removeItem('adminToken')
}

function getAdminToken() {
  const stored = localStorage.getItem(ADMIN_TOKEN_KEY)
  if (stored) return stored
  const legacy = sessionStorage.getItem('adminToken')
  if (legacy) {
    saveAdminToken(legacy)
    return legacy
  }
  return ''
}

function openPortfolioPage(submissionId) {
  const token = adminTokenInput.value.trim() || getAdminToken()
  if (token) saveAdminToken(token)

  const url = new URL('portfolio.html', window.location.href)
  url.searchParams.set('id', String(submissionId))
  if (token) {
    url.hash = `token=${encodeURIComponent(token)}`
  }

  window.open(url.toString(), '_blank', 'noopener,noreferrer')
}

function renderAdminTable(submissions) {
  adminTableBody.innerHTML = submissions
    .map((submission) => {
      return `
        <tr>
          <td>${escapeHtml(submission.employeeEmail || '—')}</td>
          <td>${escapeHtml(submission.employeeName || '—')}</td>
          <td>${submission.projects.length}</td>
          <td>${formatDate(submission.submittedAt)}</td>
          <td>
            <button class="btn-view-portfolio" type="button" data-id="${submission.id}" aria-label="View ${escapeHtml(submission.employeeName)} portfolio in new tab">
              View portfolio →
            </button>
          </td>
        </tr>
      `
    })
    .join('')

  adminTableBody.querySelectorAll('.btn-view-portfolio').forEach((btn) => {
    btn.addEventListener('click', () => openPortfolioPage(btn.dataset.id))
  })
}

function exportCsv(submissions) {
  const headers = [
    'Employee Email', 'Employee Name', 'Submitted At',
    'Private Project', 'Customer Name', 'Project Name', 'Project Geo', 'Cloud Provider',
    'From Date', 'To Date',
    'Cloudera Engines', 'Tools/Framework', 'Other Tools',
    'Source Systems', 'Other Source',
    'Technical Use Case', 'Functional Use Case',
    'Responsibilities', 'Project Link Type', 'Project Link',
  ]

  const rows = [headers]
  for (const submission of submissions) {
    for (const project of submission.projects) {
      rows.push([
        submission.employeeEmail || '', submission.employeeName || '',
        submission.submittedAt || '',
        project.isPrivate ? 'Yes' : 'No',
        project.customerName || '',
        project.projectName,
        project.geo || '', project.cloudProvider || '',
        project.startDate || '', project.endDate || '',
        formatList(project.clouderaEngines || project.solutionAreas),
        formatList(project.toolsFrameworks),
        project.toolFrameworkOther || '',
        formatList(project.sourceSystems || project.offloadTargets),
        project.sourceSystemOther || project.offloadOther || '',
        project.technicalUseCase || project.useCase || '',
        project.functionalUseCase || '',
        project.responsibilities || '',
        project.projectLinkType || '', project.projectLink || '',
      ])
    }
  }

  const csv = rows
    .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n')

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `consultant-projects-${new Date().toISOString().slice(0, 10)}.csv`
  link.click()
  URL.revokeObjectURL(url)
}

async function loadAdminSubmissions(token) {
  adminError.textContent = ''
  const response = await fetch('/api/submissions', {
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await response.json()
  if (!response.ok) throw new Error(data.error || 'Failed to load submissions.')
  return data.submissions || []
}

async function handleAdminLogin(event) {
  event.preventDefault()
  const token = adminTokenInput.value.trim()
  if (!token) {
    adminError.textContent = 'Enter the admin token.'
    return
  }

  try {
    const submissions = await loadAdminSubmissions(token)
    saveAdminToken(token)
    adminSubmissions = submissions
    adminTableWrap.classList.remove('hidden')
    exportCsvBtn.disabled = submissions.length === 0
    adminSummary.textContent = `${submissions.length} submission${submissions.length === 1 ? '' : 's'} · ${submissions.reduce((sum, s) => sum + s.projects.length, 0)} total projects`
    renderAdminTable(submissions)
  } catch (error) {
    adminError.textContent = error instanceof Error ? error.message : 'Failed to load.'
    adminTableWrap.classList.add('hidden')
    exportCsvBtn.disabled = true
  }
}

addProjectBtn.addEventListener('click', () => createProjectCard({ collapseOthers: true }))
surveyForm.addEventListener('submit', handleSubmit)
submitAnotherBtn.addEventListener('click', () => {
  resetForm()
  showScreen('form')
})
adminLink.addEventListener('click', () => showScreen('admin'))
adminBackBtn.addEventListener('click', () => showScreen('form'))
adminLoginForm.addEventListener('submit', handleAdminLogin)
exportCsvBtn.addEventListener('click', () => exportCsv(adminSubmissions))

;['employeeEmail'].forEach((id) => {
  document.getElementById(id)?.addEventListener('input', updateProgress)
})

const savedConsultantEmail = localStorage.getItem(CONSULTANT_EMAIL_KEY)
const emailInput = document.getElementById('employeeEmail')
if (savedConsultantEmail && emailInput && !emailInput.value) {
  emailInput.value = savedConsultantEmail
}

if (window.location.hash === '#admin') showScreen('admin')

const savedAdminToken = getAdminToken()
if (savedAdminToken && adminTokenInput) {
  adminTokenInput.value = savedAdminToken
}

bindPolishControls(document)
checkPolishStatus().then(() => {
  createProjectCard()
  updateProgress()
})
