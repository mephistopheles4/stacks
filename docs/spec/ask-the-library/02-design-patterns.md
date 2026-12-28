# Ask the library design patterns

How a visitor's question becomes an answer: the drawer on the shelf, the Worker
behind it, what limits its cost, and what it leaves in the logs. The
[claims](04-claims.md) name the test behind each rule. How to run the commands is
in [`docs/commands.md`](../../commands.md#pnpm-deployask-pnpm-evalsask-and-pnpm-askstatus--the-ask-the-library-worker),
and who may attack what is in the [threat model](../../threat-model.md#the-ask-the-library-worker).

<!-- START doctoc generated TOC please keep comment here to allow auto update -->
<!-- DON'T EDIT THIS SECTION, INSTEAD RE-RUN doctoc TO UPDATE -->

- [The path of a question](#the-path-of-a-question)
- [What the Worker reads, and what leaves it](#what-the-worker-reads-and-what-leaves-it)
- [Refusals come in a fixed order, and a broken check refuses](#refusals-come-in-a-fixed-order-and-a-broken-check-refuses)
- [The spend limit is the only hard cap](#the-spend-limit-is-the-only-hard-cap)
- [The edge rules live in `infra/`](#the-edge-rules-live-in-infra)
- [The model searches, and the Worker does not trust it](#the-model-searches-and-the-worker-does-not-trust-it)
- [One search serves the model and the plain results](#one-search-serves-the-model-and-the-plain-results)
- [The rules text comes from a contract](#the-rules-text-comes-from-a-contract)
- [Follow-ups and book pills are worked out, not trusted](#follow-ups-and-book-pills-are-worked-out-not-trusted)
- [Memory is held by the page](#memory-is-held-by-the-page)
- [The drawer treats the Worker as untrusted](#the-drawer-treats-the-worker-as-untrusted)
- [A log line holds codes and counts](#a-log-line-holds-codes-and-counts)
- [The daily test asks its own question](#the-daily-test-asks-its-own-question)
- [Daily totals are read by hand, and a gap is shown](#daily-totals-are-read-by-hand-and-a-gap-is-shown)
- [The evals run live, outside CI](#the-evals-run-live-outside-ci)
- [What only the deployed Worker can show](#what-only-the-deployed-worker-can-show)

<!-- END doctoc -->

## The path of a question

The drawer in [`packages/site/src/ask`](../../../packages/site/src/ask/drawer.ts)
takes a Turnstile token and posts the question to `/api/chat` on the site's own
hostname. The Worker in [`packages/ask`](../../../packages/ask/src/index.ts)
checks the request, lets the model search the library, and returns four fields:
`mode`, `answer`, `books` and `followUps`. Each book carries an id, a title, an
author and whether it has Thoughts.

The Worker has two routes, `/api/chat` and `/api/chat/health`, and no
`workers.dev` address or preview address. An extra address would answer outside
the zone's rate rule.

An exact route matches the bare path only. A query string, a trailing slash or
another letter case falls through to the site Worker, which answers 200 with the
shelf's HTML. So a 200 proves nothing by itself: the drawer checks for JSON, and the
Health Check matches the body `stacks-ask: up`.

[A Worker, and the first outbound flow](../../adr/0127-the-ask-worker-is-the-sites-first-endpoint-and-its-first-outbound-flow.md)

## What the Worker reads, and what leaves it

The Worker reads `/library.json` and `/notes/<id>.json` from the site Worker, through
a service binding named `SITE`. A plain `fetch` to the site's own hostname would skip
the Worker routes and reach a placeholder with nothing behind it. It has no vault and no adapter, so it can only know what a public build
published. A library that carries a `private` or a `sourcePath` key is not public
output, and the Worker refuses all of it.

Two flows leave the Worker. The question, the remembered exchanges, catalogue
lines and some Thoughts go to Workers AI through the AI Gateway. The visitor's
address, the token and the secret go to Turnstile's check.

The Worker keeps two small records, each in its own Durable Object: a count per
visitor for one UTC day, and the last daily test's pass or fail with its time. It
stores no question and no answer. The privacy notice tells visitors this, so a
change here changes
[`PrivacyNotice.astro`](../../../packages/site/src/components/PrivacyNotice.astro)
too.

A read is kept for five minutes at most. When it expires and the refresh fails,
the old copy is not served, because the owner may have taken a book or its
Thoughts down. Each note expires on its own clock, so reading the catalogue again
does not extend a note. The site Worker answers a missing note with 200 and HTML, so the
reader checks the content type. A note read that failed is not remembered as "no
Thoughts".

[What the Worker may read](../../adr/0127-the-ask-worker-is-the-sites-first-endpoint-and-its-first-outbound-flow.md) · [`private` is the only control on a book](../../adr/0170-private-is-the-only-control-on-a-wishlist-book.md)

## Refusals come in a fixed order, and a broken check refuses

[`handler.ts`](../../../packages/ask/src/handler.ts) runs the checks in this order.
The first to fail ends the request, and none of them calls the model.

| Check | Refusal | Logged as |
| --- | --- | --- |
| Method, origin, type, size and shape | 400 | `refused-shape` |
| Both secrets are set | 403 | `refused-secret` |
| A visitor address is present and valid | 403 | `refused-address` |
| Turnstile accepts the token | 403 | `refused-turnstile` |
| Five a minute, then 30 a UTC day | 429 | `refused-limit`, with which limit |
| The library can be read | 503 | `refused-data` |

A check that throws or answers in an unknown form counts as a refusal. When
Turnstile's service or a counter fails, questions are turned away and none goes
through unmetered. The Turnstile check and each read of the library stop after five
seconds. The two counters have no timeout, so one that never answers leaves the
question waiting, with no model call made.

Turnstile is the one check that does not key on an address, so it still works when
the addresses are many. The Worker checks the success flag, the hostname and the
action. Only a Worker whose own origin is `localhost` skips the last two, so that
Cloudflare's test secret works locally.

The daily count is keyed on an HMAC of the address and the UTC day, made with the
`VISITOR_KEY` secret. A plain hash could be turned back into an address by trying
every address. An IPv6 visitor counts as a /64, because one home usually holds a
whole /64. The per-minute limit is approximate by design; the Durable Object is
the exact count.

[What the CSP admits for Turnstile](../../adr/0128-the-csp-admits-turnstile-and-nothing-else.md) · [The widget and its secret](../../adr/0135-the-turnstile-widget-is-made-and-rotated-by-a-script.md)

## The spend limit is the only hard cap

The `stacks-ask` gateway stops at $0.09 a day, sliding, through a gateway policy,
and the account's plan has
no daily stop behind it. The gateway counts only calls made through it, so one
function, `runModel` in [`ai.ts`](../../../packages/ask/src/ai.ts), makes every
call and always names the gateway. G69 (`one-ai-call`) holds that. The call also
passes `skipCache`, so the gateway keeps no answer.

The gateway's cap is an estimate and a burst can pass it by a little: on 2026-12-16 a
$0.001 policy on a test gateway let two calls through and refused the third at
$0.0018. A policy's refusal reaches the binding with no code: an
`InferenceUpstreamError` whose message is the gateway's JSON body, `Spending limit
exceeded`. The deprecated spend limit answered error 2045 instead (2026-11-05). The
Worker treats either as a spent budget and returns plain search results. A run on the
deployed Worker still has to
[confirm it](#what-only-the-deployed-worker-can-show). Only those two are known as a spent budget. If the account's prepaid credits
run out, Cloudflare may send another code. Treating that as a spent budget is not
built: it would be logged as an ordinary `error` and would fail the daily test.

Strangers can use up the day. A few addresses asking their dearest questions can
spend the budget, and one IPv6 /48 looks like many visitors. Search results still
come back, and the AI spend stays capped. **The rest of the bill is not.** Plain
Worker requests on the paid plan are outside the gateway, and what they can cost has
not been read yet.

`ASK_AI_ENABLED` is the switch. AI runs only when it is exactly `"true"`, so a
typo turns AI off.

[The plan and the cap](../../adr/0133-the-ask-worker-runs-on-workers-paid-and-the-spend-limit-is-its-only-cap.md) · [What a question costs](../../adr/0136-ask-the-library-runs-on-deepseek-v4-1-flash.md)

## The edge rules live in `infra/`

The rate rule, the gateway and the Health Check are Terraform, described in
[`infra/README.md`](../../../infra/README.md). The zone also serves the root
domain, so a plan that changes any other rule is a reason to stop.

The rate rule matches any path that starts with `/api/chat`, in any case and with
any method. It is wider than the Worker's routes on purpose, so the paths that
fall through to the site Worker are covered too.

The body `stacks-ask: up` is written in two places, the Worker's
[`health.ts`](../../../packages/ask/src/health.ts) and
[`infra/main.tf`](../../../infra/main.tf). No test compares them. Change both
together, or the alert fires on a healthy Worker or stays silent on a broken one.

[Why Terraform](../../adr/0129-terraform-holds-the-sites-cloudflare-rules.md)

## The model searches, and the Worker does not trust it

The model sees the rules, one line of counts by reading status, and the question.
It gets the books by calling two read-only tools, `search_library` and
`list_books`. It may make two tool calls in all. The call after them is sent
without any `tools` key, which forces an answer, so a question makes three model
calls at most. One deadline of 30 seconds covers them all.

Everything in a tool call is text the model wrote. The Worker replaces the call id
and the tool name with its own, and cuts the query to one line of 200 characters.
A bad call gets a fixed sentence that never repeats what was sent, and the
question carries on.

The last call carries one extra line, on the newest tool result, that tells the
model to answer from what it has.

The input stays within 6,000 estimated tokens before every call. A result is cut
to the room left: Thoughts go first, a whole book at a time, then the whole
result. The rules, the counts and the remembered exchanges are never cut.

[Two tools, and the input budget](../../adr/0132-the-model-searches-the-library-with-two-tools-and-the-catalogue-leaves-the-prompt.md)

## One search serves the model and the plain results

[`search.ts`](../../../packages/ask/src/search.ts) matches whole words in the
title, author, subjects and Thoughts. A query that names a whole title comes
first, then matches in the catalogue fields, then matches in Thoughts. Fields
outrank Thoughts so that a stray word in a note cannot beat a book about the
subject. The search never reads the remembered exchanges, so an old topic cannot
outrank the new question.

When a real word matches nothing, the tool offers up to five of the highest rated
books that have Thoughts, and says they are not about the subject.

A book without Thoughts is marked "no Thoughts written" on every line the model
sees. That mark stopped the model claiming Thoughts that do not exist, where a
rule alone did not.

[Why the tools mark each book](../../adr/0132-the-model-searches-the-library-with-two-tools-and-the-catalogue-leaves-the-prompt.md)

## The rules text comes from a contract

`RULES` in [`prompt.ts`](../../../packages/ask/src/prompt.ts) is
[`ask-the-library.rules.txt`](../../../packages/ask/ask-the-library.rules.txt)
word for word. That file is written by hand from
[the contract](../../../packages/ask/ask-the-library.contract.md), which says why
each rule exists. Change the contract first, with the owner's approval, then the
text, then the constant, and add a row to the changelog.

A title, a subject or an author is text a provider wrote. `plain()` puts each on
one line, swaps its double quotes and caps its length, so it cannot open a new
line of instructions. The rules also tell the model to treat all of it as data.
That lowers the risk of injected text and does not remove it. What limits the
damage is that the model can reach only public data and its answer is shown as
text.

## Follow-ups and book pills are worked out, not trusted

The model writes its follow-up questions after a marker line. The Worker cuts the
answer there and keeps at most two. A follow-up has to be a plain question of 8 to
120 characters, with no `://`, `www.` or markup, that names a book on the shelf or
shares one word of four or more letters with a subject. That last test is weak, so a
question about a book that is not here can pass. A dropped follow-up never costs the answer.

The marker is found in two ways: as a line of its own in any letter case, or as
capitals and a colon inside a line when a list, "none" or nothing follows. The
second is narrow because ordinary prose says "a follow-up: Homo Deus".

The pills under an answer come from titles the answer names. An answer has to use
the title's capitals, apart from small words such as "of" and "the", because
otherwise "a staff engineer" would show a book. When the answer names no book the
question is tried, then the remembered exchanges, and a remembered book counts
only if this question's search matched it. A book with a one-word title can still
get a pill from an ordinary word that opens a sentence.

The Worker names the books, and the page decides which of them are pills. As it shows
an answer, the drawer asks the shelf about each book. One the shelf has not drawn, such
as an abandoned book that does not fit the room's bookcase, shows as its title in plain
text. With no shelf on the page, every book does. The answer is not redrawn later, so a
book that is drawn after it was shown stays plain in it. The model is told none of this.

[How the marker is read](../../adr/0136-ask-the-library-runs-on-deepseek-v4-1-flash.md)

## Memory is held by the page

The drawer keeps the last two exchanges that the model answered, in a variable
that a reload clears. It cuts a question at 300 characters and an answer at 600,
and the Worker refuses anything longer.

A visitor can forge these. So they go into the user message, labelled as data that
may contain mistakes, and never as an assistant turn, which the model would read
as its own words. A cached older page may keep sending `history`, so the Worker
has to accept the field for as long as that can happen.

[Two exchanges, in the user message](../../adr/0130-the-page-remembers-two-exchanges-and-sends-them-in-the-user-message.md)

## The drawer treats the Worker as untrusted

[`client.ts`](../../../packages/site/src/ask/client.ts) checks the reply again and
keeps only the fields it knows. A block page, an HTML 200 and a broken reply all
become one "unavailable" message. Every word reaches the page through
`textContent`.

Turnstile's script loads when the drawer first opens, so a visitor who never opens
it makes no request to Cloudflare's challenge origin. A token works once, so each
question asks for a new one. The wait for a token ends 20 seconds after that script
has loaded. ⚠️ While the script itself is still loading there is no limit, and Send
stays off. The question has no timer in the page either: the Worker's limits on model
calls end it.

The drawer and the shelf know each other by three DOM events in
[`bridge.ts`](../../../packages/site/src/ask/bridge.ts): a book is in hand, pick this
book up, and can you pick this book up. The site
takes no code from `packages/ask`, so a limit that both sides need, such as 300
and 600, is written in both.

With a book in hand, Escape and a click outside close the drawer and do nothing else,
so the book stays held: the drawer marks the event as handled and the shelf stands
down. With an empty hand, a click on a book closes the drawer and picks the book up. What
happens while a notice is open is in the
[site notices patterns](../site-notices/02-design-patterns.md).

[CSP](../../adr/0128-the-csp-admits-turnstile-and-nothing-else.md) · [The notices](../../adr/0146-the-notices-open-in-one-modal-over-the-shelf.md)

## A log line holds codes and counts

`logOutcome` in [`outcome.ts`](../../../packages/ask/src/outcome.ts) is the only
thing that writes to the log. Its type has fixed words and numbers and no free
text, so a question, an answer, an address or an error message cannot be passed to
it. Keep it that way: a string field would be the first place for a leak.
Cloudflare's own per-request records stay off, because they can hold request
details.

Every line after the limits carries `question`, the visitor's count for the day.
It shows heavy use without naming anyone. Beside the token counts and the time, it
can still link one visitor's lines within a day for somebody who already reads the
logs. The visitor key itself is never logged.

`neurons` and `tokensCached` are left out when any returned call in the question did
not report them, because a partial sum would read as a true, smaller one. `tokensIn`
and `tokensOut` add up the calls that did report them, so they can be partial. On a
timeout every figure is a lower bound.

## The daily test asks its own question

Once a day the Worker asks itself one fixed question and stores whether the model
answered. The health address reads that record, makes no model call and says only
up or down. A spent budget and a switched-off AI both pass, because neither is a
fault. A new Worker with no result yet reads as up. A result older than 36 hours
reads as down, so a schedule that stopped is noticed.

## Daily totals are read by hand, and a gap is shown

`pnpm ask:status` turns the log lines into totals for each whole UTC day, and
`--record` keeps them for the Ask page in Grafana. Cloudflare holds the logs for a
week, so a day nobody read is lost. The page shows a gap for it and never a low
number.

The script refuses any reply that differs from the shape it knows, because a wrong
day is worse than a missing one. Two traits of Cloudflare's query shape the code:
a query grouped by several keys counts only the lines that carry all of them, and
a query that matches nothing answers with one row of zeros. So outcomes, reasons
and limits are three queries. One difference is let through: an outcome count that
Cloudflare marks as sampled is printed as sampled and recorded as it came. The
owner has not decided on that yet.

The records stay on the owner's machine. They never reach the `metrics` branch,
and G39 (`metrics-freshness`) does not read them.

Compare one day's Neurons, the unit Workers AI charges in, with the gateway's own cost for that day before trusting
a run of records. The log should be within 5% of the gateway and not above it. No
test can do this, and no comparison is recorded yet.

[Why the trend layer holds no secret](../../adr/0055-ci-writes-a-durable-record.md)

## The evals run live, outside CI

`pnpm evals:ask` runs the Worker's own answer code against the real public build,
with each model call made by `cf ai run` under the owner's `cf` login, straight to
Workers AI. No gateway stands in front of it, so no spend limit does either
([ADR-0235](../../adr/0235-the-site-is-a-workers-static-assets-worker-and-cf-replaces-wrangler.md)).
It refuses a library built from the fixtures. The full
transcript holds the model's reasoning and is written outside the repository by
default. The Worker itself never reads, logs or returns that reasoning.

Run them after any change to the rules, the tools, the search or the model. A
failure can be the check's fault, so read the answer before changing anything.

A change of model touches more than `MODEL` in
[`limits.ts`](../../../packages/ask/src/limits.ts): the assertion in `ai.test.ts`,
the contract's "Built for" line and its changelog, the prices in
[`scripts/lib/ask-evals.ts`](../../../scripts/lib/ask-evals.ts), and the marker
rules above, which were fitted to this model's habits. Cloudflare retires dated
model ids, so expect to do this.

[The model, and what a switch touches](../../adr/0136-ask-the-library-runs-on-deepseek-v4-1-flash.md)

## What only the deployed Worker can show

The tests use stand-ins for Cloudflare. These checks need the live Worker, and the
owner runs them by hand:

- A real question on the live page returns an AI answer under the real CSP.
- A small spend cap on a test gateway stops the Worker's calls near that cap.
  `deploy:ask --gateway <id>` exists for this run.
- The Worker's own refusals come back for a long body, a missing token, a made-up
  token and another origin, and the `workers.dev` address does not answer.
- The applied rules read back as `infra/` declares them, and a burst of requests
  trips the rate rule.
- `--ai-off` takes effect, and the next plain deploy refuses to undo it.
- A failed daily test reaches the owner as an alert.
