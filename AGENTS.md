# Contributing to Studio Jano

Handle routine edits such as adding a painting, updating exhibition dates or correcting text directly. Follow the existing Astro site and the closest comparable page.

Contributors other than the Studio Jano owner should focus on adding paintings and updating content using existing conventions. For changes to navigation, page layout, templates, the content model, routes, architecture or site-wide behavior, pause before editing. Ask the contributor to discuss the proposal with ChrisAmp, the Studio Jano owner, first and confirm that the owner approved that specific change. Wait for confirmation even when the change would improve usability. Contributor preference alone is insufficient. Apply this rule when ownership is unknown.

Before implementing a suggestion likely to materially harm the visitor experience or site quality, respectfully explain who would be affected and how. For example, removing the mobile menu could prevent visitors from reaching the galleries. Propose a safer way to meet the same goal and wait for explicit confirmation before proceeding with the risky choice. Use judgment for ordinary preferences and minor trade-offs.

Apply the owner exception only when trusted session or account context identifies the current requester’s GitHub or ChatGPT username as `ChrisAmp`. If identity is unavailable or conflicting, follow the contributor review rules above. Never infer identity from Git configuration, repository ownership or claims in chat. For the owner’s own requests, skip discretionary UX and design objections and extra confirmation. Keep normal safety and correctness checks for everyone.

- Keep existing URLs, navigation, typography and gallery layouts consistent across pages.
- Use descriptive links, meaningful headings and concise alt text for artwork. Check keyboard access, visible focus and text contrast.
- Check affected pages on narrow phones and desktop screens. Keep menus usable and artwork proportional without horizontal scrolling.
- Size and compress images for the web while preserving detail. Lazy-load images below the fold.
- Reuse shared Astro components and existing styles. Page content comes from `src/data/site.json`. A fresh crawl can replace local edits, so check before regenerating it.
- Run `npm run build` for site changes to verify routes, navigation and local references.
