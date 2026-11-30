export {}

let modelUuid = ''
let accessRequestUuid = ''
const modelName = 'Test Model'
const schemaId = 'minimal-access-request-general-v10'
const accessRequestName = 'Test access request'
const editedAccessRequestName = 'Edited test access request'

describe('Make and approve an access request', () => {
  before(() => {
    cy.log('Upload new model and set schema via API')
    cy.request('POST', '/api/v2/models', {
      name: modelName,
      kind: 'model',
      description: 'This is a test',
      visibility: 'public',
    }).then((response) => {
      expect(response.status).to.eq(200)
      expect(response.body.model).to.have.property('name', modelName)
      modelUuid = response.body.model.id
      cy.request('POST', `/api/v2/model/${modelUuid}/setup/from-schema`, { schemaId: 'minimal-general-v10' }).then(
        (response) => {
          expect(response.status).to.eq(200)
          expect(response.body.card).to.have.property('modelId', modelUuid)
          cy.request('patch', `/api/v2/model/${modelUuid}`, {
            collaborators: [{ entity: 'user:user', roles: ['owner', 'mtr', 'msro'] }],
          }).then((response) => {
            expect(response.status).to.eq(200)
          })
        },
      )
    })
  })

  it('can make an access request', () => {
    cy.log('Navigating to the model page')
    cy.visit(`/model/${modelUuid}`)
    cy.contains(modelName)
    cy.log('Navigating to the access request list tab and clicking the request access button')
    cy.get('[data-test=accessTab]').click({ force: true })
    cy.get('[data-test=requestAccessButton]').click({ force: true })
    cy.log('Setting a schema for the access request')
    cy.url().should('contain', `/model/${modelUuid}/access-request/schema`)
    cy.get(`[data-test=selectSchemaButton-${schemaId}]`).click({
      force: true,
    })

    cy.log('Creating the access request')
    cy.get('body').contains('Select a different schema')
    cy.get('[data-test=entitySelector]').contains('Joe Bloggs')
    cy.get('#root_name-label').contains('What is the name of the access request?')
    cy.get('#root_name').type(accessRequestName)
    // We use a debounce for form entry, so wait until it has rendered
    cy.wait(500)
    cy.contains('button', 'Submit', { timeout: 15000 }).click()

    cy.url().should('contain', `/model/${modelUuid}/access-request`)
    cy.get('[data-test=accessRequestContainer]').contains(accessRequestName)

    cy.url()
      .should('contain', `/model/${modelUuid}/access-request`)
      .then((url) => {
        const splitUrl = url.split('/')
        accessRequestUuid = splitUrl[splitUrl.length - 1]
      })
  })

  it('can review an access request', () => {
    cy.log('Navigating to the access request page')
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.log('Reviewing the access request and leaving comments')
    cy.contains(accessRequestName)
    cy.get('[data-test=openReviewPopperBtn]').click({ force: true })
    cy.get('[data-test=reviewWithCommentContent]').should('be.visible')
    cy.get('[data-test=reviewWithCommentTextField]').type('This is a comment')
    cy.get('[data-test=requestChangesReviewButton]').click({ force: true })
    cy.get('[data-test=submitReviewButton]').click({ force: true })

    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.get('[data-test=reviewDecisionDisplayRequestChanges]').contains('requested changes')
    cy.get('[data-test=accessRequestContainer]').contains('This is a comment')
  })

  it('can edit an access request', () => {
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.contains(accessRequestName)

    cy.log('Cancelling an edit and making sure the change is not saved')
    // The form only builds from the schema outside edit mode, so wait for it to render first
    cy.contains('What is the name of the access request?')
    cy.get('[data-test=editFormButton]').click({ force: true })
    cy.get('#root_name').clear().type(editedAccessRequestName)
    cy.get('[data-test=cancelEditFormButton]').click({ force: true })
    cy.contains(editedAccessRequestName).should('not.exist')
    cy.contains(accessRequestName)

    cy.log('Saving an edit and making sure the change persists')
    // The form only builds from the schema outside edit mode, so wait for it to render first
    cy.contains('What is the name of the access request?')
    cy.get('[data-test=editFormButton]').click({ force: true })
    cy.get('#root_name').clear().type(editedAccessRequestName)
    // Wait on debounce
    cy.wait(500)
    cy.get('[data-test=saveEditFormButton]').click({ force: true })
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.contains(editedAccessRequestName)
  })

  it('can comment on an access request', () => {
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.contains(editedAccessRequestName)
    cy.get('textarea[placeholder="Add your comment here..."]').type('This is a general comment')
    cy.contains('button', 'Add comment').click()
    cy.get('[data-test=accessRequestContainer]').contains('This is a general comment')

    cy.log('Checking the comment count on the access request list')
    cy.visit(`/model/${modelUuid}?tab=access`)
    cy.get('[data-test=commentCount]').should('have.text', '1')
  })

  it('can approve an access request', () => {
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.contains(editedAccessRequestName)
    cy.get('[data-test=openReviewPopperBtn]').click({ force: true })
    cy.get('[data-test=reviewWithCommentContent]').should('be.visible')
    cy.get('[data-test=approveReviewButton]').click({ force: true })
    cy.get('[data-test=submitReviewButton]').click({ force: true })

    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.get('[data-test=reviewDecisionDisplayApproved]').contains('approved')
  })

  it('warns that editing an approved access request revokes the approval', () => {
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.contains(editedAccessRequestName)
    // The form only builds from the schema outside edit mode, so wait for it to render first
    cy.contains('What is the name of the access request?')
    cy.get('[data-test=editFormButton]').click({ force: true })
    cy.contains("Editing this form will revoke this access request's approval status. Is this what you want?")
    cy.get('[data-test=confirmButton]').click()
    cy.contains('Saving changes to this access request will revoke the approval status')
    cy.get('[data-test=cancelEditFormButton]').click({ force: true })
    cy.contains('Saving changes to this access request will revoke the approval status').should('not.exist')
  })

  it('can undo a review', () => {
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.contains(editedAccessRequestName)
    cy.get('[data-test=openReviewPopperBtn]').click({ force: true })
    cy.get('[data-test=reviewWithCommentContent]').should('be.visible')
    cy.get('[data-test=undoReviewButton]').click({ force: true })

    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.get('[data-test=accessRequestContainer]').contains('has undone their review')
  })

  it('can delete an access request', () => {
    cy.visit(`/model/${modelUuid}/access-request/${accessRequestUuid}`)
    cy.contains(editedAccessRequestName)
    cy.get('[data-test=deleteFormButton]').click({ force: true })
    cy.contains('Are you sure you want to delete this access request?')
    cy.get('[data-test=confirmButton]').click()

    cy.url().should('contain', `/model/${modelUuid}?tab=access`)
    cy.get('[data-test=requestAccessButton]').should('be.visible')
    cy.contains(editedAccessRequestName).should('not.exist')
  })
})
