'use strict'

const { createClient } = require('@supabase/supabase-js')

const VALID_CATEGORIES = new Set(['Platform', 'App', 'Data Prep/DE', 'AI'])

let supabaseClient = null

function resolveSupabaseKey() {
  const key =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ''

  if (!key) {
    throw new Error(
      'Missing Supabase secret key. Set SUPABASE_SECRET_KEY or SUPABASE_SERVICE_ROLE_KEY in .env'
    )
  }

  if (key.startsWith('sb_publishable_')) {
    throw new Error(
      'Wrong Supabase key: publishable keys cannot write data. Use the secret key from Dashboard → Settings → API Keys'
    )
  }

  return key
}

function getSupabase() {
  if (supabaseClient) return supabaseClient

  const url = process.env.SUPABASE_URL
  const secretKey = resolveSupabaseKey()

  if (!url) {
    throw new Error('Missing SUPABASE_URL in environment')
  }

  supabaseClient = createClient(url, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return supabaseClient
}

function normalizeStringArray(value) {
  if (!Array.isArray(value)) return []
  return value
    .map((item) => String(item || '').trim())
    .filter(Boolean)
}

function normalizeProject(project, index) {
  const category = String(project.category || '').trim()
  if (!VALID_CATEGORIES.has(category)) {
    const error = new Error(`Invalid category "${category}". Must be one of: Platform, App, Data Prep/DE, AI`)
    error.statusCode = 400
    throw error
  }

  const customerName = String(project.customerName || project.customer_name || '').trim()
  const projectName = String(project.projectName || project.project_name || '').trim()

  if (!customerName || !projectName) {
    const error = new Error('Each project requires customer name and project name.')
    error.statusCode = 400
    throw error
  }

  return {
    customer_name: customerName,
    project_name: projectName,
    geo: String(project.geo || '').trim() || null,
    cloud_provider: String(project.cloudProvider || project.cloud_provider || '').trim() || null,
    start_date: String(project.startDate || project.start_date || '').trim() || null,
    end_date: String(project.endDate || project.end_date || '').trim() || null,
    use_case: String(project.useCase || project.use_case || '').trim() || null,
    responsibilities: String(project.responsibilities || '').trim() || null,
    skills_tools: String(project.skillsTools || project.skills_tools || '').trim() || null,
    deployment_environments: normalizeStringArray(
      project.deploymentEnvironments || project.deployment_environments
    ),
    solution_areas: normalizeStringArray(project.solutionAreas || project.solution_areas),
    offload_targets: normalizeStringArray(project.offloadTargets || project.offload_targets),
    offload_other: String(project.offloadOther || project.offload_other || '').trim() || null,
    project_link: String(project.projectLink || project.project_link || '').trim() || null,
    project_link_type: String(project.projectLinkType || project.project_link_type || '').trim() || null,
    category,
    sort_order: Number.isFinite(project.sortOrder) ? project.sortOrder : index,
  }
}

function rowToSubmission(row, projects = []) {
  return {
    id: row.id,
    employeeName: row.employee_name,
    employeeEmail: row.employee_email,
    primaryGeo: row.primary_geo,
    notes: row.notes,
    submittedAt: row.submitted_at,
    updatedAt: row.updated_at,
    projects: projects.map(rowToProject),
  }
}

function rowToProject(row) {
  return {
    id: row.id,
    submissionId: row.submission_id,
    customerName: row.customer_name,
    projectName: row.project_name,
    geo: row.geo,
    cloudProvider: row.cloud_provider,
    startDate: row.start_date,
    endDate: row.end_date,
    useCase: row.use_case,
    responsibilities: row.responsibilities,
    skillsTools: row.skills_tools,
    deploymentEnvironments: row.deployment_environments || [],
    solutionAreas: row.solution_areas || [],
    offloadTargets: row.offload_targets || [],
    offloadOther: row.offload_other,
    projectLink: row.project_link,
    projectLinkType: row.project_link_type,
    category: row.category,
    sortOrder: row.sort_order,
  }
}

async function getAllSubmissions() {
  const supabase = getSupabase()
  const { data: submissions, error: submissionsError } = await supabase
    .from('consultant_submissions')
    .select('*')
    .order('submitted_at', { ascending: false })

  if (submissionsError) throw submissionsError
  if (!submissions?.length) return []

  const submissionIds = submissions.map((row) => row.id)
  const { data: projects, error: projectsError } = await supabase
    .from('consultant_projects')
    .select('*')
    .in('submission_id', submissionIds)
    .order('sort_order', { ascending: true })

  if (projectsError) throw projectsError

  const projectsBySubmission = new Map()
  for (const project of projects || []) {
    const list = projectsBySubmission.get(project.submission_id) || []
    list.push(project)
    projectsBySubmission.set(project.submission_id, list)
  }

  return submissions.map((row) =>
    rowToSubmission(row, projectsBySubmission.get(row.id) || [])
  )
}

async function getSubmissionById(id) {
  const submissionId = Number(id)
  if (!Number.isFinite(submissionId) || submissionId <= 0) {
    const error = new Error('Invalid submission id.')
    error.statusCode = 400
    throw error
  }

  const supabase = getSupabase()
  const { data: submission, error: submissionError } = await supabase
    .from('consultant_submissions')
    .select('*')
    .eq('id', submissionId)
    .maybeSingle()

  if (submissionError) throw submissionError
  if (!submission) {
    const error = new Error('Submission not found.')
    error.statusCode = 404
    throw error
  }

  const { data: projects, error: projectsError } = await supabase
    .from('consultant_projects')
    .select('*')
    .eq('submission_id', submissionId)
    .order('sort_order', { ascending: true })

  if (projectsError) throw projectsError

  return rowToSubmission(submission, projects || [])
}

async function createSubmission(payload) {
  const employeeName = String(payload.employeeName || payload.employee_name || '').trim()
  const employeeEmail = String(payload.employeeEmail || payload.employee_email || '').trim()
  const primaryGeo = String(payload.primaryGeo || payload.primary_geo || '').trim()
  const notes = String(payload.notes || '').trim()
  const projects = Array.isArray(payload.projects) ? payload.projects : []

  if (!employeeName) {
    const error = new Error('Employee name is required.')
    error.statusCode = 400
    throw error
  }

  if (!primaryGeo) {
    const error = new Error('Your Geo(s) is required.')
    error.statusCode = 400
    throw error
  }

  if (!projects.length) {
    const error = new Error('Add at least one project before submitting.')
    error.statusCode = 400
    throw error
  }

  const normalizedProjects = projects.map((project, index) => {
    const normalized = normalizeProject(project, index)
    if (!normalized.geo) {
      normalized.geo = primaryGeo
    }
    return normalized
  })

  const supabase = getSupabase()

  const { data: submission, error: submissionError } = await supabase
    .from('consultant_submissions')
    .insert({
      employee_name: employeeName,
      employee_email: employeeEmail || null,
      primary_geo: primaryGeo,
      notes: notes || null,
    })
    .select('*')
    .single()

  if (submissionError) throw submissionError

  const projectRows = normalizedProjects.map((project) => ({
    ...project,
    submission_id: submission.id,
  }))

  const { data: savedProjects, error: projectsError } = await supabase
    .from('consultant_projects')
    .insert(projectRows)
    .select('*')

  if (projectsError) throw projectsError

  return rowToSubmission(submission, savedProjects || [])
}

function verifyAdminToken(token) {
  const expected = process.env.ADMIN_TOKEN || ''
  if (!expected) {
    const error = new Error('Admin access is not configured.')
    error.statusCode = 503
    throw error
  }
  if (token !== expected) {
    const error = new Error('Unauthorized.')
    error.statusCode = 401
    throw error
  }
}

async function verifyConnection() {
  getSupabase()
  const { error: submissionsError } = await getSupabase()
    .from('consultant_submissions')
    .select('id')
    .limit(1)
  if (submissionsError) {
    throw new Error(`consultant_submissions table: ${submissionsError.message}. Run supabase/schema.sql.`)
  }

  const { error: projectsError } = await getSupabase()
    .from('consultant_projects')
    .select('id')
    .limit(1)
  if (projectsError) {
    throw new Error(`consultant_projects table: ${projectsError.message}. Run supabase/schema.sql.`)
  }
}

module.exports = {
  getAllSubmissions,
  getSubmissionById,
  createSubmission,
  verifyAdminToken,
  verifyConnection,
  rowToSubmission,
  rowToProject,
  VALID_CATEGORIES,
}
