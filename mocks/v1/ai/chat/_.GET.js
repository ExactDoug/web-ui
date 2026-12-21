import { chatIdFromUrl, getChat } from '../../_lib/aiChats.js'

export default function getAiChat(req, res) {
  const result = getChat(chatIdFromUrl(req))
  if (result.error) {
    res.statusCode = result.error
    return { reason: result.reason }
  }
  return result.chat
}
