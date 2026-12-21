import { createChat } from '../_lib/aiChats.js'
import { readBody } from '../_lib/eppChains.js'

export default async function createAiChat(req, res) {
  const { incidentId } = await readBody(req)
  res.statusCode = 201
  return createChat({ incidentId })
}
