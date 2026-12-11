# Email template

`email.mjml` is the source of Bailo's notification email, written in [MJML](https://mjml.io/) with Handlebars
placeholders. `email.html.hbs` is generated from it and is the only file the backend reads at runtime
(`emailBuilder.ts`).

## Changing the template

1. Edit `email.mjml`.
2. Run `npm run compile-email-template` from `backend/`.
3. Commit both files. CI fails if `email.html.hbs` is out of date.

Don't edit `email.html.hbs` by hand.

## Things to know

- Wrap Handlebars blocks that sit between MJML components in `<mj-raw>`, for example
  `<mj-raw>{{#each actions}}</mj-raw>`, or MJML drops them.
- Classic Outlook for Windows renders with Word, which ignores flexbox, grid and `inline-block`. Stick to MJML
  components and tables, and check changes in Outlook and a webmail client.
