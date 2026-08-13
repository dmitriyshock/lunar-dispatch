export type Terrain = 'plain' | 'crater' | 'shadow'
export type RoverKind = 'scout' | 'hauler' | 'pathfinder'
export type RoverStatus = 'ready' | 'delivery' | 'returning' | 'charging' | 'damaged'
export type OrderStatus = 'available' | 'in_transit' | 'delivered' | 'expired' | 'failed'
export type DeliveryStatus = 'outbound' | 'returning' | 'completed' | 'failed'
export type UpgradeType = 'engine' | 'battery' | 'cargo' | 'armor'
export type RoverUpgrades = Record<UpgradeType, number>
export type Difficulty = 'relaxed' | 'standard' | 'veteran'
export interface GameSettings { difficulty: Difficulty; simulationSpeed: 1 | 2 | 4; reducedMotion: boolean; dynamicOrders: boolean; tooltips: boolean }

export interface Station { id: string; name: string; code: string; x: number; y: number; terrain: Terrain; description: string }
export interface Route { id: string; stationId: string; distance: number; terrain: Terrain; danger: number; path: string; label: string; controlX?: number; controlY?: number }
export interface Rover { id: string; name: string; kind: RoverKind; model?: string; battery: number; capacity: number; speed: number; energyRate: number; status: RoverStatus; condition: number; upgrades: RoverUpgrades }
export interface RoverCatalogItem { id: string; name: string; model: string; kind: RoverKind; price: number; capacity: number; speed: number; energyRate: number; description: string; trait: string }
export interface Order { id: string; title: string; cargo: string; stationId: string; sector?: number; weight: number; reward: number; deadline: number; urgency: 'standard' | 'priority' | 'critical'; risk: number; status: OrderStatus }
export interface Delivery { id: string; orderId: string; roverId: string; routeId: string; departAt: number; arriveAt: number; returnAt: number; energyCost: number; risk: number; reward: number; status: DeliveryStatus; incident: boolean; outcomeApplied: boolean }
export interface GameEvent { id: string; time: number; tone: 'info' | 'success' | 'warning' | 'danger'; title: string; detail: string }
export interface GameState { time: number; credits: number; score: number; rating: number; seed: number; orderSequence: number; ended: boolean; sound: boolean; settings: GameSettings }
export interface GameSnapshot { schemaVersion: 2; rovers: Rover[]; orders: Order[]; deliveries: Delivery[]; events: GameEvent[]; gameState: GameState }
export interface Forecast { payloadRatio: number; energyCost: number; duration: number; outboundDuration: number; risk: number; successChance: number; expectedReward: number; arrivalAt: number; returnAt: number; canLaunch: boolean; reasons: string[]; notes: string[] }
