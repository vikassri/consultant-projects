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
let polishLimits = { minChars: 20, minWords: 4, cooldownMs: 8000, maxPerSession: 12 }
let polishRemaining = { session: 12, cooldownMs: 0 }
let polishCooldownTimer = null

function countWords(text) {
  return text.trim().split(/\s+/).filter(Boolean).length
}

function savePolishSession(token) {
  if (!token) return
  polishSessionToken = token
  sessionStorage.setItem('polishSessionToken', token)
}

function updatePolishCreditsUi() {
  const creditsEl = document.getElementById('polishCredits')
  if (creditsEl) {
    creditsEl.textContent = `${polishRemaining.session} polish credit${polishRemaining.session === 1 ? '' : 's'} left this session`
    creditsEl.classList.toggle('is-empty', polishRemaining.session <= 0)
  }

  const canPolish = polishEnabled && polishRemaining.session > 0 && polishRemaining.cooldownMs <= 0
  document.querySelectorAll('.btn-polish').forEach((btn) => {
    const wrap = btn.closest('.field--polish')
    const textarea = findPolishTextarea(btn)
    const text = textarea?.value.trim() || ''
    const meetsMin =
      text.length >= polishLimits.minChars && countWords(text) >= polishLimits.minWords
    btn.disabled = !canPolish || !meetsMin
    btn.title = !polishEnabled
      ? 'AI polish not configured on server'
      : polishRemaining.session <= 0
        ? 'No polish credits remaining — edit manually or submit'
        : polishRemaining.cooldownMs > 0
          ? `Wait ${Math.ceil(polishRemaining.cooldownMs / 1000)}s before next polish`
          : !meetsMin
            ? `Write at least ${polishLimits.minWords} words (${polishLimits.minChars}+ chars) to enable polish`
            : 'Rewrite with AI to be more professional and clear'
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
  if (data.limits) polishLimits = { ...polishLimits, ...data.limits }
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
  if (text.length < polishLimits.minChars || countWords(text) < polishLimits.minWords) {
    showPolishFeedback(
      wrap,
      `Write at least ${polishLimits.minWords} words (${polishLimits.minChars}+ characters) before polishing.`,
      'error'
    )
    textarea.focus()
    return
  }

  const card = button.closest('.project-card')
  const context = fieldType === 'notes'
    ? { primaryGeo: document.getElementById('primaryGeo')?.value.trim() || '' }
    : getProjectContext(card)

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
  const category = card.querySelector('[data-field="category"]:checked')
  return {
    projectName: card.querySelector('[data-field="projectName"]')?.value.trim() || '',
    customerName: card.querySelector('[data-field="customerName"]')?.value.trim() || '',
    category: category ? category.value : '',
    primaryGeo: document.getElementById('primaryGeo')?.value.trim() || '',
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
  const name = document.getElementById('employeeName')?.value.trim()
  const geo = document.getElementById('primaryGeo')?.value.trim()
  const cards = projectsContainer.querySelectorAll('.project-card')
  let filledProjects = 0

  cards.forEach((card) => {
    const customer = card.querySelector('[data-field="customerName"]')?.value.trim()
    const project = card.querySelector('[data-field="projectName"]')?.value.trim()
    const category = card.querySelector('[data-field="category"]:checked')
    if (customer && project && category) filledProjects += 1
  })

  let step = 0
  let fillPct = 0

  if (name && geo) {
    step = 1
    fillPct = 33
  }
  if (step >= 1 && cards.length > 0) {
    step = 2
    fillPct = 33 + Math.round((filledProjects / Math.max(cards.length, 1)) * 34)
  }
  if (step >= 2 && filledProjects === cards.length && cards.length > 0) {
    step = 3
    fillPct = 100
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
  if (name) {
    preview.textContent = customer ? `${name} · ${customer}` : name
    preview.classList.remove('is-empty')
  } else {
    preview.textContent = 'Untitled project'
    preview.classList.add('is-empty')
  }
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

function createProjectCard({ collapseOthers = false } = {}) {
  projectCount += 1
  const index = projectCount
  const fragment = projectTemplate.content.cloneNode(true)
  const card = fragment.querySelector('.project-card')
  card.dataset.projectIndex = String(index)
  card.dataset.expanded = 'true'
  card.querySelector('.project-number').textContent = String(index)
  card.querySelector('.timeline-node__num').textContent = String(index)

  const radioName = `category-${index}`
  card.querySelectorAll('[data-field="category"]').forEach((input) => {
    input.name = radioName
  })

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
    const radioName = `category-${number}`
    card.querySelectorAll('[data-field="category"]').forEach((input) => {
      input.name = radioName
    })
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
    if (element.type === 'checkbox') return ''
    return element.value.trim()
  }

  return {
    customerName: getValue('customerName'),
    projectName: getValue('projectName'),
    geo: getValue('geo'),
    cloudProvider: getValue('cloudProvider'),
    startDate: getValue('startDate'),
    endDate: getValue('endDate'),
    useCase: getValue('useCase'),
    responsibilities: getValue('responsibilities'),
    skillsTools: getValue('skillsTools'),
    deploymentEnvironments: getCheckedValues(card, 'deployment'),
    solutionAreas: getCheckedValues(card, 'solutionArea'),
    offloadTargets: getCheckedValues(card, 'offloadTarget'),
    offloadOther: getValue('offloadOther'),
    category: getValue('category'),
  }
}

function validateForm() {
  formError.textContent = ''

  const employeeName = document.getElementById('employeeName').value.trim()
  if (!employeeName) {
    formError.textContent = 'Please enter your name.'
    document.getElementById('employeeName').focus()
    return null
  }

  const primaryGeo = document.getElementById('primaryGeo').value.trim()
  if (!primaryGeo) {
    formError.textContent = 'Please enter your Geo(s).'
    document.getElementById('primaryGeo').focus()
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
    if (!project.customerName || !project.projectName) {
      formError.textContent = 'Each project needs a customer name and project name.'
      card.dataset.expanded = 'true'
      card.querySelector('.project-card__toggle')?.setAttribute('aria-expanded', 'true')
      card.querySelector('[data-field="customerName"]')?.focus()
      card.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return null
    }
    if (!project.category) {
      formError.textContent = 'Please select a category for each project.'
      card.dataset.expanded = 'true'
      card.querySelector('.project-card__toggle')?.setAttribute('aria-expanded', 'true')
      card.scrollIntoView({ behavior: 'smooth', block: 'center' })
      return null
    }
    projects.push(project)
  }

  return {
    employeeName,
    employeeEmail: document.getElementById('employeeEmail').value.trim(),
    primaryGeo,
    notes: document.getElementById('notes').value.trim(),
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
    successMessage.textContent = `Saved ${count} project${count === 1 ? '' : 's'} for ${payload.employeeName}. Thank you!`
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

function renderProjectDetails(projects) {
  return projects
    .map(
      (project) => `
        <div class="project-detail-item">
          <h4>${escapeHtml(project.projectName)} — ${escapeHtml(project.customerName)}</h4>
          <p>${escapeHtml(project.startDate || '?')} → ${escapeHtml(project.endDate || '?')}</p>
          ${project.geo ? `<p><strong>Geo:</strong> ${escapeHtml(project.geo)}</p>` : ''}
          ${project.cloudProvider ? `<p><strong>Environment:</strong> ${escapeHtml(project.cloudProvider)}</p>` : ''}
          ${project.deploymentEnvironments?.length ? `<p><strong>Delivered on:</strong> ${escapeHtml(formatList(project.deploymentEnvironments))}</p>` : ''}
          ${project.solutionAreas?.length ? `<p><strong>Solutions:</strong> ${escapeHtml(formatList(project.solutionAreas))}</p>` : ''}
          ${project.offloadTargets?.length || project.offloadOther ? `<p><strong>Offloads:</strong> ${escapeHtml(formatList([...(project.offloadTargets || []), project.offloadOther].filter(Boolean)))}</p>` : ''}
          ${project.useCase ? `<p><strong>Use case:</strong> ${escapeHtml(project.useCase)}</p>` : ''}
          ${project.responsibilities ? `<p><strong>Did:</strong> ${escapeHtml(project.responsibilities)}</p>` : ''}
          ${project.skillsTools ? `<p><strong>Skills:</strong> ${escapeHtml(project.skillsTools)}</p>` : ''}
          <span class="tag">${escapeHtml(project.category)}</span>
        </div>
      `
    )
    .join('')
}

function renderAdminTable(submissions) {
  adminTableBody.innerHTML = submissions
    .map((submission) => {
      const detailId = `detail-${submission.id}`
      return `
        <tr>
          <td>${escapeHtml(submission.employeeName)}</td>
          <td>${escapeHtml(submission.primaryGeo || '—')}</td>
          <td>${escapeHtml(submission.employeeEmail || '—')}</td>
          <td>${submission.projects.length}</td>
          <td>${formatDate(submission.submittedAt)}</td>
          <td>
            <button class="expand-btn" type="button" data-target="${detailId}" aria-expanded="false">
              View projects
            </button>
          </td>
        </tr>
        <tr id="${detailId}" class="project-detail-row hidden">
          <td colspan="6">
            <div class="project-detail-inner">
              ${submission.notes ? `<p><strong>Notes:</strong> ${escapeHtml(submission.notes)}</p>` : ''}
              ${renderProjectDetails(submission.projects)}
            </div>
          </td>
        </tr>
      `
    })
    .join('')

  adminTableBody.querySelectorAll('.expand-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const row = document.getElementById(btn.dataset.target)
      const isHidden = row.classList.contains('hidden')
      row.classList.toggle('hidden')
      btn.setAttribute('aria-expanded', String(isHidden))
      btn.textContent = isHidden ? 'Hide projects' : 'View projects'
    })
  })
}

function exportCsv(submissions) {
  const headers = [
    'Employee Name', 'Employee Email', 'Primary Geo', 'Submitted At',
    'Customer Name', 'Project Name', 'Project Geo', 'Cloud Provider',
    'Deployment (DS/Cloud/On-prem)', 'Solution Areas', 'Offload Targets', 'Offload Other',
    'From Date', 'To Date', 'Use Case', 'Responsibilities', 'Skills/Tools', 'Category',
  ]

  const rows = [headers]
  for (const submission of submissions) {
    for (const project of submission.projects) {
      rows.push([
        submission.employeeName, submission.employeeEmail || '', submission.primaryGeo || '',
        submission.submittedAt || '', project.customerName, project.projectName,
        project.geo || '', project.cloudProvider || '',
        formatList(project.deploymentEnvironments), formatList(project.solutionAreas),
        formatList(project.offloadTargets), project.offloadOther || '',
        project.startDate || '', project.endDate || '', project.useCase || '',
        project.responsibilities || '', project.skillsTools || '', project.category,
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

;['employeeName', 'primaryGeo'].forEach((id) => {
  document.getElementById(id)?.addEventListener('input', updateProgress)
})

if (window.location.hash === '#admin') showScreen('admin')

bindPolishControls(document)
checkPolishStatus().then(() => {
  createProjectCard()
  updateProgress()
})
