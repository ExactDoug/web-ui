const TIMEOUT_MS = 10_000

/**
 * The console's index.html as the web server has it now. Not a WebAPI call.
 * `cache: 'reload'` also replaces the copy a browser may restore a closed tab from.
 *
 * @returns {Promise<Document>}
 */
export async function fetchConsolePage() {
  const response = await fetch(import.meta.env.BASE_URL, {
    cache: 'reload',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  return new DOMParser().parseFromString(await response.text(), 'text/html')
}
