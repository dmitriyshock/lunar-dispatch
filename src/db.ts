import Dexie, { type EntityTable } from 'dexie'
import { createNewGame, defaultSettings } from './data'
import type { GameSettings } from './types'
import { normalizeRover } from './economy'
import type { Delivery, GameEvent, GameSnapshot, GameState, Order, Rover } from './types'

class LunarDatabase extends Dexie {
  rovers!: EntityTable<Rover, 'id'>
  orders!: EntityTable<Order, 'id'>
  deliveries!: EntityTable<Delivery, 'id'>
  events!: EntityTable<GameEvent, 'id'>
  gameState!: EntityTable<GameState & { id: string }, 'id'>
  constructor(name = 'lunar-dispatch') {
    super(name)
    this.version(1).stores({ rovers: 'id,status', orders: 'id,status,stationId', deliveries: 'id,status,orderId,roverId', events: 'id,time', gameState: 'id' })
    this.version(2).stores({ rovers: 'id,status', orders: 'id,status,stationId', deliveries: 'id,status,orderId,roverId', events: 'id,time', gameState: 'id' }).upgrade(async transaction => {
      await transaction.table('rovers').toCollection().modify(rover => { rover.model ??= 'LEGACY'; rover.upgrades ??= { engine: 0, battery: 0, cargo: 0, armor: 0 } })
      await transaction.table('gameState').toCollection().modify(state => { state.orderSequence ??= 0 })
    })
  }
}

export const db = new LunarDatabase()

export async function saveGame(snapshot: GameSnapshot, database = db) {
  snapshot = normalizeSnapshot(snapshot)
  await database.transaction('rw', database.rovers, database.orders, database.deliveries, database.events, database.gameState, async () => {
    await Promise.all([database.rovers.clear(), database.orders.clear(), database.deliveries.clear(), database.events.clear(), database.gameState.clear()])
    await database.rovers.bulkPut(snapshot.rovers); await database.orders.bulkPut(snapshot.orders)
    await database.deliveries.bulkPut(snapshot.deliveries); await database.events.bulkPut(snapshot.events)
    await database.gameState.put({ ...snapshot.gameState, id: 'current' })
  })
}

export async function loadGame(database = db): Promise<GameSnapshot> {
  const game = await database.gameState.get('current')
  if (!game) { const fresh = createNewGame(); await saveGame(fresh, database); return fresh }
  const { id: _id, ...gameState } = game
  return normalizeSnapshot({ schemaVersion: 2, rovers: await database.rovers.toArray(), orders: await database.orders.toArray(), deliveries: await database.deliveries.toArray(), events: (await database.events.orderBy('time').reverse().toArray()), gameState: { ...gameState, orderSequence: gameState.orderSequence ?? 0 } })
}

export async function resetGame(seed = Date.now() % 1000000, settings?: GameSettings) { const fresh = createNewGame(seed, settings); await saveGame(fresh); return fresh }
export function normalizeSnapshot(snapshot: GameSnapshot): GameSnapshot {
  const orders = snapshot.orders.map(order => ({ ...order, sector: order.sector ?? 0 }))
  return {
    ...snapshot,
    schemaVersion: 2,
    rovers: snapshot.rovers.map(normalizeRover),
    orders,
    deliveries: snapshot.deliveries.map(delivery => ({ ...delivery, reward: Number.isFinite(delivery.reward) ? delivery.reward : orders.find(order => order.id === delivery.orderId)?.reward ?? 0 })),
    gameState: { ...snapshot.gameState, credits: Number.isFinite(snapshot.gameState.credits) ? snapshot.gameState.credits : 0, orderSequence: snapshot.gameState.orderSequence ?? 0, settings: { ...defaultSettings, ...(snapshot.gameState.settings ?? {}) } },
  }
}
export { LunarDatabase }
