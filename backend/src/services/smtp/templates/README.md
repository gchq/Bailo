# Email template

Bailo's notification emails use one template:

| File             | Purpose                                                                                                                    |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `email.mjml`     | The source. Written in [MJML](https://mjml.io/) with Handlebars placeholders. Edit this file to change the email's design. |
| `email.html.hbs` | Generated from `email.mjml`. Plain HTML with Handlebars placeholders. This is the only file the backend reads at runtime.  |

`emailBuilder.ts` compiles `email.html.hbs` with Handlebars once at start-up and fills in each email's title, details
and buttons. MJML is not a dependency of the backend, so nothing compiles MJML at runtime.

## Changing the template

1. Edit `email.mjml`.
2. Regenerate the HTML from `backend/`:

   ```bash
   npm run compile-email-template
   ```

   This runs a pinned version of the MJML command-line tool through `npx` with strict validation, so it fails on invalid
   MJML. It downloads MJML on first use rather than installing it into the project.

3. Commit both `email.mjml` and `email.html.hbs`.

Do not edit `email.html.hbs` by hand. It is overwritten the next time the template is regenerated, and it is excluded
from Prettier so that formatting does not alter the Outlook-specific markup MJML generates.

## Things to know when editing

- **Placeholders:** the template receives `title`, `metadata` (a list of `{ title, data }`) and `actions` (a list of
  `{ name, url }`). Values are sanitised in `emailBuilder.ts` and escaped by Handlebars.
- **Handlebars blocks around MJML components**, such as `{{#each}}` and `{{#if}}`, need each tag wrapping in `<mj-raw>`
  so they survive compilation, for example `<mj-raw>{{#each actions}}</mj-raw>`. Blocks inside `<mj-table>` don't,
  because its content is passed through as HTML. The details section uses `{{#if metadata.length}}` so that emails with
  no details don't show an empty gap.
- **Email clients** support far less HTML and CSS than browsers. Classic desktop Outlook for Windows uses Word's
  rendering engine and ignores flexbox, grid and `inline-block`. Keep layouts to MJML components and tables, and check
  changes in Outlook and a webmail client.
- **Header colours:** the header's gradient and angled edge are CSS (`linear-gradient`, `transform`) that classic
  Outlook ignores. Each header section therefore also has a solid `background-color` (the middle of its gradient), which
  Outlook shows instead. The gradient CSS is `!important` and also targets each section's inner table, so browsers still
  show the gradient. If you change the gradient colours, update the fallback colours to match.
- **Tests** in `backend/test/services/smtp/emailBuilder.spec.ts` check every detail and button is rendered, and that no
  MJML remains in the output.
