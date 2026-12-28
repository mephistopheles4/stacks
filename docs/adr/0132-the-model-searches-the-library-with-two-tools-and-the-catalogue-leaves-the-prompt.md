# ADR-0132 — The model searches the library with two tools, and the catalogue leaves the Ask prompt

**Date:** 2026-11-05
**Status:** accepted. The owner signed off the search tools on 2026-11-05 ("Proceed") and
approved the rules text that goes with them.

## Decision

The model gets two read-only tools and no catalogue. `search_library(query)` returns up to
6 books as marked catalogue lines and the owner's Thoughts for up to 3 of them.
`list_books` returns every title and rating, highest rated first, with the Thoughts mark.
The Worker runs both, and its plain results (no model) call the same search.

At most 2 tool calls of either kind per question; the call after them has no `tools` key,
so a question makes at most 3 model calls. One 30-second deadline covers the whole
question. A blank answer, the deadline, a spent budget or a tool call after the last falls back to
plain results; bad tool arguments and an unknown tool get a short guiding message instead.
The system message ends with one line of counts by status. The search reads title, author,
subjects and Thoughts, with field matches ranked above Thoughts matches and a query naming a
whole title first. A follow-up that names neither a catalogue title nor a subject word is
dropped.

## The input budget

`MAX_INPUT_TOKENS` is 6,000, estimated at 3 characters a token and checked before **every**
call over the whole message list. What drops is the Thoughts in the newest result, a whole
book at a time, and then the whole result. The rules, the counts and the remembered
exchanges are never cut. The owner signed off both, the 6,000 and memory first, on
2026-11-05.

- **Memory is never dropped,** because a follow-up with no memory is the failure memory was
  added to fix. Dropping it to make room for Thoughts was refused for that.
- **The search never reads the remembered exchanges,** so an old topic cannot outrank the
  new question.
- **6,000 is a worst case, not a ceiling a growing catalogue squeezes:** two results and the
  largest memory came to between 5,053 and 5,140 on the real build of 2026-11-05.
- **The estimate runs high on purpose.** On `gpt-oss-20b`, the model of that day, there were
  about 0.82 real tokens to each estimated one. It has not been measured on the model in use.

## Why

With the whole catalogue in the prompt, every new book made each question dearer and left
less room for Thoughts, and the Worker could only match words to choose which Thoughts to
send. A throwaway Worker on a test gateway showed that `gpt-oss-20b` calls the tool (17 of 20
runs), that memory works without the Worker picking, that a mark on each result line stopped
false claims of Thoughts where a rule alone did not, and that a typical question cost less
than the old input alone. The owner's words: "I'll go with the tool to replace the worker
search", "2 searches", "start by titles and ratings only".

## What this costs, and what is hard to reverse

What a question costs is in
[ADR-0136](./0136-ask-the-library-runs-on-deepseek-v4-1-flash.md). The model sees no
catalogue unless it calls a tool, so a loose question depends on the search, and broad
questions are the known weak spot. Going back is a code change (put the catalogue back and
restore a picker), not a data one.

## What was rejected

- **Keeping the catalogue in the prompt,** with or without a shorter line for each book. The
  cost it was growing with is what the owner wanted removed.
- **More tools or more than 2 calls.** The owner chose 2; a third tool is out of scope.
- **Search by meaning (embeddings) now.** Still the follow-up, and it would replace the search
  inside the tool.
- **Logging queries** to tune the search. The Worker's record stays codes and counts only.

## How this was decided

- **2026-12-28** — brought up to date (STACKS-67). Took in what still held of the page on the
  input budget (0131), pointed the costs at the model in use, and dropped a line that said a
  third call could add 30 seconds: one deadline covers them all.
