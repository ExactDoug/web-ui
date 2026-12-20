import { chatIdFromUrl, updateChat } from '../../_lib/aiChats.js'
import { readBody } from '../../_lib/eppChains.js'

export default async function updateAiChat(req, res) {
  const result = updateChat(chatIdFromUrl(req), await readBody(req))
  if (result.error) {
    res.statusCode = result.error
    return { reason: result.reason }
  }
  return result.chat
}
