'use strict'

const ADMIN_TOKEN_KEY = 'consultantProjectsAdminToken'

const CATEGORY_META = {
  Platform: { icon: '⚙️', label: 'CDP Platform' },
  App: { icon: '📱', label: 'App / Solutions' },
  'Data Prep/DE': { icon: '🔄', label: 'Data Prep / DE' },
  AI: { icon: '✨', label: 'AI / GenAI' },
}

const loadingEl = document.getElementById('portfolioLoading')
const errorEl = document.getElementById('portfolioError')
const errorTitleEl = document.getElementById('portfolioErrorTitle')
const errorMessageEl = document.getElementById('portfolioErrorMessage')
const loginForm = document.getElementById('portfolioLoginForm')
const loginErrorEl = document.getElementById('portfolioLoginError')
const adminLinkEl = document.getElementById('portfolioAdminLink')
const tokenInput = document.getElementById('portfolioAdminToken')
const contentEl = document.getElementById('portfolioContent')
const printBtn = document.getElementById('printBtn')

function saveAdminToken(token) {
  if (!token) return
  localStorage.setItem(ADMIN_TOKEN_KEY, token)
  sessionStorage.removeItem('adminToken')
}

function consumeTokenFromHash() {
  if (!window.location.hash) return ''

  const hash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash
  const token = new URLSearchParams(hash).get('token')?.trim() || ''
  if (!token) return ''

  saveAdminToken(token)
  history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
  return token
}

function getAdminToken() {
  const fromHash = consumeTokenFromHash()
  if (fromHash) return fromHash

  const stored = localStorage.getItem(ADMIN_TOKEN_KEY)
  if (stored) return stored

  const legacy = sessionStorage.getItem('adminToken')
  if (legacy) {
    saveAdminToken(legacy)
    return legacy
  }

  return ''
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

function formatDate(isoString) {
  if (!isoString) return '—'
  return new Date(isoString).toLocaleString(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
}

function formatDateRange(start, end) {
  const from = start?.trim() || '—'
  const to = end?.trim() || 'Present'
  return `${from} → ${to}`
}

function normalizeUrl(raw) {
  const value = String(raw || '').trim()
  if (!value) return ''
  if (/^https?:\/\//i.test(value)) return value
  return `https://${value}`
}

function renderChipList(items, variant = 'orange') {
  if (!items?.length) return ''
  return `
    <div class="portfolio-chips portfolio-chips--${variant}">
      ${items.map((item) => `<span class="portfolio-chip">${escapeHtml(item)}</span>`).join('')}
    </div>
  `
}

function renderLinkButton(url, label = 'Open project link') {
  const href = normalizeUrl(url)
  if (!href) return ''
  const display = url.length > 60 ? `${url.slice(0, 57)}…` : url
  return `
    <a class="portfolio-link" href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer" title="${escapeHtml(url)}">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M6.5 3.5H3.5A1 1 0 002.5 4.5v8a1 1 0 001 1h8a1 1 0 001-1V9.5M9 2.5h4.5V7M7.5 8.5L13.5 2.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>
      ${escapeHtml(label === 'Open project link' ? display : label)}
    </a>
  `
}

function renderTextBlock(label, text) {
  if (!text?.trim()) return ''
  return `
    <div class="portfolio-text-block">
      <h4 class="portfolio-text-block__label">${escapeHtml(label)}</h4>
      <p class="portfolio-text-block__body">${escapeHtml(text).replace(/\n/g, '<br>')}</p>
    </div>
  `
}

function renderProjectCard(project, index) {
  const sourceSystems = [...(project.sourceSystems || project.offloadTargets || []), project.sourceSystemOther || project.offloadOther].filter(Boolean)
  const tools = [...(project.toolsFrameworks || []), project.toolFrameworkOther].filter(Boolean)

  return `
    <article class="portfolio-project" style="--delay: ${index * 0.06}s">
      <div class="portfolio-project__node" aria-hidden="true">
        <span class="portfolio-project__num">${index + 1}</span>
      </div>
      <div class="portfolio-project__card">
        <header class="portfolio-project__header">
          <div>
            ${project.isPrivate ? '<span class="portfolio-private-badge">Private project</span>' : ''}
            <h3 class="portfolio-project__title">${escapeHtml(project.projectName)}</h3>
            <p class="portfolio-project__customer">${project.isPrivate
              ? (project.customerName ? escapeHtml(project.customerName) : 'Personal / private')
              : escapeHtml(project.customerName || '—')}</p>
          </div>
          <time class="portfolio-project__dates">${escapeHtml(formatDateRange(project.startDate, project.endDate))}</time>
        </header>

        <div class="portfolio-project__meta">
          ${project.geo ? `<span class="portfolio-meta-pill">📍 ${escapeHtml(project.geo)}</span>` : ''}
          ${project.cloudProvider ? `<span class="portfolio-meta-pill">☁️ ${escapeHtml(project.cloudProvider)}</span>` : ''}
          ${project.technicalUseCase ? `<span class="portfolio-meta-pill">🔧 ${escapeHtml(project.technicalUseCase)}</span>` : ''}
          ${project.functionalUseCase ? `<span class="portfolio-meta-pill">🎯 ${escapeHtml(project.functionalUseCase)}</span>` : ''}
        </div>

        ${(project.clouderaEngines || project.solutionAreas)?.length ? `
          <section class="portfolio-section">
            <h4>Cloudera engines</h4>
            ${renderChipList(project.clouderaEngines || project.solutionAreas, 'orange')}
          </section>
        ` : ''}

        ${tools.length ? `
          <section class="portfolio-section">
            <h4>Tools / framework</h4>
            ${renderChipList(tools, 'neutral')}
          </section>
        ` : ''}

        ${sourceSystems.length ? `
          <section class="portfolio-section">
            <h4>Migrated from / source system</h4>
            ${renderChipList(sourceSystems, 'navy')}
          </section>
        ` : ''}

        ${renderTextBlock('What they did', project.responsibilities)}

        ${project.projectLink ? `
          <footer class="portfolio-project__footer">
            ${project.projectLinkType ? `<span class="portfolio-link-type">${escapeHtml(project.projectLinkType)}</span>` : ''}
            ${renderLinkButton(project.projectLink)}
          </footer>
        ` : ''}
      </div>
    </article>
  `
}

function renderPortfolio(submission) {
  const projectCount = submission.projects?.length || 0
  const displayName = submission.employeeName || submission.employeeEmail || 'Consultant'
  document.title = `${displayName} · Consultant Portfolio`

  contentEl.innerHTML = `
    <header class="portfolio-hero">
      <p class="eyebrow">Professional Services</p>
      <h1 class="portfolio-hero__name">${escapeHtml(displayName)}</h1>
      <div class="portfolio-hero__meta">
        ${submission.employeeEmail ? `<a class="portfolio-hero__pill portfolio-hero__pill--link" href="mailto:${escapeHtml(submission.employeeEmail)}">${escapeHtml(submission.employeeEmail)}</a>` : ''}
        <span class="portfolio-hero__pill">${projectCount} project${projectCount === 1 ? '' : 's'}</span>
        <span class="portfolio-hero__pill portfolio-hero__pill--muted">Submitted ${escapeHtml(formatDate(submission.submittedAt))}</span>
      </div>
    </header>

    <section class="portfolio-timeline" aria-label="Project timeline">
      <div class="portfolio-timeline__head">
        <h2>Project timeline</h2>
        <p>Engagements captured in this submission</p>
      </div>
      <div class="portfolio-timeline__list">
        ${(submission.projects || []).map(renderProjectCard).join('')}
      </div>
    </section>
  `
}

function showError(message, { showLogin = false, title = 'Unable to load portfolio' } = {}) {
  loadingEl.classList.add('hidden')
  contentEl.classList.add('hidden')
  errorEl.classList.remove('hidden')
  if (errorTitleEl) errorTitleEl.textContent = title
  errorMessageEl.textContent = message
  loginForm?.classList.toggle('hidden', !showLogin)
  adminLinkEl?.classList.toggle('hidden', showLogin)
  if (loginErrorEl) loginErrorEl.textContent = ''
  if (showLogin && tokenInput) {
    if (!tokenInput.value) tokenInput.value = getAdminToken()
    tokenInput.focus()
  }
}

function showContent() {
  loadingEl.classList.add('hidden')
  errorEl.classList.add('hidden')
  contentEl.classList.remove('hidden')
}

async function fetchPortfolio(id, token) {
  const response = await fetch(`/api/submissions/${encodeURIComponent(id)}`, {
    headers: { Authorization: `Bearer ${token}` },
  })
  const data = await response.json()

  if (!response.ok) {
    throw new Error(data.error || 'Failed to load portfolio.')
  }

  return data.submission
}

async function loadPortfolio(tokenOverride = '') {
  const params = new URLSearchParams(window.location.search)
  const id = params.get('id')
  const token = tokenOverride || getAdminToken()

  if (!id) {
    showError('Missing submission id. Open a portfolio from the admin table.', { showLogin: false })
    return
  }

  if (!token) {
    showError('Enter your admin token below to view this portfolio.', {
      showLogin: true,
      title: 'Admin sign in required',
    })
    return
  }

  loadingEl.classList.remove('hidden')
  errorEl.classList.add('hidden')

  try {
    const submission = await fetchPortfolio(id, token)
    saveAdminToken(token)
    renderPortfolio(submission)
    showContent()
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Failed to load portfolio.'
    const needsLogin = message.toLowerCase().includes('unauthorized')
    showError(message, {
      showLogin: needsLogin,
      title: needsLogin ? 'Admin sign in' : 'Unable to load portfolio',
    })
  }
}

loginForm?.addEventListener('submit', async (event) => {
  event.preventDefault()
  const token = tokenInput?.value.trim() || ''
  if (!token) {
    if (loginErrorEl) loginErrorEl.textContent = 'Enter the admin token.'
    return
  }
  if (loginErrorEl) loginErrorEl.textContent = ''
  await loadPortfolio(token)
})

printBtn?.addEventListener('click', () => window.print())

loadPortfolio()
