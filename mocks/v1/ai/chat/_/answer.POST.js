// The mock assistant never asks a question, so there is nothing to answer.
export default function answerAiChatQuestion(req, res) {
  res.statusCode = 404
  return { reason: 'No pending question' }
}
