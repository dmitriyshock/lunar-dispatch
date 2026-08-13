import { afterEach, describe, expect, it } from 'vitest'
import { createNewGame, routes } from '../data'
import { LunarDatabase, loadGame, saveGame } from '../db'
import { advanceGame, createDelivery, forecastDelivery } from '../gameLogic'
import { buyRover, upgradeRover } from '../economy'
import { getSectorLayout, pointOnRoute } from '../sectors'
import type { Order, Rover } from '../types'

describe('игровые ограничения и расчёты', () => {
  const game = createNewGame(42)
  const scout = game.rovers.find(r => r.kind === 'scout')!
  const hauler = game.rovers.find(r => r.kind === 'hauler')!
  const simpleOrder = game.orders.find(o => o.id === 'o1')!
  const heavyOrder = game.orders.find(o => o.id === 'o3')!

  it('не разрешает груз тяжелее грузоподъёмности', () => {
    const result = forecastDelivery(heavyOrder, scout, routes.find(r => r.stationId === heavyOrder.stationId)!, 0)
    expect(result.canLaunch).toBe(false)
    expect(result.reasons.join(' ')).toContain('тяжелее')
  })

  it('не разрешает выезд при недостаточной батарее', () => {
    const depleted = { ...scout, battery: 12 }
    const result = forecastDelivery(simpleOrder, depleted, routes.find(r => r.stationId === simpleOrder.stationId)!, 0)
    expect(result.canLaunch).toBe(false)
    expect(result.reasons.join(' ')).toContain('батареи')
  })

  it('тяжёлый груз увеличивает расход и длительность', () => {
    const light = { ...simpleOrder, weight: 20 }
    const heavy = { ...simpleOrder, weight: 120 }
    const route = routes.find(r => r.stationId === simpleOrder.stationId)!
    const a = forecastDelivery(light, hauler, route, 0)
    const b = forecastDelivery(heavy, hauler, route, 0)
    expect(b.energyCost).toBeGreaterThan(a.energyCost)
    expect(b.duration).toBeGreaterThan(a.duration)
  })

  it('опасная зона повышает риск и расход', () => {
    const plain = routes.find(r => r.terrain === 'plain')!
    const shadow = routes.find(r => r.terrain === 'shadow')!
    const base: Order = { ...simpleOrder, stationId: plain.stationId, risk: .05 }
    const a = forecastDelivery(base, hauler, plain, 0)
    const b = forecastDelivery({ ...base, stationId: shadow.stationId }, hauler, shadow, 0)
    expect(b.risk).toBeGreaterThan(a.risk)
    expect(b.energyCost).toBeGreaterThan(a.energyCost)
  })

  it('занятый ровер нельзя назначить повторно', () => {
    const busy: Rover = { ...scout, status: 'delivery' }
    const result = forecastDelivery(simpleOrder, busy, routes.find(r => r.stationId === simpleOrder.stationId)!, 0)
    expect(result.canLaunch).toBe(false)
    expect(result.reasons.join(' ')).toContain('занят')
  })

  it('завершение доставки обновляет батарею, деньги, рейтинг и статусы', () => {
    const snapshot = createNewGame(42)
    const order = snapshot.orders.find(o => o.id === 'o1')!
    const rover = snapshot.rovers.find(r => r.id === 'rv-scout')!
    const route = routes.find(r => r.stationId === order.stationId)!
    const forecast = forecastDelivery(order, rover, route, 0)
    const delivery = createDelivery(snapshot, order, rover, route, forecast)
    delivery.incident = false
    snapshot.deliveries.push(delivery); order.status = 'in_transit'; rover.status = 'delivery'
    const result = advanceGame(snapshot, delivery.returnAt + 1)
    expect(result.orders.find(o => o.id === order.id)?.status).toBe('delivered')
    expect(result.rovers.find(r => r.id === rover.id)?.status).toBe('ready')
    expect(result.rovers.find(r => r.id === rover.id)?.battery).toBeLessThan(100)
    expect(result.gameState.credits).toBe(snapshot.gameState.credits + delivery.reward)
    expect(result.gameState.rating).toBeGreaterThan(snapshot.gameState.rating)
    const repeated = advanceGame(result, delivery.returnAt + 30)
    expect(repeated.gameState.credits).toBe(result.gameState.credits)
  })

  it('просроченный заказ снижает рейтинг ровно один раз', () => {
    const snapshot = createNewGame()
    const deadline = snapshot.orders[0].deadline
    const once = advanceGame(snapshot, deadline + 1)
    const twice = advanceGame(once, deadline + 20)
    expect(once.orders[0].status).toBe('expired')
    expect(twice.gameState.rating).toBe(once.gameState.rating)
  })
})

describe('IndexedDB', () => {
  const databases: LunarDatabase[] = []
  afterEach(async () => { for (const database of databases) { database.close(); await database.delete() } databases.length = 0 })

  it('восстанавливает сохранённую игру после повторной загрузки', async () => {
    const database = new LunarDatabase(`test-${crypto.randomUUID()}`); databases.push(database)
    const snapshot = createNewGame(); snapshot.gameState.credits = 7777; snapshot.rovers[0].battery = 43
    await saveGame(snapshot, database)
    const restored = await loadGame(database)
    expect(restored.gameState.credits).toBe(7777)
    expect(restored.rovers.find(r => r.id === snapshot.rovers[0].id)?.battery).toBe(43)
    expect(restored.orders).toHaveLength(10)
  })
})

describe('экономика, новые заказы и секторы', () => {
  it('покупает транспорт и списывает LCR', () => {
    const snapshot = createNewGame(); const result = buyRover(snapshot, 'swift-x4')
    expect(result.ok).toBe(true)
    expect(result.game.rovers).toHaveLength(4)
    expect(result.game.gameState.credits).toBe(1150)
  })

  it('прокачка реально меняет характеристики', () => {
    const snapshot = createNewGame(); const rover = snapshot.rovers[0]
    const result = upgradeRover(snapshot, rover.id, 'cargo')
    expect(result.ok).toBe(true)
    expect(result.game.rovers[0].capacity).toBe(rover.capacity + 15)
    expect(result.game.rovers[0].upgrades.cargo).toBe(1)
  })

  it('новый сол создаёт новые заказы без дубликатов', () => {
    const snapshot = createNewGame(777)
    const nextSol = advanceGame(snapshot, 1440)
    const generated = nextSol.orders.filter(order => order.id.startsWith('gen-'))
    expect(generated.length).toBeGreaterThanOrEqual(2)
    expect(generated.every(order => order.sector === 1 && order.status === 'available')).toBe(true)
    expect(new Set(generated.map(order => order.title)).size).toBe(generated.length)
    expect(nextSol.gameState.rating).toBe(82)
    const repeated = advanceGame(nextSol, 1450)
    expect(repeated.orders.filter(order => order.id.startsWith('gen-'))).toHaveLength(generated.length)
  })

  it('каждый сол получает другую геометрию карты', () => {
    const first = getSectorLayout(0, 777); const second = getSectorLayout(1, 777)
    expect(second.sector.id).not.toBe(first.sector.id)
    expect(second.routes[0].path).not.toBe(first.routes[0].path)
    expect(second.stations[0].x).not.toBe(first.stations[0].x)
  })

  it('транспорт движется по той же квадратичной кривой, что и пунктир', () => {
    const layout = getSectorLayout(0, 777); const route = layout.routes[0]; const destination = layout.stations.find(station => station.id === route.stationId)!
    const midpoint = pointOnRoute(route, layout.base, destination, .5)
    const expectedX = .25 * layout.base.x + .5 * route.controlX! + .25 * destination.x
    const expectedY = .25 * layout.base.y + .5 * route.controlY! + .25 * destination.y
    expect(midpoint.x).toBeCloseTo(expectedX, 8); expect(midpoint.y).toBeCloseTo(expectedY, 8)
    expect(route.path).toContain(`Q${route.controlX} ${route.controlY}`)
  })

  it('сложность меняет риск и выплату', () => {
    const snapshot = createNewGame(); const order = snapshot.orders[0]; const rover = snapshot.rovers[0]
    const route = getSectorLayout(0, snapshot.gameState.seed).routes.find(item => item.stationId === order.stationId)!
    const relaxed = forecastDelivery(order, rover, route, 0, 'relaxed')
    const veteran = forecastDelivery(order, rover, route, 0, 'veteran')
    expect(veteran.risk).toBeGreaterThan(relaxed.risk)
    expect(relaxed.expectedReward).toBeGreaterThan(veteran.expectedReward)
  })
})
