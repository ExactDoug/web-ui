import { recentHistory } from '../../../../_lib/recentHistory.js'

export default recentHistory(new URL('./history.json', import.meta.url))
