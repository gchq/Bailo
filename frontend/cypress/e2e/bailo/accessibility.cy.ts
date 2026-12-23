import 'cypress-axe'

import { checkA11yAndReport } from '../../support/commands'
import { summarisePageRecords } from '../../utils/a11y'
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
  // Label of the side list item the URL selects, so the check fails if the page shows the default section instead
  selected?: string
  element?: string
}

/** Visits a page, waits until it has loaded, then runs every axe rule against it. */
function checkPage(url: string, { title, text, selected, element }: WaitFor) {
  cy.visit(url, { failOnStatusCode: false })
  cy.injectAxe()
  if (title) {
    cy.title().should('eq', `${title} · Bailo`)
  }
  if (text) {
    cy.contains(text)
  }
  if (selected) {
    cy.contains('.MuiListItemButton-root.Mui-selected', new RegExp(`^${selected}$`))
  }
  if (element) {
    cy.get(element)
  }
  // Mid-transition colours (e.g. a button that just became enabled) give false colour-contrast failures
  cy.document().then((doc) => {
    const style = doc.createElement('style')
    style.textContent = '*, *::before, *::after { transition: none !important; animation: none !important; }'
    doc.head.appendChild(style)
  })
  checkA11yAndReport(axeContext)
}

const reviewCategories = [
  ['access', 'Access requests'],
  ['release', 'Releases'],
  ['lifecycle', 'Model card lifecycle'],
]

// `mirrored_models` is left out: it only appears when `uiConfig.modelMirror.export.enabled` is set
const modelSettingsCategories = [
  ['details', 'Details'],
  ['permissions', 'Access'],
  ['access_requests', 'Access requests'],
  ['templating', 'Templating'],
  ['deletion', 'Deletion'],
]

const dataCardSettingsCategories = [
  ['details', 'Details'],
  ['permissions', 'Access'],
  ['deletion', 'Deletion'],
]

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
      ...['open', 'archived'].flatMap((tab) =>
        reviewCategories.map(([category, label]): [string, string, WaitFor] => [
          `Reviews (${tab}, ${category})`,
          `/review?tab=${tab}&category=${category}`,
          { title: 'Review', selected: label },
        ]),
      ),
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
      ['Admin (schemas)', '/admin?section=schema-list', { title: 'Admin', selected: 'Schema list' }],
      ['Admin (compare)', '/admin?section=compare', { title: 'Admin', selected: 'Schema compare' }],
      ['Admin (migrations)', '/admin?section=migration', { title: 'Admin', selected: 'Schema migration' }],
      ['Admin (review roles)', '/admin?section=roles', { title: 'Admin', selected: 'Roles' }],
      ['New schema', '/schemas/new', { title: 'Upload a new Schema' }],
      ['New schema migration', '/schemas/migrations/new', { title: 'Create a new schema migration plan' }],
      ['New review role', '/reviewRoles/new', { title: 'Create new Review Role' }],
      ['Metrics (overview)', '/metrics?tab=overview', { title: 'Metrics' }],
      ['Metrics (policy)', '/metrics?tab=policy', { title: 'Metrics' }],
      ['Metrics (entries)', '/metrics?tab=entries', { title: 'Metrics' }],
      ['Metrics (deployment assessments)', '/metrics?tab=deployment-assessments', { title: 'Metrics' }],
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
          cy.title().should('eq', 'Documentation · Bailo')
          checkA11yAndReport(axeContext, true).then((records) => {
            if (records.length > 0) {
              failingPages.push(`${route}: ${summarisePageRecords(records)}`)
            }
          })
        })
        cy.then(() => expect(failingPages, 'documentation pages with violations').to.deep.equal([]))
      })
    })
  })

  describe('Model pages', () => {
    ;['overview', 'releases', 'access', 'deployments', 'registry', 'files', 'settings'].forEach((tab) => {
      it(`Check A11y violations, Model tab: ${tab}`, () =>
        checkPage(`/model/${modelId}?tab=${tab}`, { title: modelName }))
    })

    modelSettingsCategories.forEach(([category, label]) => {
      it(`Check A11y violations, Model settings: ${category}`, () =>
        checkPage(`/model/${modelId}?tab=settings&category=${category}`, { title: modelName, selected: label }))
    })

    it('Check A11y violations, Model card edit mode', () =>
      checkPage(`/model/${modelId}?tab=overview&isEdit=true`, {
        title: modelName,
        element: '[data-test=saveEntryCardButton]',
      }))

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

    dataCardSettingsCategories.forEach(([category, label]) => {
      it(`Check A11y violations, Data card settings: ${category}`, () =>
        checkPage(`/data-card/${dataCardId}?tab=settings&category=${category}`, {
          title: dataCardName,
          selected: label,
        }))
    })

    it('Check A11y violations, Data card edit mode', () =>
      checkPage(`/data-card/${dataCardId}?tab=overview&isEdit=true`, {
        title: dataCardName,
        element: '[data-test=saveEntryCardButton]',
      }))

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
    cy.get(`[aria-label="toggle side drawer expansion"]`).click({ force: true })
  })

  it('Check A11y violations, Expanded side navigation', () => {
    cy.title().should('eq', 'Marketplace · Bailo')
    checkA11yAndReport(axeContext)
  })

  it('Check A11y violations, Mobile navigation', () => {
    cy.viewport(375, 812)
    cy.title().should('eq', 'Marketplace · Bailo')
    checkA11yAndReport(axeContext)
  })
})
