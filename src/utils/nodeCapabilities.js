/**
 * Node capability flags: `capabilities.<key>` in the node document, and `bit` in the NXSL
 * `capabilities` attribute (NC_* in nxcldefs.h). The bits are stored in the database, so they
 * never move.
 */
export const NODE_CAPABILITIES = [
  { key: 'isSnmp', label: 'SNMP', bit: 0x1 },
  { key: 'isNativeAgent', label: 'Agent', bit: 0x2 },
  { key: 'isBridge', label: 'Bridge', bit: 0x4 },
  { key: 'isRouter', label: 'Router', bit: 0x8 },
  { key: 'isLocalMgmt', label: 'Management Server', bit: 0x10 },
  { key: 'isPrinter', label: 'Printer', bit: 0x20 },
  { key: 'isOspf', label: 'OSPF', bit: 0x40 },
  { key: 'isSsh', label: 'SSH', bit: 0x80 },
  { key: 'isNetconf', label: 'NETCONF', bit: 0x4000000000 },
  { key: 'isCdp', label: 'CDP', bit: 0x100 },
  { key: 'isNdp', label: 'NDP', bit: 0x200 },
  { key: 'isLldp', label: 'LLDP', bit: 0x400 },
  { key: 'isVrrp', label: 'VRRP', bit: 0x800 },
  { key: 'hasVlans', label: 'VLANs', bit: 0x1000 },
  { key: 'is8021x', label: '802.1x', bit: 0x2000 },
  { key: 'isStp', label: 'STP', bit: 0x4000 },
  { key: 'hasEntityMib', label: 'Entity MIB', bit: 0x8000 },
  { key: 'hasIfxTable', label: 'ifXTable', bit: 0x10000 },
  { key: 'hasAgentIfxCounters', label: 'Agent ifX Counters', bit: 0x20000 },
  { key: 'hasWinPdh', label: 'Windows PDH', bit: 0x40000 },
  { key: 'isWifiController', label: 'WiFi Controller', bit: 0x80000 },
  { key: 'isWifiAp', label: 'WiFi AP', bit: 0x40000000 },
  { key: 'isSmclp', label: 'SMCLP', bit: 0x100000 },
  { key: 'isNewPolicyTypes', label: 'New Policy Types', bit: 0x200000 },
  { key: 'hasUserAgent', label: 'User Agent', bit: 0x400000 },
  { key: 'isEthernetIp', label: 'EtherNet/IP', bit: 0x800000 },
  { key: 'isModbusTcp', label: 'Modbus TCP', bit: 0x1000000 },
  { key: 'isProfinet', label: 'PROFINET', bit: 0x2000000 },
  { key: 'hasFileManager', label: 'File Manager', bit: 0x4000000 },
  { key: 'lldpV2Mib', label: 'LLDP v2 MIB', bit: 0x8000000 },
  { key: 'emulatedEntityMib', label: 'Emulated Entity MIB', bit: 0x10000000 },
  { key: 'deviceView', label: 'Device View', bit: 0x20000000 },
  { key: 'isVnc', label: 'VNC', bit: 0x80000000 },
  { key: 'isLocalVnc', label: 'Local VNC', bit: 0x100000000 },
  { key: 'registeredForBackup', label: 'Config Backup', bit: 0x200000000 },
  { key: 'hasServiceManager', label: 'Service Manager', bit: 0x400000000 },
  { key: 'isDhcpServer', label: 'DHCP Server', bit: 0x10000000000 },
  { key: 'snmpGetBulk', label: 'SNMP GETBULK', bit: 0x20000000000 },
]

const BY_KEY = new Map(NODE_CAPABILITIES.map((capability) => [capability.key, capability]))

const BY_NAME = new Map(
  NODE_CAPABILITIES.flatMap((capability) => [
    [capability.key.toLowerCase(), capability],
    [capability.label.toLowerCase(), capability],
  ]),
)

/** Labels in alphabetical order, as pickers list them. */
export const CAPABILITY_LABELS_SORTED = NODE_CAPABILITIES.map((c) => c.label).sort((a, b) =>
  a.localeCompare(b),
)

/** @param {string} key - document key, e.g. `isDhcpServer` */
export function capabilityByKey(key) {
  return BY_KEY.get(key) ?? null
}

/**
 * What a user typed or a link carries: the label ("DHCP Server") or the document key, any case.
 *
 * @param {string} value
 */
export function findCapability(value) {
  const name = String(value ?? '').toLowerCase()
  return BY_NAME.get(name.trim()) ?? null
}
