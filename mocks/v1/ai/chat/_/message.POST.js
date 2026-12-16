import { chatIdFromUrl, sendMessage } from '../../../_lib/aiChats.js'
import { readBody } from '../../../_lib/eppChains.js'

export default async function sendAiMessage(req, res) {
  const result = sendMessage(chatIdFromUrl(req), await readBody(req))
  if (result.error) {
    res.statusCode = result.error
    return { reason: result.reason }
  }
  res.statusCode = 202
  return result
}
