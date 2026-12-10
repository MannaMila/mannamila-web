# GitHub Pages Custom Domains

This repository owns MannaMila's shared public web source and the GitHub Pages widget embedded by the main Google Sites property. Standalone product domains may publish from separate public Pages repositories when the product needs to live at the domain root.

## Current Pages Surfaces

| Repository | Public URL | Custom domain | Purpose |
| --- | --- | --- | --- |
| `MannaMila/mannamila-web` | `https://mannamila.github.io/mannamila-web/` | None | Shared widget and product source pages, including `skald/` |
| `MannaMila/lean-web` | `https://lean.mannamila.com/` | `lean.mannamila.com` | Static proof notebook, published from the `public/` directory in [MannaMila/proof-notebook](https://github.com/MannaMila/proof-notebook) |
| `MannaMila/skald-web` | `https://skald.mannamila.com/` | `skald.mannamila.com` | Standalone Skald product site at a domain root |
| `MannaMila/inspire-web` | `https://inspire.mannamila.com/` | `inspire.mannamila.com` | Standalone Mila Inspire placeholder at a domain root |
| `MannaMila/squash-web` | `https://squash.mannamila.com/` | `squash.mannamila.com` | Standalone Mila Squash product site at a domain root. **Cloudflare-proxied since 2026-11-06** (see below) |
| `MannaMila/garden-web` | `https://garden.mannamila.com/` | `garden.mannamila.com` | Standalone Mila Garden product site at a domain root (source `garden/`). **Cloudflare-proxied, with a private Worker on `/agents*`** (see below) |

The custom domain belongs to the deployment repository, not automatically to the corresponding directory in this repository. Keep any copy or promotion from a source directory to a standalone Pages repository explicit and reviewable.

## Provision A Product Subdomain

Replace `PRODUCT` and `PAGES_REPO` in the examples below.

1. Choose the public Pages repository and confirm which branch and directory it publishes.
2. Add the intended custom domain in that repository's **Settings > Pages** before changing DNS.
3. Add one authoritative DNS record:

   ```dns
   PRODUCT.mannamila.com. CNAME mannamila.github.io.
   ```

4. Do not add A or AAAA records beside a CNAME at the same name.
5. If the zone uses CAA records, ensure at least one record permits `letsencrypt.org`.
6. Wait for the authoritative CNAME to resolve, then confirm Pages reports an approved certificate and HTTPS enforcement.
7. Verify the HTTP redirect, certificate hostname, live page, representative assets, and browser security state.

GitHub may create or update a root `CNAME` file in a branch-based Pages repository when the custom domain is saved.

## Diagnose A `Not Secure` Site

Run these checks before opening the DNS editor:

```sh
dig +short PRODUCT.mannamila.com CNAME
dig +short mannamila.com NS
dig +short mannamila.com CAA
curl -sSIL http://PRODUCT.mannamila.com
curl -sSIL https://PRODUCT.mannamila.com
printf '' | openssl s_client \
  -connect PRODUCT.mannamila.com:443 \
  -servername PRODUCT.mannamila.com 2>/dev/null \
  | openssl x509 -noout -subject -issuer -dates -ext subjectAltName
gh api repos/MannaMila/PAGES_REPO/pages
gh api repos/MannaMila/PAGES_REPO/pages/health
```

The stalled-certificate signature seen on Skald was:

- HTTP served the expected site.
- HTTPS presented GitHub's generic `*.github.io` certificate.
- The Pages API reported the correct custom domain but `https_enforced=false`.
- An attempt to enable HTTPS returned `The certificate does not exist yet`.

## Recover Stalled Certificate Issuance

If the authoritative CNAME is direct and correct, DNSSEC resolves successfully, no conflicting records exist, and CAA permits Let's Encrypt, re-register the Pages custom domain to restart GitHub's DNS and ACME checks:

```sh
gh api --method PUT repos/MannaMila/PAGES_REPO/pages -f cname=''
gh api --method PUT repos/MannaMila/PAGES_REPO/pages \
  -f cname='PRODUCT.mannamila.com'
```

For branch-based Pages sites this deletes and recreates the root `CNAME` file, producing two small remote commits. Check the target repository first, and confirm the recreated file contains only the intended domain.

After the Pages API reports `https_certificate.state=approved`, enable HTTPS if GitHub did not enable it automatically:

```sh
gh api --method PUT repos/MannaMila/PAGES_REPO/pages -F https_enforced=true
```

In the Skald recovery, the certificate was approved in roughly 30 seconds after reattaching the domain. DNS did not need to change.

## Exception: `squash.mannamila.com` is proxied by Cloudflare

On 2026-11-06 GitHub's certificate for `squash.mannamila.com` had been stuck in
`bad_authz` since its 2026-10-15 expiry. DNS was correct and identical in shape to
Skald and Inspire; settle-time domain re-registration, a Pages-site delete/recreate and a
DNS change all returned `bad_authz` within a minute. With the owner's approval the
`squash` CNAME was switched to **Proxied** in Cloudflare (zone SSL mode "Full", which
tolerates the expired origin certificate) and a redirect rule
`http://squash.mannamila.com/*` → `https://squash.mannamila.com/${1}` (301, query
preserved) was deployed. Visitors get Cloudflare's `*.mannamila.com` certificate; the
Pages API still reports `bad_authz` and `https_enforced=false`, which is expected while
proxied.

Consequences: Cloudflare caches static assets for GitHub's `max-age=600`, so a
promotion can take up to ten minutes to show for CSS, JavaScript and media. GitHub's
404 responses carry `max-age=14400`, and Cloudflare caches them too: never request a
new file's URL before the Pages build that adds it has finished, or purge that URL in
Cloudflare (Caching → Configuration → Custom Purge) afterwards. The completion-gate
items about the Pages API certificate state do not apply to this host.
If GitHub's certificate ever reaches `approved`, the record can return to DNS only and the
redirect rule can be disabled. Skald and Inspire remain DNS-only.

## Exception: `garden.mannamila.com` is proxied by Cloudflare

The `garden` DNS record is **Proxied** in Cloudflare, like Squash's. A private
Cloudflare Worker is routed on `garden.mannamila.com/agents*` only: it answers
404 unless the link carries an id the Mila Garden app made, and serves the
static page from GitHub Pages otherwise. Every other path goes straight to Pages
through the proxy. The Worker's source and secrets are not in this public
repository. The Squash notes on Cloudflare caching of assets and 404 responses
apply here too, and no page on the site links to `/agents/`.

## Completion Gate

The work is complete only when:

- The Pages API reports `status=built`.
- `https_certificate.state` is `approved` for the exact product hostname.
- `https_enforced` is `true`.
- The latest Pages deployment succeeded.
- `http://PRODUCT.mannamila.com/` returns `301` to the same HTTPS URL.
- The TLS subject or SAN includes `PRODUCT.mannamila.com`, not only `*.github.io`.
- The HTTPS page and representative CSS, JavaScript, and image assets return `200`.
- Chrome loads the page as a secure context without a certificate warning.
- The source checkout has no unintended changes.

Use a cache-busting query immediately after deployment if an edge cache briefly returns the previous HTTP behavior.
