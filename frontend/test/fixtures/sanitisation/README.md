# Markdown HTML sanitisation fixtures

Test inputs for the raw HTML sanitisation in `MarkdownDisplay`, `InlineMarkdownDiff` and `utils/markdownUtils.ts`. Bailo
configures DOMPurify to follow GitHub's `html-pipeline` allowlist, so the tests reuse cases from three upstream
projects.

| Source                                                                                                                                                 | Licence                                  | Used in                                                        |
| ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- | -------------------------------------------------------------- |
| [DOMPurify `test/fixtures/expect.mjs`](https://github.com/cure53/DOMPurify/blob/c88b45ee28df64abdf8754ccf22ea9ea7939a1e6/test/fixtures/expect.mjs)     | Apache-2.0 / MPL-2.0, Copyright cure53   | `dompurifyPayloads.ts` (vendored)                              |
| [html-pipeline `sanitization_filter_test.rb`](https://github.com/gjtorikian/html-pipeline/blob/v2.12.3/test/html/pipeline/sanitization_filter_test.rb) | MIT, Copyright Garen Torikian and GitHub | Translated by hand into `test/common/MarkdownDisplay.spec.tsx` |
| [hast-util-sanitize `test/index.js`](https://github.com/syntax-tree/hast-util-sanitize/blob/7f30d9e6261583efc544ff6a93ba54ca6e53e1b5/test/index.js)    | MIT, Copyright Titus Wormer              | Translated by hand into `test/common/MarkdownDisplay.spec.tsx` |

Translated tests carry a comment naming the upstream test they come from.

## DOMPurify payloads

Only each case's `title` and `payload` are kept. The upstream `expected` values describe DOMPurify's default
configuration, not Bailo's, so the tests check safety invariants (see `test/testUtils/expectSafeHtml.ts`) rather than
exact output.

Payloads are vendored verbatim and are exempt from the project's punctuation rules. Non-ASCII characters are written as
`\uXXXX` escapes so that invisible characters stay visible in review.

To refresh, pick a new DOMPurify commit, then:

1. Download `test/fixtures/expect.mjs` at that commit into an empty directory outside the repository.
2. Check it is still a plain data module (`export default [ ... ]` of `title`/`payload`/`expected` objects).
3. Regenerate `dompurifyPayloads.ts` with the same header, keeping only `title` and `payload` and escaping non-ASCII
   characters.
4. Update the commit SHA in the file header and in the table above.
