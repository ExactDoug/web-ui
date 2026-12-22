import { objectHandler } from '../_lib/dataCenter.js'
import { vlanMapObject } from '../_lib/vlanMaps.js'

export default function (req, res) {
  return vlanMapObject(Number(req.url.split('?')[0].split('/').at(-1))) ?? objectHandler(req, res)
}
