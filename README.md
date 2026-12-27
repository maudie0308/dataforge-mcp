# DataForge MCP — PDF Text, Spreadsheet Parser, Dataset ETL, RSS/Atom & Sitemap Extractor

[![Run on Apify Store](https://img.shields.io/badge/Apify%20Store-Run%20DataForge%20MCP-00A859?style=for-the-badge&logo=apify)](https://apify.com/juicy_attic/dataforge-mcp)
[![MCP Streamable HTTP](https://img.shields.io/badge/MCP-Streamable%20HTTP-5144DC?style=for-the-badge)](https://apify.com/juicy_attic/dataforge-mcp)

[![DataForge MCP connector](https://glama.ai/mcp/connectors/io.github.maudie0308/dataforge-mcp/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.maudie0308/dataforge-mcp)

> **Hosted Cloud Endpoint (Live on Apify Store)**: [`https://apify.com/juicy_attic/dataforge-mcp`](https://apify.com/juicy_attic/dataforge-mcp) · **OAuth MCP Gateway**: `https://mcp.apify.com/?actors=juicy_attic/dataforge-mcp` · **Studio Catalog**: [`https://maudie0308.github.io/max-ai-studio/`](https://maudie0308.github.io/max-ai-studio/)

Give AI agents (**Claude Desktop, Cursor, Windsurf, VS Code, ChatGPT, Codex**) and automation pipelines (**n8n, Make, Zapier**) fast, deterministic **data extraction and ETL tools**: extract searchable text & Markdown from **PDFs**, parse **XLSX/CSV/TSV spreadsheets** with inferred column types, **join/dedupe/filter/sort datasets**, aggregate **RSS/Atom/JSON feeds**, and discover filtered **sitemap URLs** — powered by pure Node.js with **zero headless browser overhead** and **strict DNS-pinned SSRF protection**.

Built as an **Apify Standby MCP Server + Batch Actor** with transparent **Pay-Per-Event (PPE)** billing. Invalid inputs, SSRF blocks, empty results, and failed runs are **never billed ($0)**.

---

## Free Trial & Transparent Pricing

- **Apify Free Plan includes $5/month in free platform credits** (no credit card required to start) — enough for **416 PDF text extractions** (`$0.012`/call), **500 spreadsheet parses** (`$0.010`/call), **625 dataset transformations or sitemap extractions** (`$0.008`/call), or **833 RSS/Atom feed aggregations** (`$0.006`/call) every month.
- **$0 billed on errors or empty results:** Invalid inputs, private/loopback SSRF blocks, oversized downloads (> 10 MiB), and zero-result executions never trigger a tool charge.
- **Zero-config batch demo:** Open [DataForge MCP on Apify Store](https://apify.com/juicy_attic/dataforge-mcp), click **Try for free**, and hit **Start** — all five tools include offline-ready sample prefills.

| Tool / Action | Billing Event | Price (USD / Call) | Calls per $5 Credit | What It Delivers |
| :--- | :--- | :---: | :---: | :--- |
| **`extract_pdf_text`** | `pdf-extracted` | `$0.012` | 416 | Extracts per-page text, Markdown headings, document metadata, and page/word counts from `pdfBase64` or public `pdfUrl` with optional `pageRange` (e.g. `1-3,5`), `maxChars` (up to 2M), and `markdown`/`text`/`json` export. |
| **`extract_spreadsheet`** | `spreadsheet-extracted` | `$0.010` | 500 | Parses `.xlsx`, `.csv`, or `.tsv` (`fileBase64`, `fileUrl`, or inline `csvText`) into clean JSON/CSV with inferred `columnTypes`, preserved leading zeros, multi-sheet support (up to 20 sheets / 50,000 rows), and Markdown preview. |
| **`transform_dedupe_dataset`** | `dataset-transformed` | `$0.008` | 625 | Merges or inner/left-joins two JSON/CSV datasets (up to 50,000 rows), deduplicates by one or more columns, filters (`eq`/`neq`/`contains`/`gt`/`lt`/`nonEmpty`), sorts numerically, projects columns, and exports `json`/`csv`/`ndjson`/`markdown`. |
| **`fetch_rss_atom`** | `rss-fetched` | `$0.006` | 833 | Aggregates 1–10 RSS 2.0, Atom 1.0, or JSON Feed 1.1 feeds (or inline `xmlContent`), deduplicates by link/GUID, filters by `keywords` and `sinceIsoDate`, sorts newest first, and optionally builds a Markdown digest. |
| **`extract_sitemap_urls`** | `sitemap-extracted` | `$0.008` | 625 | Discovers sitemap URLs from a site root (`robots.txt` + `/sitemap.xml`), direct XML/gzip URL, or inline `xmlContent`, follows sitemap indexes (up to depth 2 / 15 sitemaps), filters by RE2 regex and `lastmodAfter`, and exports up to 20,000 URLs. |

> *Pricing reflects Apify Free-tier PPE rates. Paid Apify tiers receive automatic volume discounts (Bronze 10% off, Silver 20% off, Gold 30% off). Apify platform actor-start fee (`apify-actor-start`) is `$0.00005` per GB start.*

---

## 1-Click MCP Connect (Claude Desktop, Cursor, Windsurf, VS Code, n8n)

### Option 1 — Apify Hosted OAuth Gateway (No Manual API Token Needed)

Use Apify's OAuth-enabled MCP endpoint in Claude Connectors, Cursor, or any OAuth-capable MCP client:

```text
https://mcp.apify.com/?actors=juicy_attic/dataforge-mcp
```

### Option 2 — Direct Standby Streamable HTTP (`/mcp`)

Use your Apify API token (`Authorization: Bearer <YOUR_APIFY_TOKEN>`) for sub-second stateless MCP calls (no session ID needed; send `Accept: application/json, text/event-stream`):

- **Cursor (`~/.cursor/mcp.json`) / Windsurf (`~/.codeium/windsurf/mcp_config.json`):**

```json
{
  "mcpServers": {
    "dataforge": {
      "url": "https://juicy-attic--dataforge-mcp.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer <YOUR_APIFY_TOKEN>"
      }
    }
  }
}
```

- **VS Code (`.vscode/mcp.json`):**

```json
{
  "servers": {
    "dataforge": {
      "type": "http",
      "url": "https://juicy-attic--dataforge-mcp.apify.actor/mcp",
      "headers": {
        "Authorization": "Bearer ${input:apify_token}"
      }
    }
  }
}
```

- **Claude Desktop (`claude_desktop_config.json` via `mcp-remote`):**

```json
{
  "mcpServers": {
    "dataforge": {
      "command": "npx",
      "args": [
        "-y",
        "mcp-remote",
        "https://juicy-attic--dataforge-mcp.apify.actor/mcp",
        "--header",
        "Authorization: Bearer <YOUR_APIFY_TOKEN>"
      ]
    }
  }
}
```

- **n8n (HTTP Request Node):**
  - **Method:** `POST`
  - **URL:** `https://juicy-attic--dataforge-mcp.apify.actor/api/tools/extract_spreadsheet`
  - **Header:** `Authorization: Bearer {{$env.APIFY_TOKEN}}` and `Content-Type: application/json`
  - **Body (JSON):** Tool arguments directly (see cURL example below).

---

## Example Output

Calling `transform_dedupe_dataset` on Apify returns structured counts, preview rows, and an `artifact` object with a direct Key-Value Store `downloadUrl`:

```json
{
  "inputRowCount": 3,
  "outputRowCount": 2,
  "duplicatesRemoved": 1,
  "columns": ["company", "score"],
  "previewRows": [
    { "company": "Delta", "score": "9" },
    { "company": "Acme", "score": 8 }
  ],
  "artifact": {
    "fileName": "transform_dedupe_dataset-6c263fc1-3dd5-4915-b7cb-cf58ed7e4706.csv",
    "downloadUrl": "https://api.apify.com/v2/key-value-stores/<STORE_ID>/records/transform_dedupe_dataset-6c263fc1-3dd5-4915-b7cb-cf58ed7e4706.csv",
    "mimeType": "text/csv",
    "sizeBytes": 28
  }
}
```

*(Local HTTP runs outside Apify return `artifact.downloadUrl: null` alongside inline `artifact.base64`.)*

---

## Why DataForge MCP?

- **5 Essential Data & ETL Tools in 1 Endpoint**: PDF text extraction, XLSX/CSV/TSV parsing, dataset joins & deduplication, RSS/Atom/JSON Feed aggregation, and sitemap URL discovery.
- **Native MCP Streamable HTTP (`/mcp`) + Direct REST (`/api/tools/{toolName}`) + OpenAPI 3.1 (`GET /openapi.json`)**: Structured responses tailored for both LLM tool calls and deterministic ETL workflows.
- **Strict DNS-Pinned SSRF Defense**: Only public HTTP/HTTPS sources are accepted; every download validates DNS resolution across up to 4 redirects, pins the resolved IP, and enforces a shared 10-second deadline.
- **Deterministic & Bounded**: 10 MiB per-file download limit, 16 MiB JSON request limit, 32 MiB export limit, RE2-safe regex filtering, and up to 50,000 rows per dataset.

---

## Direct REST & Batch Mode Examples

### Direct REST (cURL / n8n / Make)

```bash
curl -fsS -X POST "https://juicy-attic--dataforge-mcp.apify.actor/api/tools/extract_spreadsheet" \
  -H "Authorization: Bearer <YOUR_APIFY_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"csvText":"product,stock\nTea,12\nCoffee,8","markdownRows":2}'
```

### Batch Mode (Apify Console / API)

Select an `action` and pass its matching options block (all 5 actions include offline-ready prefills in `.actor/input_schema.json`):

```json
{
  "action": "transform_dedupe_dataset",
  "transform_dedupe_dataset": {
    "datasets": [
      [{ "company": "Acme", "score": 8 }, { "company": " acme ", "score": 7 }],
      "company,score\nDelta,9"
    ],
    "dedupeBy": "company",
    "sortBy": { "column": "score", "direction": "desc" },
    "outputFormat": "csv"
  }
}
```

---

## Tool Details & Limits

- **`extract_pdf_text`**: Accepts `pdfBase64` (raw or PDF data URI) or `pdfUrl`. Default character budget is 200,000 (max 2,000,000). Scanned image-only PDFs require a separate OCR step.
- **`extract_spreadsheet`**: First nonblank row supplies trimmed headers; blank rows are skipped; values retain source types (CSV IDs preserve leading zeros); formulas use cached values. Up to 20 selected sheets, 50,000 rows, and 2,000,000 cells.
- **`transform_dedupe_dataset`**: Execution order is (1) append or `joinOn` (`inner`/`left`, conflicting right columns get `right_` prefix), (2) `dedupeBy` (first normalized match wins), (3) `filter` (`eq`, `neq`, `contains`, `gt`, `lt`, `nonEmpty`), (4) `sortBy` (numeric strings sort numerically) + `selectColumns`, (5) export `json`/`csv`/`ndjson`/`markdown` with `previewRows` up to 500.
- **`fetch_rss_atom`**: Up to 10 `feedUrls` or inline `xmlContent`; `maxItems` defaults to 50 (max 500); undated items sort last and are excluded when `sinceIsoDate` is set.
- **`extract_sitemap_urls`**: Site root checks `robots.txt` directives and `/sitemap.xml`; remote indexes follow up to `maxDepth` 2 and `maxSitemaps` 15; RE2 `includePattern`/`excludePattern` (max 200 chars each); exports up to `maxUrls` (default 1,000, max 20,000).

---

## FAQ

**Why does opening the Standby URL directly in a browser return `HTTP 401`?**  
Apify Standby Actors require `Authorization: Bearer <YOUR_APIFY_TOKEN>` on direct `/mcp` and `/api/tools/*` calls. To connect without manually managing a token header, use **Option 1** (`https://mcp.apify.com/?actors=juicy_attic/dataforge-mcp`) via OAuth.

**Where are extracted files and transformed datasets stored?**  
On Apify, every export is written to the Actor's **Default Key-Value Store** and returned at `artifact.downloadUrl` (and summarized in both the **Default Dataset** and the `OUTPUT` Key-Value record in batch mode). Local HTTP runs return inline `artifact.base64` with `artifact.downloadUrl: null`. Treat Apify download URLs as private.

**Am I billed if a source URL fails SSRF validation, errors out, or returns zero items?**  
No — invalid options, blocked local/private URLs, failed fetches, and empty outputs (`count === 0`) are **$0 (never billed)**. The PPE event fires only after a non-empty artifact is saved.

**Can I self-host DataForge MCP with Docker?**  
Yes! DataForge MCP is MIT-licensed and includes a standalone `Dockerfile.mcp`:

```bash
docker build -f Dockerfile.mcp -t dataforge-mcp .
docker run --rm -p 8080:8080 dataforge-mcp
```

---

## Local Development & Verification

Use Node.js 20 or 24:

```bash
npm ci
npm run typecheck
npm run build
npm test
npm run start:mcp
```

- Health check: `GET http://localhost:8080/health` (or `GET /`)
- OpenAPI 3.1 contract: `GET http://localhost:8080/openapi.json` ([`.actor/openapi.json`](.actor/openapi.json))
- MCP endpoint: `POST http://localhost:8080/mcp`
- Listens on port `8080` unless overridden by `ACTOR_WEB_SERVER_PORT` or `APIFY_CONTAINER_PORT`. Keep local instances on a trusted network.

---

## Custom Enterprise / Self-Hosted Support

Need custom ETL connectors, larger file/row quotas, or dedicated commercial support for self-hosted deployments?

[![Commercial Support](https://img.shields.io/badge/PayPal-Commercial%20License-00457C?style=for-the-badge&logo=paypal)](https://paypal.me/maxmaudie0308)
