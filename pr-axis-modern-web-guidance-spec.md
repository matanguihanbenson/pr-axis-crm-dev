# pr-axis Modern Web Guidance spec (coding-agent enforcement spec)

This spec enforces modern web standards in the repo you are working in now. You work in one repo at a time, the one you are in now. It is a cross-cutting spec, not a product spec. It does not build a feature. It tells the agent how to write the code for every feature, so nothing ships like it was written in 2019.

Companion files: the CRM platform rules.md (§12, the same rules in short form) and AGENTS.md (the short version), the platform spec (pr-axis-crm-platform-spec.md, §0 rule 11 and §3.6), the landing page spec (pr-axis-dev-landing-page-spec.md), the onboarding subdomain spec (pr-axis-crm-onboarding-subdomain-spec.md). Read this spec before writing code in this repo, in every build phase. If this spec disagrees with a product spec on a web platform choice, this spec wins and the product spec must be corrected to match.

## 0. How to read this spec (rules for the coding agent, read first)

This spec is the authority for how the agent writes web code in this repo, the one you are working in now. If it disagrees with AGENTS.md or rules.md, this spec wins and those files must be corrected to match.

Read AGENTS.md and rules.md in full before writing code in every build phase. They contain the rules that apply to every file in the repo.

Do not invent a table, field, component, route, or endpoint that is not in the product spec. If one is missing, flag it, do not create it. This spec governs how code is written, not what is built.

No em-dashes in any user-facing copy. Use commas or periods. American English throughout.

Never invent copy. Every label, heading, and message comes from the product spec, the brand document, or a source riv approved. If copy is missing, flag it, do not write your own.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand. Do not touch the private app repo, DNS, Cloudflare, Name.com, or any Vercel setting outside the repo being built.

Report progress at the end of each build phase: what was built, what was tested, what failed. Report QA as pass/fail per gate (§7). If any gate fails, say which one and why, and do not claim the work is done.

Save this spec file at the repo root, next to AGENTS.md and rules.md, in this repo, the one you are working in now. It is a standing rule, read in full before writing code in every build phase, not a one-time instruction.

Fold this spec into the standing rules. Using this spec, update AGENTS.md and rules.md in the repo root so the modern web guidance rules live in the standing rules. Add the new rules, do not change or remove any existing rule, and do not paraphrase this spec, carry its rules over as written. Then save this spec at the repo root too (rule 8).

## 1. What this is, and why it exists

AI coding agents learn from years of old code, so they default to older patterns and write bloated JavaScript for jobs the browser now does natively. Ask one for a pop-up menu and it builds it from div elements plus click listeners, when the browser now has the Popover API. Ask one for a textarea that grows and it writes 30 lines of JavaScript, when one CSS rule (field-sizing: content) does it. The code works, but it is slower, less accessible, and harder to maintain than the modern version, and a web expert can almost always find a better way.

Chrome, Edge, Firefox, and MDN publish Modern Web Guidance to fix this. It is a set of expert-written guides, built on Baseline browser support data, that the agent consults while coding. Version 1.0 shipped 10 Nov 2026, with 203 guides covering 250 web platform features, and a modernization workflow that scans an existing codebase for outdated patterns. Chrome's own evals show agents without it pass about 50% of modern web checks, and about 90% with it. In one production evaluation, note inc. went from 61% to 94% by steering agents to native HTML and CSS instead of custom JavaScript.

This spec makes Modern Web Guidance mandatory in this repo. The agent installs it, consults it while coding, and runs its legacy scan on existing code. The result is code that uses what the browser already provides, instead of reinventing it in JavaScript.

## 2. Decisions locked (riv, 28 Nov 2026)

Modern Web Guidance is mandatory in the repo you are working in now. Install it at the start of the build, in the repo root, before writing code. Riv sends this same spec to each repo separately, one at a time.

Baseline is the line for browser support. A web platform feature is used only when it is Baseline Widely Available, unless the product spec says otherwise. A feature that is only Baseline Newly Available needs a fallback, or riv's approval to use it without one.

Native first. Before writing JavaScript for a UI behaviour, the agent checks whether a native HTML or CSS feature does the job. If the guide says native, the agent uses native. A custom JavaScript implementation of a native feature is a failed QA gate.

The legacy scan runs on every existing codebase at the start of the build and again before reporting done. Only the fixes riv approves are applied.

The video riv saw was about agents writing 2019 code. The fix in this spec is the same in every repo riv sends it to.

## 3. Install, in this repo

Modern Web Guidance is installed in this repo, in the repo root. Run the install at the start of the build, before writing code.

Install: `npx modern-web-guidance@latest install`
Update an earlier install: `npx modern-web-guidance@latest update`
Record the installed version in the build report. Re-check for a new version at the start of every build phase.

The install adds the skill to the agent's workflow in that repo. The agent consults the guides while coding, searching them for the task at hand (a dialog, a tooltip, a form, an animation), and pulls the right guide into context. The search runs fully offline.

If the install fails or the agent's harness does not support the skill, the agent flags it and does not proceed to write web code until riv says how to proceed. It does not silently code without the guidance.

You work in one repo at a time. Install it in the repo you are in now. Riv sends this spec to each repo separately, so another repo gets its own install when riv sends this spec there. Do not worry about other repos.

## 4. Baseline, the browser support line

Baseline is the shared standard from the WebDX Community Group for whether a web platform feature is safe to use. It has two stages.

Newly available. The feature works in all core browsers: Chrome and Edge, Firefox, and Safari, on desktop and mobile. This is the point it becomes interoperable. It is a signal to start learning it, not a signal to ship it without a fallback.

Widely available. 30 months after it became newly available. This is the point most sites can use it without worrying about support. About 95% of users globally have a browser that supports it by then. This is the line for pr-axis.

Rules for the agent:

- Use a web platform feature only when it is Baseline Widely Available, unless the product spec says otherwise.
- A feature that is only Baseline Newly Available needs a fallback for browsers that do not have it, or riv's approval to use it without one. The fallback is in the code, not in a comment promising one later.
- Never guess a feature's status. Check it on webstatus.dev or MDN, or ask the Modern Web Guidance skill, before using it. A blog post from the month of release does not establish the status.
- Record the Baseline status and the date for every feature the agent relies on that is less than 30 months past newly available, in the build report. A feature with no recorded status is a failed QA gate.
- The Baseline target is a rolling window. As new features become widely available, the agent may use them. Re-check the status at the start of every build phase.

## 5. Native first, the features the agent must use

Before writing JavaScript for a UI behaviour, the agent checks the Modern Web Guidance guides for a native HTML or CSS feature that does the job. If the guide says native, the agent uses native. These are the cases that come up most often in pr-axis work. The list is not exhaustive. The guides are the authority.

A dialog or modal uses the `<dialog>` element, not a div plus click listeners and focus trapping written by hand. The browser handles focus, Escape, and the backdrop.

A pop-up menu, tooltip, or dropdown uses the Popover API, not a div plus JavaScript. The browser handles keyboard navigation, focus, and dismissal.

A textarea that grows as the user types uses `field-sizing: content`, not a resize script.

Scroll-linked animation uses scroll-driven animations, not a scroll listener that sets a style on every frame.

A page transition uses View Transitions, not a manual fade written in JavaScript.

A layout that adapts to its container uses container queries, not a resize observer that toggles a class.

A form uses native form validation and autofill, not custom JavaScript controls that break autofill on mobile.

A light and dark theme uses `color-scheme` and `prefers-color-scheme`, not a JavaScript theme switcher that repaints the page.

An accordion, a disclosure, or a collapsible section uses `<details>` and `<summary>` where the design allows, not a div plus a toggle script.

A custom JavaScript implementation of a native feature is a failed QA gate, unless the guide says the native feature does not cover the case, and the build report states why.

## 6. The areas models miss, pay extra attention

Chrome's evals show agents fall short in four areas even when they know the basics. The agent pays extra attention here, and the QA gates check them.

Accessibility. Keyboard focus and inert management, prefers-reduced-motion support, and accessible form validation. A bad ARIA attribute makes a page less accessible than no ARIA at all, so the agent does not add ARIA the guide does not ask for. Every interactive element is reachable by keyboard. Every animation honors prefers-reduced-motion. Every form error is announced to assistive technology.

Performance. Main-thread task scheduling (no task blocks the main thread for more than 50 milliseconds), offscreen rendering isolation, layout shift prevention, and image loading priority (the largest image gets priority, the rest do not). The agent does not add a dependency to solve a performance problem the browser solves natively.

Security. Safe HTML sanitization (never raw HTML from user input), a strict Content Security Policy, and passkeys for login where the product spec calls for them. The agent never writes dangerouslySetInnerHTML, and never relaxes the Content Security Policy to make a feature work.

User experience. Swipe and touch gestures, dialog and popover transitions, and light and dark theme implementations. Transitions use the browser's animation features, not a JavaScript timer.

## 7. Legacy scan, modernizing existing code

Most pr-axis work happens in codebases that already exist, and those codebases accumulate outdated workarounds, unnecessary dependencies, and polyfills that are no longer needed. Version 1.0 adds a modernization workflow that scans the code for them.

Run the scan at the start of the build, on the repo being built: `npx modern-web-guidance@latest legacy-scan .`

Run it again before reporting done, on the same repo.

The scan checks HTML, CSS, JavaScript, and package.json for outdated patterns, using static analysis. It covers the subset of guides where legacy code can be detected. It does not catch everything, so the agent still consults the guides while coding.

The scan is a pass over the whole existing codebase, not only new code. It can run as its own task, outside a feature build, on the entire repo. The agent brings the plan to riv, and only the approved fixes are applied. This is how the current codebase is brought into line, over time, without rebuilding it.

Review the findings with riv. Propose a modernization plan: which findings to fix, which to leave, and why. Apply only the fixes riv approves. Do not modernize for its own sake. A finding that is not approved stays as it is, and the build report lists it as not done.

No polyfill for a Baseline feature. If a feature is Baseline Widely Available, do not add a polyfill, a workaround, or a dependency for it. Remove a polyfill the scan flags as no longer needed, once riv approves the removal.

The build report lists the scan result: the findings, which were fixed, which were left and why, and every native feature used in place of custom JavaScript.

## 8. QA gates (all must pass in dev before the agent reports done)

All gates run in the dev environment, on the repo being built, never on prod. Prod is never used for testing.

Modern Web Guidance is installed in this repo's root, and the build report states the installed version.

Every web platform feature the new code relies on is Baseline Widely Available, verified on webstatus.dev or MDN or through the skill, or it has a fallback in the code, or riv approved its use without one. No feature is used on a guess.

No custom JavaScript implementation of a native feature exists in the new code. For each UI behaviour in the build (dialog, menu, tooltip, growing textarea, scroll animation, page transition, accordion), the implementation uses the native feature from §5, or the build report states why the native feature does not cover the case.

Accessibility: every interactive element is reachable by keyboard, every animation honors prefers-reduced-motion, and every form error is announced. No ARIA attribute exists that the guide did not ask for.

Performance: no task in the new code blocks the main thread for more than 50 milliseconds, and the largest image on each page gets loading priority. No layout shift is introduced by the new code.

Security: no dangerouslySetInnerHTML, no raw HTML from user input, and the Content Security Policy is not relaxed for the new code.

The legacy scan was run at the start of the build and again before reporting done. The build report lists the findings, which were fixed, which were left and why. No polyfill remains for a Baseline Widely Available feature, unless riv approved keeping it.

Report the QA results as a list with pass/fail per gate. If any gate fails, say which one and why, and do not claim the work is done.

## 9. What NOT to do, and what to do instead

When you are unsure what to do, use this order. The product spec decides what to build. This spec decides how to write it. The guides decide the modern way to do it. Old code and old habits decide nothing. Never guess. If two rules seem to disagree, flag it and ask riv. Do not pick one silently.

Do not write JavaScript for a job the browser does natively. Use the native feature instead. A dialog uses `<dialog>`, a menu uses the Popover API, a growing textarea uses `field-sizing: content`.

Do not use a web platform feature without checking its Baseline status. Check webstatus.dev or MDN, or ask the skill, then use it. Do not guess, and do not trust a blog post from the month of release.

Do not add a polyfill, a workaround, or a dependency for a Baseline Widely Available feature. Use the feature directly. If the scan flags a polyfill as no longer needed, propose removing it and wait for riv's approval.

Do not add ARIA the guide does not ask for. Use the native element instead, which carries its own accessibility. A bad ARIA attribute makes a page less accessible than no ARIA at all.

Do not use XMLHttpRequest, document.write, var for new declarations, or a jQuery-era pattern in new code. Use fetch, const and let, and modern JavaScript.

Do not skip the legacy scan, and do not apply a fix that was not approved. Run the scan, bring the plan to riv, apply only the approved fixes. A finding that is not approved stays as it is.

Do not claim the guidance is installed if the install failed. Flag it and stop. Do not write web code until riv says how to proceed.

Commit and push each batch as `agents/rules/commits.md` says: no attribution footer, and the author `mark.up1109@gmail.com`. Deploying stays with riv; he deploys `main` by hand.
