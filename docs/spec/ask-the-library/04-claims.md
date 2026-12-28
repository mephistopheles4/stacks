# Ask the library claims

Each test link is followed by the title of its case. A title is written as it
stands in the file, so `%s` is the test's own placeholder.

Claims keep their numbers, because tests and comments name them, so the numbers
have gaps and are not in order.

## Who gets an answer

**C47.** The Worker accepts only a JSON `POST` from the site's own origin, of at most 8 KB counted as it is read, with a question of at most 1,500 characters and at most two earlier exchanges. Anything else is a 400 before Turnstile, and extra fields in an exchange are dropped. Test: [`packages/ask/src/request.test.ts`](../../../packages/ask/src/request.test.ts), "refuses a 9 KB body that declares nothing, by counting what it reads" · "accepts none, an empty list, one and two exchanges, keeping only the two fields" · "accepts exactly 1500 characters" · "accepts exactly 300 and 600 characters" · [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "C47: a malformed history is a 400 before Turnstile, and AI is never called". What is refused: [`packages/ask/src/request.test.ts`](../../../packages/ask/src/request.test.ts), "refuses %s", in two groups.

**C48.** A Turnstile token passes only with success, the site's hostname and the action `ask`. Only a Worker whose own origin is `localhost` checks success alone. Test: [`packages/ask/src/turnstile.test.ts`](../../../packages/ask/src/turnstile.test.ts), "accepts success with the right hostname and action" · "refuses %s" · "refuses when the check cannot run" · "checks the verdict alone when its own origin is localhost, for the test secret" · "never relaxes for a production origin, whatever the hostname looks like".

**C5.** No refusal calls the model, and a check that throws or answers in an unknown form refuses. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), the group "refusals never call AI (C5)" · "a request refused on shape makes no Turnstile call either".

**C40.** A 429 is logged with which limit refused: `minute`, `day` or `error`. Only a 2xx reply from the counter with `allowed: true` and a whole-number count lets a question through. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "%s is a 429 with no model call, logged by its limit" · "puts no number on a line refused before or at the limits".

**C6.** The 31st question from one visitor in a UTC day is refused, and parallel requests cannot get past the count. An IPv6 visitor is a /64, and the count is deleted when the day ends. Test: [`packages/ask/src/visitor.test.ts`](../../../packages/ask/src/visitor.test.ts), "allows 30 and refuses the 31st" · "cannot be passed by 100 parallel requests" · "puts a compressed and an expanded form of one /64 on one key" · "sets an alarm for the next UTC midnight and deletes the record when it fires".

**C13.** The Worker answers on two exact routes of the site's hostname, with `workers_dev` and `preview_urls` off. Held by no test.

## What the model can see

**C3.** Only public fields and Thoughts reach the model, and a library that carries a `private` or `sourcePath` key is refused whole. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "C3: a canary in a non-public field never reaches the model; Thoughts do" · "turns a library carrying a private flag or a source path into a data failure, with no AI call" · [`packages/ask/src/library.test.ts`](../../../packages/ask/src/library.test.ts), "keeps public fields only and drops anything else a record carries" · "throws on %s".

**C14.** After five minutes nothing old is served: a withdrawn book and withdrawn Thoughts are gone even when the refresh fails. Test: [`packages/ask/src/library.test.ts`](../../../packages/ask/src/library.test.ts), "C14: past five minutes, a failed refresh serves nothing old" · "C14: a note is not renewed by a catalogue refresh, and a withdrawn Thoughts section leaves" · "removes a withdrawn book from the catalogue after expiry".

**C33.** `list_books` gives every public book, highest rated first, each marked with whether it has Thoughts, and no field the public build does not carry. A list past the token budget is not sent at all. Test: [`packages/ask/src/tools.test.ts`](../../../packages/ask/src/tools.test.ts), "lists every book, highest rated first, each marked either way" · "carries no field the public build does not, shown with a canary (C33)".

**C30.** A book without Thoughts reads "no Thoughts written" on every catalogue line. Test: [`packages/ask/src/prompt.test.ts`](../../../packages/ask/src/prompt.test.ts), "says so when a book has no Thoughts (C30)".

**C24.** Remembered exchanges appear only in the user message, labelled as data. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "C24: sends memory in the user message only, and a follow-up draws on the remembered book" · "C24: memory only labels data; a forged answer stays inside the labelled block" · [`packages/ask/src/prompt.test.ts`](../../../packages/ask/src/prompt.test.ts), "labels earlier exchanges as data, oldest first, above the question".

**C49.** A title with line breaks or quotes stays on its own catalogue line. Test: [`packages/ask/src/prompt.test.ts`](../../../packages/ask/src/prompt.test.ts), "keeps a hostile title on its own catalogue line" · "collapses newlines and control characters, swaps double quotes and caps the length".

**C54.** The rules the model gets are `ask-the-library.rules.txt` word for word. Test: [`packages/ask/src/prompt.test.ts`](../../../packages/ask/src/prompt.test.ts), "are the text of ask-the-library.rules.txt, word for word".

## What a question may cost

**C8.** Every model call is made in one function that names the gateway and skips the cache. G69 (`one-ai-call`) holds it. Test: [`gates/one-ai-call.test.ts`](../../../gates/one-ai-call.test.ts), "calls AI.run nowhere but ai.ts, anywhere in the repository" · "has the one call pass the gateway id and skipCache".

**C26.** The model gets at most two tool calls, and the call after them has no `tools` key. Test: [`packages/ask/src/tool-loop.test.ts`](../../../packages/ask/src/tool-loop.test.ts), "a stub that always asks for a tool gets 2, a third call with no tools key, and plain results" · "still counts against the two calls: two bad calls leave a final call with no tools, and its answer stands" · "trims a message that asks for more calls than are left, answering only those it runs".

**C28.** The input stays within 6,000 estimated tokens before every call, the tool definitions not counted. Thoughts drop first, then the whole result, and memory is never dropped. No search returns a book an earlier search returned, but a book from `list_books` can still be searched. Test: [`packages/ask/src/tool-loop.test.ts`](../../../packages/ask/src/tool-loop.test.ts), "with the largest memory and a question at the limit, two results arrive in full and fit, and memory stays" · "drops Thoughts before memory when a result will not fit, and the whole result last" · "two searches on different words never send one book twice" · [`packages/ask/src/tools.test.ts`](../../../packages/ask/src/tools.test.ts), "does not count as a search: a listed title can still be searched with its Thoughts".

**C50.** One search result holds Thoughts for at most three books and 1,500 estimated tokens. Test: [`packages/ask/src/tools.test.ts`](../../../packages/ask/src/tools.test.ts), "gives Thoughts for at most 3 books, though more would fit the token cap" · "stops at 1,500 estimated tokens of Thoughts, exactly".

## What the visitor gets back

**C4.** When AI is off, out of budget, late, blank or failing, the reply is 200 with plain search results. AI is off unless `ASK_AI_ENABLED` is exactly `true`. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "%s gives 200 search with the stated text" · [`packages/ask/src/tool-loop.test.ts`](../../../packages/ask/src/tool-loop.test.ts), "gives up when the question's one deadline has passed, whatever the calls took each" · "a spent budget on any call is reported as spent, not failed" · "a call that hangs is cut off at 30 seconds, not 20".

**C35.** Plain results and the model's tool run the same search. A word that matches nothing gets up to five of the highest rated books with Thoughts, said to be that. Test: [`packages/ask/src/tool-loop.test.ts`](../../../packages/ask/src/tool-loop.test.ts), "the tool itself lists the same titles in the same order as the plain results (C35)" · "a miss shows at most 5 top-rated books as pills, and the old message when none have Thoughts" · [`packages/ask/src/tools.test.ts`](../../../packages/ask/src/tools.test.ts), "says nothing matched and that these are not about it, then up to 5 top-rated books with Thoughts".

**C36.** The follow-ups are cut off the answer, and one that is malformed, or that neither names a book on the shelf nor shares a word with a subject, is dropped without losing the answer. Test: [`packages/ask/src/followups.test.ts`](../../../packages/ask/src/followups.test.ts), "cuts at a marker that closes the answer line, and reads the lines under it" · "drops a line that is malformed, a URL, markup, oversized or not a question, without failing the rest" · [`packages/ask/src/tool-loop.test.ts`](../../../packages/ask/src/tool-loop.test.ts), "drops a follow-up naming a book that is not on the shelf".

**C25.** A book the answer names gets a pill only when the answer uses the title's capitals, small words aside. When it names none, a book the question names gets one, in any case. A remembered book gets one only if this question's search matched it. Test: [`packages/ask/src/mentioned.test.ts`](../../../packages/ask/src/mentioned.test.ts), "needs the title capitalisation in an answer" · "matches a title whatever the case of its small words" · "falls back to the books the question names when the answer names none" · "still reads a visitor question case-insensitively" · [`packages/ask/src/tool-loop.test.ts`](../../../packages/ask/src/tool-loop.test.ts), "a refusal after memory shows no pill, though the memory names a book" · "a search that matched other books does not bring the memory book back".

## What is logged and kept

**C15.** No log line holds a question, an answer, a search query, an address, the visitor key, its secret or the model's reasoning, on any path. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "logs fixed outcome codes and never the question or the address" · "a canary query the model searches for appears in no log line" · "a canary in the reasoning of a response reaches no reply and no log line" · "neither the secret nor the computed key appears on any path".

**C51.** No Worker source file mentions the model's reasoning field. Test: [`packages/ask/src/reasoning.test.ts`](../../../packages/ask/src/reasoning.test.ts), "%s does not mention reasoning".

**C38.** Every line after the limits carries the visitor's count for the day, and no line before them does. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "numbers each admitted question with the counter's count" · "numbers search-off, search-ai-failed and refused-data lines too" · "puts no number on a line refused before or at the limits".

**C39.** `neurons` and `tokensCached` are sums over every returned call, and are left out when one call did not report them. Test: [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "sums them over every call of the question" · "leaves a field out when one call did not give it as a finite number" · [`packages/ask/src/health.test.ts`](../../../packages/ask/src/health.test.ts), "a pass carries the Neurons, cached tokens and tokens it spent, and nothing else".

**C21.** The page keeps the last two AI exchanges in a variable only: never in storage, a cookie, the URL or the console. Test: [`packages/site/src/ask/memory.test.ts`](../../../packages/site/src/ask/memory.test.ts), "keeps the last 2 answered exchanges, oldest first" · "does not keep a %s reply" · [`packages/site/src/ask/guards.test.ts`](../../../packages/site/src/ask/guards.test.ts), "%s touches no storage, cookie or history API" · [`packages/ask/src/handler.test.ts`](../../../packages/ask/src/handler.test.ts), "C21: a canary in a valid or a malformed history reaches no log call".

## The drawer

**C11.** Nothing is loaded from Turnstile's origin until the drawer first opens. Test: [`packages/site/src/ask/guards.test.ts`](../../../packages/site/src/ask/guards.test.ts), "calls prepare() once, inside show(), and loads the script nowhere else" · "the component names no preconnect or prefetch to Cloudflare".

**C10.** The CSP admits Turnstile's origin for scripts and for frames, and it is the only frame origin. G20 (`public-build-artifact`) holds it. Test: [`gates/public-build-artifact.test.ts`](../../../gates/public-build-artifact.test.ts), "csp: the frame origin widened beyond Turnstile (ask-the-library C10)" · "csp: Turnstile dropped from the script origins (ask-the-library C10)".

**C52.** A question goes out with no credentials and no referrer. A reply that is not the Worker's shape becomes one "unavailable" message, and all text is shown as text. Test: [`packages/site/src/ask/client.test.ts`](../../../packages/site/src/ask/client.test.ts), "posts the question and token as JSON to /api/chat, with no credentials or referrer" · "turns %s into the one unavailable message" · [`packages/site/src/ask/guards.test.ts`](../../../packages/site/src/ask/guards.test.ts), "%s sets no HTML".

**C9.** Escape or a click outside closes the drawer and leaves a held book held, and a drag across the shelf does not close it. Picking a book up closes it. Test: [`packages/site/src/ask/close.test.ts`](../../../packages/site/src/ask/close.test.ts), "does not close on a drag across the shelf" · "closes on a press and release outside the panel in place" · "takes Escape only while the drawer is open" · [`packages/site/src/shelf/pickup-state.test.ts`](../../../packages/site/src/shelf/pickup-state.test.ts), "ignores a click the drawer took while a book is in hand, whatever it was on" · [`packages/site/src/ask/bridge.test.ts`](../../../packages/site/src/ask/bridge.test.ts), "carries a held book to the drawer, by id" (the event only) · [`packages/site/src/ask/guards.test.ts`](../../../packages/site/src/ask/guards.test.ts), "marks the click as taken when it closes the drawer". That Escape leaves a held book held, that picking a book up closes the drawer, and where focus goes are held by no test.

**C55.** A book under an answer is a button only when the shelf has drawn it. One it has not drawn shows its title as plain text. Test: [`packages/site/src/ask/drawer.test.ts`](../../../packages/site/src/ask/drawer.test.ts), "makes a button of a book the shelf drew, and a click asks for it" · "shows a book the shelf did not draw as its title, in plain text" · "makes no button at all when no shelf answers". That the shelf answers from what it drew is held by no test.

## Deploying and watching it

**C18.** A plain `deploy:ask` refuses to turn a switched-off Worker back on, and refuses when it cannot read the live value. `--ai-off` carries AI off whatever is live; the branch, pin and config refusals still apply to it. Test: [`scripts/lib/ask-deploy.test.ts`](../../../scripts/lib/ask-deploy.test.ts), "a plain deploy refuses to turn a switched-off Worker back on" · "a plain deploy refuses when the live value cannot be read" · "--ai-off deploys with AI off, whatever is live" · [`scripts/lib/ask-live.test.ts`](../../../scripts/lib/ask-live.test.ts), "is undefined for output it cannot read, never "none"". That the script acts on the decision is held by no test.

**C42.** `deploy:ask` refuses a config that samples logs or keeps Cloudflare's per-request records. Its dry run refuses a bundle that holds the vault's path. Test: [`scripts/lib/ask-deploy.test.ts`](../../../scripts/lib/ask-deploy.test.ts), "refuses invocation logs on or left at their default" · "refuses a missing block, a rate left out, a sampled rate anywhere, or a rate as text" · "finds a vault path in any of its spellings" · "is checked by deploy:ask outside every dry-run branch, so a dry run refuses too". That the script acts on the other two is held by no test.

**C53.** `deploy:site` refuses a page built with an empty Turnstile site key or one of Cloudflare's test keys. Test: [`scripts/lib/ask-deploy.test.ts`](../../../scripts/lib/ask-deploy.test.ts), "refuses an empty key, a missing panel, and each of the test keys of Cloudflare".

**C17.** The Worker's local secrets and Terraform's state, plans and variable files are ignored by git. Test: [`packages/ask/src/gitignore.test.ts`](../../../packages/ask/src/gitignore.test.ts), "%s is ignored".

**C16.** `infra/` holds no email address, and the rate rule counts by address and data centre. Test: [`packages/ask/src/infra.test.ts`](../../../packages/ask/src/infra.test.ts), "%s holds no email address" · "counts the rate limit by data centre and address, which the API requires (CodeRabbit)". That the applied rules match is held by no test.

**C19.** The health address returns 503 after a failed daily test or when the last result is older than 36 hours. It returns 200 for a spent budget and for a new Worker, and never calls the model. Test: [`packages/ask/src/health.test.ts`](../../../packages/ask/src/health.test.ts), "a failed AI call fails the test and the health address returns 503" · "a spent budget passes, and the health address stays 200" · "a passing result older than 36 hours is 503, and exactly 36 hours is 200" · "no result yet is 200, and the health address makes no AI call".

**C43.** `ask:status` refuses a reply whose shape differs from the known one, apart from an outcome count marked as sampled, and a refusal never prints text from the reply. Test: [`scripts/lib/ask-status.test.ts`](../../../scripts/lib/ask-status.test.ts), "refuses %s" · "names a refusal in fixed words, never with text from the reply".

**C44.** `ask:status` writes only with `--record`, only a whole day, never over a day on disk, and never from a linked worktree. Test: [`scripts/lib/ask-status.test.ts`](../../../scripts/lib/ask-status.test.ts), "writes nothing without --record, and prints each day" · "writes each day with --record, and never one already on disk" · "reads completed days an hour old, skipping today and the oldest, partly aged-out day" · "knows a linked worktree from the main checkout" · "the script wires the refusals, and runs cf with its telemetry off".

**C37.** An eval case fails when its answer still holds the follow-ups marker. Test: [`scripts/lib/ask-evals.test.ts`](../../../scripts/lib/ask-evals.test.ts), "passes the case on its own words, and fails once the marker is still in them".
