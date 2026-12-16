import { chatIdFromUrl, clearChat } from '../../../_lib/aiChats.js'

export default function clearAiChat(req, res) {
  const result = clearChat(chatIdFromUrl(req))
  if (result.error) {
    res.statusCode = result.error
    return { reason: result.reason }
  }
  res.statusCode = 204
  res.end()
}
