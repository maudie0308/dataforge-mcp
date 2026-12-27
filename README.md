# DataForge MCP

[![DataForge MCP connector](https://glama.ai/mcp/connectors/io.github.maudie0308/dataforge-mcp/badges/score.svg)](https://glama.ai/mcp/connectors/io.github.maudie0308/dataforge-mcp)

Extract searchable text from PDFs, turn XLSX and CSV files into JSON, merge datasets, read RSS and Atom feeds, or discover sitemap URLs. DataForge runs the same five tools through an Apify batch Actor, a stateless MCP server, and a REST API for n8n, Make, and custom pipelines.

## Try it without external data

In Apify Console, select a tool and run its prefilled example. All five examples work offline. Only the options block matching `action` runs. For a batch request you can also put the arguments at the top level.

```json
{
  "action": "transform_dedupe_dataset",
  "transform_dedupe_dataset": {
    "datasets": [
      [{"company":"Acme","score":8},{"company":" acme ","score":7}],
      "company,score\nDelta,9"
    ],
    "dedupeBy": "company",
    "sortBy": {"column":"score","direction":"desc"},
    "outputFormat": "csv"
  }
}
```

This writes two rows, Delta followed by Acme. Open the default dataset or the `OUTPUT` record for counts, filename, MIME type, byte size, and the artifact's `downloadUrl`. The full export lives in the run's key-value store. Treat download links as private.

## Connect an agent or workflow

- Use Streamable HTTP at `https://juicy-attic--dataforge-mcp.apify.actor/mcp`. Configure Apify authentication in your client. Each request is independent and needs no session ID. Send JSON-RPC with `Accept: application/json, text/event-stream`.
- For REST, POST the tool arguments directly to `/api/tools/{toolName}`. Use `GET /health` or `GET /` for readiness and `GET /openapi.json` for the [OpenAPI 3.1 contract](.actor/openapi.json).
- MCP returns structured content and a JSON text representation. REST returns the result object. On Apify, read `artifact.downloadUrl`. Local HTTP runs return `artifact.base64` and a null download URL.

```sh
curl -fsS https://juicy-attic--dataforge-mcp.apify.actor/api/tools/extract_spreadsheet \
  -H "Authorization: Bearer $APIFY_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"csvText":"product,stock\nTea,12\nCoffee,8","markdownRows":2}'
```

## Tool reference

### extract_pdf_text

Supply `pdfBase64` (raw or PDF data URI) or `pdfUrl`. Select one-based pages with `pageRange` such as `1-3,5`. The default character budget is 200,000 across pages, adjustable with `maxChars` up to 2 million. Choose `markdown` (default), `text`, or `json` for `outputFormat`. Results include page text, Markdown headings, document metadata, page and word counts, and artifact fields. Scans require a separate OCR step.

### extract_spreadsheet

Supply `fileBase64`, `fileUrl`, or inline `csvText`. Use UTF-8 CSV or TSV, or an XLSX workbook. The first nonblank row supplies trimmed headers. Blank rows are removed. Values retain source types, so CSV identifiers keep their leading zeros. The result includes `rows`, `columns`, inferred `columnTypes`, and sheet summaries.

Choose the first worksheet by default, specify `sheetName`, or set `allSheets` to true. Multiple sheets add an `_sheet` column, prefixed with another underscore if needed. Set `markdownRows` to 1–500 for a preview and choose `json` (default) or `csv` for the export. Limits are 20 selected sheets, 50,000 rows in total and 2 million cells. Formulas use cached results.

### transform_dedupe_dataset

Pass one or two entries in `datasets`. Each entry can be an array of objects or a CSV string. Operations run in this order.

1. Append inputs or set `joinOn` to `{"leftKey":"id","rightKey":"customerId","joinType":"left"}`. Inner joins are the default. Matching ignores case and surrounding whitespace. Blank keys never join. Multiple matches expand to multiple rows. Conflicting right-hand columns get a `right_` prefix.
2. Set `dedupeBy` to a column or array of columns. The first normalized match wins. Fully blank keys remain separate.
3. Use `filter` with `column`, `operator` and `value`. Supported operators are `eq`, `neq`, `contains`, `gt`, `lt`, and `nonEmpty` (no value needed).
4. Set `sortBy` with `column` and `direction` (`asc` or `desc`), then project `selectColumns`. Numeric strings compare numerically.
5. Export `json` (default), `csv`, `ndjson`, or `markdown`. Results include input and output counts, duplicates removed, columns, and the first 10 rows by default. Set `previewRows` up to 500.

Each input and each join result supports up to 50,000 rows. CSV exports preserve cell contents. Import untrusted values as text in spreadsheet applications.

### fetch_rss_atom

Pass 1–10 `feedUrls` or a single `xmlContent` string containing RSS 2.0, Atom 1.0, or JSON Feed 1.1. Filter with any of the case-insensitive `keywords` in the title or summary and an inclusive `sinceIsoDate`. Results are sorted newest first and deduplicated by link or GUID. Undated items sort last and are excluded by a date filter. Set `maxItems` (default 50, maximum 500) and `includeMarkdown` for an optional digest. The JSON artifact contains the selected items.

### extract_sitemap_urls

Pass a site root or direct XML or gzip URL as `sitemapUrl`. A root checks robots.txt directives and /sitemap.xml. Remote indexes follow unique sitemap links up to `maxDepth` 2 and `maxSitemaps` 15. Inline `xmlContent` stays offline. An inline index lists child references in `sitemapLinks` without fetching them.

Filter with RE2-compatible `includePattern` and `excludePattern` (200 characters each), and `lastmodAfter` for a strictly later modification date. Results count distinct URLs before filtering and export up to `maxUrls` (default 1,000, maximum 20,000). Dates accept YYYY-MM-DD or ISO timestamps with a time zone.

## Limits and billing

Only public HTTP and HTTPS sources are accepted. Each download checks DNS addresses and up to four redirects, pins the address, and shares a 10-second deadline across redirects. The per-file limit is 10 MiB, HTTP JSON requests allow 16 MiB, and exports allow 32 MiB. Invalid sources or options fail the request.

Configure the corresponding pay-per-event names on Apify. Each successful non-empty tool result triggers one event after storage. Batch runs also save the summary before charging. Local runs make no charges.

| Tool | Event |
| --- | --- |
| extract_pdf_text | pdf-extracted |
| extract_spreadsheet | spreadsheet-extracted |
| transform_dedupe_dataset | dataset-transformed |
| fetch_rss_atom | rss-fetched |
| extract_sitemap_urls | sitemap-extracted |

## Local development

Use Node.js 20 or 24. Run the following from the project root.

```sh
npm ci
npm run typecheck
npm run build
npm test
MCP_SERVER_MODE=1 npm start
```

The local server listens on port 8080 unless overridden by `ACTOR_WEB_SERVER_PORT` or `APIFY_CONTAINER_PORT`. Keep it on a trusted network. For batch mode, put the batch example in `storage/key_value_stores/default/INPUT.json` and run `npm start` without the server flag. The Docker build uses an isolated `/opt/dataforge` working directory.

[Commercial support via PayPal](https://paypal.me/maxmaudie0308)
