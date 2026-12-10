import { describe, expect, test } from 'vitest'

import { buildEmail } from '../../../src/services/smtp/emailBuilder.js'

describe('services > smtp > emailBuilder', () => {
  test('buildEmail > success', () => {
    const title = 'Your model has done something'
    const emailContent = buildEmail(title, [], [], true)

    expect(emailContent?.html).toContain(title)
    expect(emailContent?.subject).toContain(title)
  })

  test('buildEmail > XSS > fail', () => {
    const badString = '<script> alert("This is a bad model"); </script>'
    const emailContent = buildEmail(badString, [], [], true)

    expect(emailContent.html).not.toContain(badString)
  })

  test('buildEmail > text content', () => {
    const emailContent = buildEmail(
      'Title',
      [
        { title: 'Model', data: 'name' },
        { title: 'Version', data: '1.0.0' },
      ],
      [{ name: 'Open', url: 'https://example.com' }],
    )

    expect(emailContent.text).toEqual("Title\n\nModel: 'name'\nVersion: '1.0.0'\n\n\nOpen: 'https://example.com'\n")
  })

  const metadataItems = [
    { title: 'Model ID', data: 'model-abc123' },
    { title: 'Semver', data: '1.2.0' },
    { title: 'Your Role', data: 'MSRO' },
    { title: 'Created By', data: 'Joe Bloggs' },
    { title: 'Releases', data: '1.0.0, 1.1.0, 1.2.0' },
  ]
  const actionItems = [
    { name: 'Open Release', url: 'https://example.com/model/model-abc123/release/1.2.0' },
    { name: 'See Reviews', url: 'https://example.com/review?category=release' },
    { name: 'Open Model', url: 'https://example.com/model/model-abc123' },
  ]

  test.each([
    [0, 2],
    [1, 2],
    [5, 3],
  ])('buildEmail > html includes all %i metadata items and %i actions', (metadataCount, actionCount) => {
    const metadata = metadataItems.slice(0, metadataCount)
    const actions = actionItems.slice(0, actionCount)

    const { html } = buildEmail('Release 1.2.0 is ready for your review', metadata, actions)

    expect(html).toContain('Release 1.2.0 is ready for your review')
    for (const { title, data } of metadata) {
      expect(html).toContain(title)
      expect(html).toContain(data)
    }
    for (const { name, url } of actions) {
      expect(html).toContain(name)
      // Handlebars escapes '=' in the query string as an HTML entity, which browsers decode
      expect(html).toContain(`href="${url.replaceAll('=', '&#x3D;')}"`)
    }
    expect((html as string).match(/class="detail-row"/g) ?? []).toHaveLength(metadataCount)
  })

  test('buildEmail > html is pre-compiled, with no MJML left to render', () => {
    const { html } = buildEmail('Title', metadataItems, actionItems)

    expect(html).not.toMatch(/<\/?mj-/)
    expect(html).not.toContain('{{')
  })

  test('buildEmail > html escapes values', () => {
    const { html } = buildEmail('Title', [{ title: 'Note', data: 'say "hello"' }], [])

    expect(html).toContain('say &quot;hello&quot;')
  })
})
