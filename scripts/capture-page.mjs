#!/usr/bin/env node
import { capturePage, loadPlaywright, parseArgs, stableStringify, toBoolean, toNumber } from './lib/visual-capture-utils.mjs'

function usage() {
  return `Usage:
  node eye_skill/scripts/capture-page.mjs --url http://127.0.0.1:4173/ --label home --out artifacts/visual/current

Options:
  --url <url>                      Required absolute URL to capture.
  --label <name>                   Screenshot and JSON filename prefix. Default: page
  --out <dir>                      Output directory. Default: artifacts/visual/current
  --viewport <preset>              desktop, mobile, WIDTHxHEIGHT, or Playwright device name. Default: desktop
  --wait <ms>                      Extra wait after load/ready. Default: 0
  --selector <css>                 Wait for a selector before capture.
  --ready-expression <js>          JavaScript predicate for page.waitForFunction.
  --diagnostics-expression <js>    JavaScript expression evaluated for diagnostics.
  --timeout <ms>                   Navigation/wait timeout. Default: 45000
  --full-page                      Capture full page instead of viewport.
  --headed                         Run a visible browser.
`
}

const args = parseArgs(process.argv.slice(2))

if (args.help || !args.url) {
  process.stderr.write(usage())
  process.exit(args.help ? 0 : 2)
}

const { chromium, devices } = await loadPlaywright()
const browser = await chromium.launch({ headless: !toBoolean(args.headed, false) })

try {
  const entry = await capturePage({
    browser,
    devices,
    url: String(args.url),
    outDir: String(args.out ?? 'artifacts/visual/current'),
    label: String(args.label ?? 'page'),
    viewport: String(args.viewport ?? 'desktop'),
    waitMs: toNumber(args.wait, 0),
    selector: args.selector ? String(args.selector) : undefined,
    readyExpression: args['ready-expression'] ? String(args['ready-expression']) : undefined,
    diagnosticsExpression: args['diagnostics-expression'] ? String(args['diagnostics-expression']) : undefined,
    timeoutMs: toNumber(args.timeout, 45000),
    fullPage: toBoolean(args['full-page'], false),
  })

  process.stdout.write(stableStringify(entry))
} finally {
  await browser.close()
}
