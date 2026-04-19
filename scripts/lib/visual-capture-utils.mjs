import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'

export function parseArgs(argv) {
  const result = { _: [] }

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index]

    if (!token.startsWith('--')) {
      result._.push(token)
      continue
    }

    const rawKey = token.slice(2)
    const [key, inlineValue] = rawKey.split('=')

    if (inlineValue !== undefined) {
      result[key] = inlineValue
      continue
    }

    const next = argv[index + 1]

    if (!next || next.startsWith('--')) {
      result[key] = true
      continue
    }

    result[key] = next
    index += 1
  }

  return result
}

export function toBoolean(value, fallback = false) {
  if (value === undefined) {
    return fallback
  }

  if (typeof value === 'boolean') {
    return value
  }

  return ['1', 'true', 'yes', 'on'].includes(String(value).toLowerCase())
}

export function toNumber(value, fallback) {
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : fallback
}

export function stableStringify(value) {
  return `${JSON.stringify(value, null, 2)}\n`
}

export async function ensureDir(targetPath) {
  await fs.mkdir(targetPath, { recursive: true })
  return targetPath
}

export async function hashFile(filePath) {
  const buffer = await fs.readFile(filePath)
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

export function safeLabel(label) {
  return String(label ?? 'page')
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'page'
}

export async function loadPlaywright() {
  try {
    return await import('@playwright/test')
  } catch {
    const requireFromProject = createRequire(path.join(process.cwd(), 'package.json'))
    return requireFromProject('@playwright/test')
  }
}

export function resolveViewport(viewport, devices = {}) {
  if (!viewport || viewport === 'desktop') {
    return {
      viewport: {
        width: 1440,
        height: 900,
      },
      deviceScaleFactor: 1,
    }
  }

  if (viewport === 'mobile') {
    return {
      ...(devices['iPhone 13'] ?? { viewport: { width: 390, height: 844 }, isMobile: true }),
      deviceScaleFactor: 1,
    }
  }

  const sizeMatch = String(viewport).match(/^(\d{2,5})x(\d{2,5})$/)

  if (sizeMatch) {
    return {
      viewport: {
        width: Number(sizeMatch[1]),
        height: Number(sizeMatch[2]),
      },
      deviceScaleFactor: 1,
    }
  }

  if (devices[viewport]) {
    return devices[viewport]
  }

  throw new Error(`Unknown viewport "${viewport}". Use desktop, mobile, WIDTHxHEIGHT, or a Playwright device name.`)
}

export function buildUrl({ baseUrl, url, route = '/', query = {} }) {
  const target = url ? new URL(url) : new URL(route, baseUrl)

  for (const [key, value] of Object.entries(query ?? {})) {
    if (value === undefined || value === null || value === '') {
      continue
    }

    target.searchParams.set(key, String(value))
  }

  return target.toString()
}

function attachTelemetry(page) {
  const telemetry = {
    console: [],
    pageErrors: [],
    requestFailed: [],
    httpErrors: [],
  }

  page.on('console', (message) => {
    telemetry.console.push({
      type: message.type(),
      text: message.text(),
      location: message.location(),
    })
  })

  page.on('pageerror', (error) => {
    telemetry.pageErrors.push({
      message: error.message,
      stack: error.stack ?? null,
    })
  })

  page.on('requestfailed', (request) => {
    telemetry.requestFailed.push({
      url: request.url(),
      method: request.method(),
      failure: request.failure()?.errorText ?? null,
      resourceType: request.resourceType(),
    })
  })

  page.on('response', (response) => {
    if (response.status() < 400) {
      return
    }

    telemetry.httpErrors.push({
      url: response.url(),
      status: response.status(),
      statusText: response.statusText(),
    })
  })

  return telemetry
}

async function evaluateExpression(page, source) {
  if (!source) {
    return null
  }

  return page.evaluate(async (expressionSource) => {
    const fn = new Function(`return (${expressionSource})`)
    return await fn()
  }, source)
}

async function collectDefaultDiagnostics(page) {
  return page.evaluate(async () => {
    const bridges = [
      window.__VISUAL_INSPECTOR__,
      window.__APP_DIAGNOSTICS__,
      window.__VISUAL_DIAGNOSTICS__,
    ].filter(Boolean)

    if (!bridges.length) {
      return {
        bridgeAvailable: false,
      }
    }

    const bridge = bridges[0]

    if (typeof bridge.whenReady === 'function') {
      await bridge.whenReady()
    }

    if (typeof bridge.getDiagnostics === 'function') {
      return bridge.getDiagnostics()
    }

    return {
      bridgeAvailable: true,
    }
  })
}

export async function capturePage({
  browser,
  devices,
  url,
  outDir,
  label = 'page',
  viewport = 'desktop',
  waitMs = 0,
  selector,
  readyExpression,
  diagnosticsExpression,
  gotoWaitUntil = 'load',
  timeoutMs = 45000,
  fullPage = false,
} = {}) {
  if (!url) {
    throw new Error('capturePage requires a url.')
  }

  const normalizedLabel = safeLabel(label)
  const outputDir = await ensureDir(path.resolve(outDir ?? 'artifacts/visual/current'))
  const context = await browser.newContext(resolveViewport(viewport, devices))
  const page = await context.newPage()
  const telemetry = attachTelemetry(page)
  const screenshotPath = path.join(outputDir, `${normalizedLabel}.png`)
  const jsonPath = path.join(outputDir, `${normalizedLabel}.json`)

  try {
    await page.goto(url, { waitUntil: gotoWaitUntil, timeout: timeoutMs })

    if (selector) {
      await page.waitForSelector(selector, { timeout: timeoutMs })
    }

    if (readyExpression) {
      await page.waitForFunction(readyExpression, null, { timeout: timeoutMs })
    }

    if (waitMs > 0) {
      await page.waitForTimeout(waitMs)
    }

    let diagnostics = null

    try {
      diagnostics = diagnosticsExpression
        ? await evaluateExpression(page, diagnosticsExpression)
        : await collectDefaultDiagnostics(page)
    } catch (error) {
      diagnostics = {
        error: error instanceof Error ? error.message : String(error),
      }
    }

    await page.screenshot({ path: screenshotPath, fullPage })

    const entry = {
      label: normalizedLabel,
      url,
      finalUrl: page.url(),
      viewport,
      waitMs,
      selector: selector ?? null,
      readyExpression: readyExpression ?? null,
      file: screenshotPath,
      sha256: await hashFile(screenshotPath),
      diagnostics,
      telemetry,
    }

    await fs.writeFile(jsonPath, stableStringify(entry))
    return entry
  } finally {
    await context.close()
  }
}
