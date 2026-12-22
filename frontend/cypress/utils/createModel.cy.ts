interface CreateModelOptions {
  name: string
  kind?: 'model' | 'data-card'
  schemaId?: string
  collaborators?: { entity: string; roles: string[] }[]
}

/** Creates an entry from the `model.json` fixture, applies a schema and optionally sets collaborators. Yields the ID. */
const createModel = ({ name, kind = 'model', schemaId = 'minimal-general-v10', collaborators }: CreateModelOptions) =>
  cy
    .fixture('model')
    .then((model) => cy.request('POST', '/api/v2/models', { ...model, name, kind }))
    .then((response) => {
      expect(response.status).to.eq(200)
      expect(response.body.model).to.have.property('name', name)
      const modelId: string = response.body.model.id

      cy.request('POST', `/api/v2/model/${modelId}/setup/from-schema`, { schemaId }).then((response) => {
        expect(response.status).to.eq(200)
        expect(response.body.card).to.have.property('modelId', modelId)
      })
      if (collaborators) {
        cy.request('PATCH', `/api/v2/model/${modelId}`, { collaborators }).its('status').should('eq', 200)
      }

      return cy.wrap(modelId)
    })

export default createModel
