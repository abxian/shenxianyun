/** Match the local profile limit. Enforce the decoded stream limit even without Content-Length. */
export const readSubscriptionBody = async (
  response: Response,
  max = 8 * 1024 * 1024,
) => {
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let bytes = 0
  const chunks: string[] = []
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > max) {
        await reader.cancel().catch(() => undefined)
        throw new Error('订阅数据过大，已停止下载并保留现有配置')
      }
      chunks.push(decoder.decode(value, { stream: true }))
    }
    chunks.push(decoder.decode())
    return chunks.join('')
  } finally {
    reader.releaseLock()
  }
}
