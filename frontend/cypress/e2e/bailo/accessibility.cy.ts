import 'cypress-axe'

import { printA11yViolations } from '../../support/commands'
import createModel from '../../utils/createModel.cy'

const runId = Date.now().toString()
const modelName = `A11y Model ${runId}`
const dataCardName = `A11y Data Card ${runId}`
const accessRequestName = `A11y Access Request ${runId}`
const deploymentAssessmentName = `A11y Deployment Assessment ${runId}`
const releaseNotes = 'Release created for the accessibility checks.'
const releaseSemver = '1.0.0'
let modelId = ''
let dataCardId = ''
let accessRequestId = ''
let deploymentAssessmentId = ''

// The Next.js dev tools overlay only exists in development builds, so it is not part of the product under test
const axeContext = { exclude: [['nextjs-portal']] }

interface WaitFor {
  title?: string
  text?: string
}

/** Visits a page, waits until it has loaded, then runs every axe rule against it. */
function checkPage(url: string, { title, text }: WaitFor) {
  cy.visit(url, { failOnStatusCode: false })
  cy.injectAxe()
  cy.configureAxe({ rules: [{ id: 'page-has-heading-one', enabled: false }] })
  if (title) {
    cy.title().should('eq', `${title} · Bailo`)
  }
  if (text) {
    cy.contains(text)
  }
  cy.checkA11y(axeContext, undefined, printA11yViolations)
}

describe('Check A11y violations across every Bailo page', () => {
  before(() => {
    createModel({
      name: modelName,
      collaborators: [{ entity: 'user:user', roles: ['owner', 'mtr', 'msro'] }],
    }).then((id) => {
      modelId = id
      cy.request('POST', `/api/v2/model/${modelId}/releases`, {
        semver: releaseSemver,
        notes: releaseNotes,
        fileIds: [],
        images: [],
      })
        .its('status')
        .should('eq', 200)
      cy.request('POST', `/api/v2/model/${modelId}/access-requests`, {
        schemaId: 'minimal-access-request-general-v10',
        metadata: { overview: { name: accessRequestName, entities: ['user:user'] } },
      }).then((response) => {
        expect(response.status).to.eq(200)
        accessRequestId = response.body.accessRequest.id
      })
      cy.request('POST', '/api/v3/deployment-assessments', {
        name: deploymentAssessmentName,
        schemaId: 'minimal-deployment-assessment-schema-v1',
        metadata: {
          about: {
            deploymentSummary: 'Deployment created for the accessibility checks.',
            deploymentDate: '2099-06-30',
          },
          signOff: { riskOwners: ['user:user'] },
          modelOverview: { modelIds: [modelId] },
        },
        draft: false,
      }).then((response) => {
        expect(response.status).to.eq(201)
        deploymentAssessmentId = response.body.deploymentAssessment.id
      })
    })
    createModel({ name: dataCardName, kind: 'data-card', schemaId: 'minimal-data-card-v10' }).then((id) => {
      dataCardId = id
    })
  })

  after(() => {
    if (deploymentAssessmentId) {
      cy.request('DELETE', `/api/v3/deployment-assessments/${deploymentAssessmentId}`)
    }
    if (modelId) {
      cy.request('DELETE', `/api/v2/model/${modelId}`)
    }
    if (dataCardId) {
      cy.request('DELETE', `/api/v2/model/${dataCardId}`)
    }
  })

  describe('Static pages', () => {
    const pages: [string, string, WaitFor][] = [
      ['Marketplace', '/', { title: 'Marketplace' }],
      ['Marketplace data cards', '/?kind=data-card', { title: 'Marketplace' }],
      ['Reviews (open)', '/review?tab=open', { title: 'Review' }],
      ['Reviews (archived)', '/review?tab=archived', { title: 'Review' }],
      ['Help', '/help', { title: 'Help' }],
      ['Settings (profile)', '/settings?tab=profile', { title: 'Settings', text: 'Name' }],
      ['Settings (authentication)', '/settings?tab=authentication', { title: 'Settings' }],
      ['New personal access token', '/settings/personal-access-tokens/new', { title: 'Personal Access Token' }],
      ['New entry', '/entry/new', { title: 'New Entry' }],
      ['Deployment assessments', '/deployment-assessments', { title: 'Deployment Assessments' }],
      [
        'New deployment assessment',
        '/deployment-assessments/new',
        { title: 'Select a schema', text: 'Minimal Deployment Assessment Schema v1' },
      ],
      ['Admin (schemas)', '/admin?section=schema-list', { title: 'Admin' }],
      ['Admin (compare)', '/admin?section=compare', { title: 'Admin' }],
      ['Admin (migrations)', '/admin?section=migration', { title: 'Admin' }],
      ['Admin (review roles)', '/admin?section=roles', { title: 'Admin' }],
      ['New schema', '/schemas/new', { title: 'Upload a new Schema' }],
      ['New schema migration', '/schemas/migrations/new', { title: 'Create a new schema migration plan' }],
      ['New review role', '/reviewRoles/new', { title: 'Create new Review Role' }],
      ['Metrics (overview)', '/metrics?tab=overview', { title: 'Metrics' }],
      ['Metrics (policy)', '/metrics?tab=policy', { title: 'Metrics' }],
      ['Metrics (entries)', '/metrics?tab=entries', { title: 'Metrics' }],
      ['Metrics (deployment assessments)', '/metrics?tab=deployment-assessments', { title: 'Metrics' }],
      ['API docs', '/api/docs', { text: 'Bailo API' }],
      ['Page not found', '/a11y-page-that-does-not-exist', { text: 'Page not found' }],
    ]

    pages.forEach(([name, url, waitFor]) => {
      it(`Check A11y violations, ${name}`, () => checkPage(url, waitFor))
    })
  })

  describe('Documentation pages', () => {
    it('Check A11y violations, every documentation page', () => {
      const failingPages: string[] = []
      cy.task<string[]>('listDocsRoutes').then((routes) => {
        expect(routes).to.include('/docs')
        routes.forEach((route) => {
          cy.visit(route)
          cy.injectAxe()
          cy.configureAxe({ rules: [{ id: 'page-has-heading-one', enabled: false }] })
          cy.title().should('eq', 'Documentation · Bailo')
          cy.checkA11y(
            axeContext,
            undefined,
            (violations) => {
              printA11yViolations(violations)
              failingPages.push(`${route}: ${violations.map(({ id }) => id).join(', ')}`)
            },
            true,
          )
        })
        cy.then(() => expect(failingPages, 'documentation pages with violations').to.deep.equal([]))
      })
    })

    it('Check A11y violations, Python docs', () => checkPage('/docs/python/index.html', { text: 'Bailo' }))
  })

  describe('Model pages', () => {
    ;['overview', 'releases', 'access', 'deployments', 'registry', 'files', 'settings'].forEach((tab) => {
      it(`Check A11y violations, Model tab: ${tab}`, () =>
        checkPage(`/model/${modelId}?tab=${tab}`, { title: modelName }))
    })

    const pages: [string, () => string, () => WaitFor][] = [
      ['Model schema selection', () => `/model/${modelId}/schema`, () => ({ title: 'Select a schema' })],
      ['Model template selection', () => `/model/${modelId}/template`, () => ({ title: 'Select a model template' })],
      [
        'Model card version',
        () => `/model-card/version?entry=${modelId}&version=1`,
        () => ({ title: 'Model Card Version', text: 'Compare with latest' }),
      ],
      [
        'Model card compare',
        () => `/model-card/compare?fromEntry=${modelId}&fromVersion=1&toEntry=${modelId}`,
        () => ({ title: 'Compare Model Cards' }),
      ],
      ['New release', () => `/model/${modelId}/release/new`, () => ({ title: 'Draft New Release' })],
      [
        'Release',
        () => `/model/${modelId}/release/${releaseSemver}`,
        () => ({ title: releaseSemver, text: releaseNotes }),
      ],
      [
        'Access request schema selection',
        () => `/model/${modelId}/access-request/schema`,
        () => ({ title: 'Select a schema' }),
      ],
      [
        'New access request',
        () => `/model/${modelId}/access-request/new?schemaId=minimal-access-request-general-v10`,
        () => ({ text: 'What is the name of the access request?' }),
      ],
      [
        'Access request',
        () => `/model/${modelId}/access-request/${accessRequestId}`,
        () => ({ title: accessRequestName }),
      ],
      [
        'Deployment assessment',
        () => `/deployment-assessments/${deploymentAssessmentId}`,
        () => ({ title: deploymentAssessmentName }),
      ],
    ]

    pages.forEach(([name, url, waitFor]) => {
      it(`Check A11y violations, ${name}`, () => checkPage(url(), waitFor()))
    })
  })

  describe('Data card pages', () => {
    ;['overview', 'settings'].forEach((tab) => {
      it(`Check A11y violations, Data card tab: ${tab}`, () =>
        checkPage(`/data-card/${dataCardId}?tab=${tab}`, { title: dataCardName }))
    })

    it('Check A11y violations, Data card schema selection', () =>
      checkPage(`/data-card/${dataCardId}/schema`, { title: 'Select a schema' }))
    it('Check A11y violations, Data card version', () =>
      checkPage(`/data-card/version?entry=${dataCardId}&version=1`, {
        title: 'Data Card Version',
        text: 'Compare with latest',
      }))
    it('Check A11y violations, Data card compare', () =>
      checkPage(`/data-card/compare?fromEntry=${dataCardId}&fromVersion=1&toEntry=${dataCardId}`, {
        title: 'Compare Data Cards',
      }))
  })
})

describe('Check A11y violations from the navigation', () => {
  beforeEach(() => {
    cy.visit('/')
    cy.injectAxe()
    cy.configureAxe({ rules: [{ id: 'page-has-heading-one', enabled: false }] })
    cy.get(`[aria-label="toggle side drawer expansion"]`).click({ force: true })
  })

  it('Check A11y violations, Expanded side navigation', () => {
    cy.title().should('eq', 'Marketplace · Bailo')
    cy.checkA11y(axeContext, undefined, printA11yViolations)
  })

  it('Check A11y violations, Mobile navigation', () => {
    cy.viewport(375, 812)
    cy.title().should('eq', 'Marketplace · Bailo')
    cy.checkA11y(axeContext, undefined, printA11yViolations)
  })
})
