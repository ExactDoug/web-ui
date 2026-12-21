import { chatIdFromUrl, chatStatus } from '../../../_lib/aiChats.js'

export default function getAiChatStatus(req, res) {
  const result = chatStatus(chatIdFromUrl(req))
  if (result.error) {
    res.statusCode = result.error
    return { reason: result.reason }
  }
  return result.status
}
