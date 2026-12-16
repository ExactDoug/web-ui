import { chatIdFromUrl, deleteChat } from '../../_lib/aiChats.js'

export default function deleteAiChat(req, res) {
  const result = deleteChat(chatIdFromUrl(req))
  if (result.error) {
    res.statusCode = result.error
    return { reason: result.reason }
  }
  res.statusCode = 204
  res.end()
}
