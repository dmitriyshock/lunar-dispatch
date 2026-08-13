import Dexie, { type EntityTable } from 'dexie'
import { createNewGame } from './data'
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
  }
}

export const db = new LunarDatabase()

export async function saveGame(snapshot: GameSnapshot, database = db) {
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
  return { schemaVersion: 1, rovers: await database.rovers.toArray(), orders: await database.orders.toArray(), deliveries: await database.deliveries.toArray(), events: (await database.events.orderBy('time').reverse().toArray()), gameState }
}

export async function resetGame(seed = Date.now() % 1000000) { const fresh = createNewGame(seed); await saveGame(fresh); return fresh }
export { LunarDatabase }
