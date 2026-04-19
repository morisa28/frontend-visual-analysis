#!/usr/bin/env node
import fs from 'node:fs/promises'
import path from 'node:path'

import {
  buildUrl,
  capturePage,
  ensureDir,
  loadPlaywright,
  parseArgs,
  stableStringify,
  toBoolean,
} from './lib/visual-capture-utils.mjs'

function usage() {
  return `Usage:
  node eye_skill/scripts/capture-matrix.mjs --config visual-scenarios.json

Options:
  --config <file>       Required JSON scenario config.
  --out <dir>           Override output directory.
  --base-url <url>      Override config baseUrl.
  --headed              Run a visible browser.
  --allow-failures      Exit 0 even if some scenarios fail.
`
}

const args = parseArgs(process.argv.slice(2))

if (args.help || !args.config) {
  process.stderr.write(usage())
  process.exit(args.help ? 0 : 2)
}

const configPath = path.resolve(String(args.config))
const config = JSON.parse(await fs.readFile(configPath, 'utf8'))
const baseUrl = String(args['base-url'] ?? config.baseUrl ?? '')
const outDir = String(args.out ?? config.outDir ?? 'artifacts/visual/current')
const scenarios = Array.isArray(config.scenarios) ? config.scenarios : []
const defaults = config.defaults ?? {}

if (!scenarios.length) {
  throw new Error(`No scenarios found in ${configPath}. Expected { "scenarios": [...] }.`)
}

const { chromium, devices } = await loadPlaywright()
const browser = await chromium.launch({ headless: !toBoolean(args.headed, false) })
const captures = []
const failures = []

await ensureDir(outDir)

try {
  for (const scenario of scenarios) {
    const label = scenario.label

    if (!label) {
      failures.push({
        label: null,
        error: 'Scenario is missing label.',
      })
      continue
    }

    try {
      const url = buildUrl({
        baseUrl,
        url: scenario.url,
        route: scenario.route,
        query: scenario.query,
      })

      captures.push(
        await capturePage({
          browser,
          devices,
          url,
          outDir,
          label,
          viewport: scenario.viewport ?? defaults.viewport ?? 'desktop',
          waitMs: Number(scenario.waitMs ?? defaults.waitMs ?? 0),
          selector: scenario.selector ?? defaults.selector,
          readyExpression: scenario.readyExpression ?? defaults.readyExpression,
          diagnosticsExpression: scenario.diagnosticsExpression ?? defaults.diagnosticsExpression,
          gotoWaitUntil: scenario.gotoWaitUntil ?? defaults.gotoWaitUntil ?? 'load',
          timeoutMs: Number(scenario.timeoutMs ?? defaults.timeoutMs ?? 45000),
          fullPage: Boolean(scenario.fullPage ?? defaults.fullPage ?? false),
        })
      )
    } catch (error) {
      failures.push({
        label,
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }
} finally {
  await browser.close()
}

const manifest = {
  generatedAt: new Date().toISOString(),
  config: configPath,
  baseUrl: baseUrl || null,
  outDir: path.resolve(outDir),
  captures,
  failures,
}

await fs.writeFile(path.join(outDir, 'manifest.json'), stableStringify(manifest))
process.stdout.write(stableStringify(manifest))

if (failures.length && !toBoolean(args['allow-failures'], false)) {
  process.exitCode = 1
}
