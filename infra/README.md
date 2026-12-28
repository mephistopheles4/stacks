# infra: Ask the library, edge rules

Terraform for the WAF rate limit, the `stacks-ask` AI Gateway and the Health Check
with its notification. Why each is there:
[the rate rule](../docs/spec/ask-the-library/02-design-patterns.md#the-edge-rules-live-in-infra),
[the gateway](../docs/spec/ask-the-library/02-design-patterns.md#the-spend-limit-is-the-only-hard-cap) and
[the Health Check](../docs/spec/ask-the-library/02-design-patterns.md#the-daily-test-asks-its-own-question).
Not created here: the Turnstile widget, which `pnpm turnstile` makes through Cloudflare's API so
its secret never enters Terraform state (ADR-0135).

Pinned: Terraform `1.17.1`, `cloudflare/cloudflare` provider `5.28.1`
(`.terraform.lock.hcl` committed). State is local and never committed.

**What is live.** Nobody looked at Cloudflare to write this page: that needs a sign-in. The
repository shows two things. The spend policy was created and read back on 2026-12-16
([below](#the-spend-limit-moves-to-a-gateway-policy)). And `main.tf` quotes an error the API
gave for the notification on 2026-11-06, so an apply was tried by then. No file here records that
an apply finished, or a read-back of the four resources. Read the live zone before you rely on one.

## What it holds

| Resource | What it does |
| --- | --- |
| `cloudflare_ruleset.ask_rate_limit` (zone, `http_ratelimit`) | `var.host`, path starting `/api/chat` ignoring case, any method, per IP and data centre (`cf.colo.id` and `ip.src`, which the API requires), 10 per 60 s, block 600 s |
| `cloudflare_ai_gateway.ask` (`stacks-ask`) | authentication on, logs off, cache off; its $0.09-a-day cap is a gateway policy, below |
| `cloudflare_healthcheck.ask` | HTTPS GET `/api/chat/health` on `var.host`, expects 200 and the body `stacks-ask: up` (the site Worker answers unknown paths with 200 HTML), every 60 s, one region |
| `cloudflare_notification_policy.ask_health` | alerts on that check, to the sensitive `alert_recipient` variable |

`infra/` holds no deployer's identity: the host, the zone and the account are variables with no
default (ADR-0238), the same values the deploy scripts read from `.env`.

| Variable | What it is |
| --- | --- |
| `host` | the site's host, `SITE_URL` without `https://` |
| `zone_id` | the id of the zone that host is in, the zone `STACKS_ZONE` names |
| `account_id` | the Cloudflare account |
| `alert_recipient` | where Health Check alerts go (sensitive) |

All of this needs the site on a zone: Ask answers on the site's own host, and a site on
`workers.dev` has no zone for a rate rule or a Health Check.

`infra/` holds no email address (ask-the-library C16). The recipient is `var.alert_recipient`:
sensitive, no default.

## Token

One API token with an expiry, set only on the terraform command, never in `.env`.
Permissions, from the resources above (names per
<https://developers.cloudflare.com/fundamentals/api/reference/permissions/>; the
provider docs for each resource list the same groups):

- Zone > Zone WAF > Edit (rate limiting ruleset), scoped to the site's zone
- Zone > Health Checks > Edit, same zone
- Account > AI Gateway > Edit (account-wide: Cloudflare cannot scope it to one gateway)
- Account > Notifications > Edit
- Zone > Zone > Read is not needed, because the zone id is passed in. The
  notification and gateway calls need the account id, also passed in.

The Cloudflare docs name write permissions "Edit" in some tables and "Write" in
others. If the first plan is refused for permissions, add the missing one from the
error and note it here. Whether Zone WAF Edit alone covers the `http_ratelimit`
entrypoint was not confirmable from Cloudflare's documentation; the first `terraform plan` shows it.

## Run

```sh
cd infra
export TF_VAR_account_id=...        # the account id
export TF_VAR_zone_id=...           # the id of the zone the site's host is in
# the site's host, taken from SITE_URL in the repo's .env (its first line, as the deploys read
# it), never typed: the rate rule must guard the host deploy:ask routes, and two inputs drift
export TF_VAR_host="$(sed -n 's#^SITE_URL=https://\([a-z0-9.-]*\)/\{0,1\}$#\1#p' ../.env | head -n 1)"
test -n "$TF_VAR_host" || echo "SITE_URL not found in ../.env: set TF_VAR_host by hand" >&2
export TF_VAR_alert_recipient=...   # or an ignored terraform.tfvars
terraform init
CLOUDFLARE_API_TOKEN=... terraform plan  -out=ask.tfplan
CLOUDFLARE_API_TOKEN=... terraform apply ask.tfplan
```

`*.tfstate*`, `.terraform/`, `*.tfvars` and `*.tfplan` are ignored by the root
`.gitignore`. Docker works too: `docker run --rm -v "<abs path>:/work" -w /work
-e CLOUDFLARE_API_TOKEN -e TF_VAR_account_id ... hashicorp/terraform:1.17.1 plan`.

## Read the first plan before apply

The zone carries the root domain. A zone has one `http_ratelimit` entrypoint
ruleset and `cloudflare_ruleset` manages **all of it**: any existing rate limiting
rule on the zone would be removed by apply. The Pro plan allows 2 such rules, so the
plan must show this one rule created and no rule removed or changed. If it shows any
other change, stop and ask. An existing entrypoint cannot be created twice, so
the first apply may instead need `terraform import` of the existing entrypoint
first; the plan or apply error says so.

## Way back

`terraform destroy` removes all four resources. Read the destroy plan first; it must
touch nothing outside `infra/`. Delete the Turnstile widget by hand, and make a new
one with `pnpm turnstile --create` once the Worker is redeployed.

## The spend limit moves to a gateway policy

Cloudflare has deprecated gateway spend limits in favour of
[policies](https://developers.cloudflare.com/ai-gateway/features/policies/), which the
provider pinned here (5.28.1) has no resource for. The same cap, $0.09 over a sliding
86,400 seconds for every request, is one policy, created once with the owner's `cf`
login (STACKS-13):

```sh
pnpm exec cf ai-gateway policies create stacks-ask --body '{"name":"everyone: 0.09 USD a day",
  "enabled":true,"actor":"everyone","resource":{},"condition":"true",
  "action":{"type":"limit","amount":0.09,"technique":"sliding","window":86400}}'
```

⚠️ **The body is raw JSON on purpose.** Built from flags, `cf` 1.0.0 left
`resource` out when no model or provider is named (not tried again on the version pinned now). The API then refuses with
`[7001] Required`, because `{}` is how it spells "every model". Add `--dry-run` first
to see the request.

**Done on 2026-12-16** (STACKS-13): the policy was created and read back
(`pnpm exec cf ai-gateway policies list --gateway-id stacks-ask`), and the
`spend_limits` block is gone from `main.tf`. Both caps are enforced while both exist.
⚠️ **The live gateway still carries its old spend limit**, which was set outside
Terraform. Remove it in the dashboard (the gateway's **Settings > Limits > Spend**)
at least 15 minutes after the policy was created, so the policy has applied
everywhere first. ⚠️ **The first policy
turns on enforcement**: from then on a request no policy matches is refused with a
403, so this catch-all must exist before any narrower one. ⚠️ **A policy fails open**:
if the gateway cannot read current spend it allows the request, as its docs say.
What the old `spend_limits` did on a spend-read failure was never measured (#532), so
the move cannot be said to keep or lose that behaviour.

⚠️ **`cf` sends usage telemetry by default**, and these commands are typed by hand,
so no script switches it off for them. This machine has it off for good through
`cf cli telemetry disable` (`cf cli telemetry status` says which); `DO_NOT_TRACK=1`
in the shell works too.

## Open items (no read-back recorded here)

- **The cap and the Workers AI binding.** The `spend_limits` block is gone (the
  gateway policy above replaced it), and the policy docs give its amount in US dollars
  and its window in seconds. What the old limit was measured to do still has to be
  shown for the policy. It was shown on 2026-12-16: a $0.001 policy on `stacks-ask-test`
  refused a Worker's binding call at $0.0018, with no code (see the Ask spec's "The
  spend limit is the only hard cap"). Cloudflare's changelog names only
  Unified Billing and BYOK requests, but an early check on 2026-11-05 (a temporary
  Worker, a test gateway with a $0.01 limit) saw a Worker's binding calls trip error
  2045 about 4% over the limit, and read the unit back as dollars and seconds. That
  was one gateway on one day: a run on the deployed Worker still decides
  it, and if it does not trip there the owner hears first.
- **Gateway rate limit.** `rate_limiting_interval`/`rate_limiting_limit` are required
  by the schema and set to 0, which I read as off. Confirm in the plan or read-back.
- **Expression functions.** The rule uses `starts_with(lower(http.request.uri.path),
  "/api/chat")`. Pro rate limiting lists Path, Host and URI fields; whether
  `lower()` and `starts_with()` are accepted there is only known when the plan or
  apply runs. It does not catch `//api/chat` or percent-encoded paths.
- **Health Check interval.** 60 s is the Pro minimum per Cloudflare docs mirrors;
  the official page was not reachable. Probes pass through the WAF rule too, at 1
  per minute per probe IP, under the limit of 10.
- **The Terraform token is not the Turnstile token.** `pnpm turnstile` refuses to run
  while `CLOUDFLARE_API_TOKEN` is in the shell or an env file, so close the shell that
  held the Terraform token before it. The widget needs its own short-lived
  token, typed at that script's prompt (`docs/commands.md`).
- **Secrets in shell history.** Read the token and recipient without echoing them (`read -rs CLOUDFLARE_API_TOKEN`, or `Read-Host -AsSecureString`) rather than typing them on a command line.
- **Destroy deletes the whole entrypoint.** The ruleset is the zone's one `http_ratelimit` entrypoint, root domain included: `terraform destroy` removes any rule added later by hand. Record the existing rules before the first plan.
- **`VISITOR_KEY`** is generated with a CSPRNG, for example 32 random bytes in hex, never typed.
- **Sensitive variable and state.** The recipient is kept out of every committed
  file, but it is stored in the local, ignored state file.
