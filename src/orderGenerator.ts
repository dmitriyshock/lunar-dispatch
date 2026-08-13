import { routes, stations } from './data'
import type { GameSnapshot, Order } from './types'

const cargoPool = [
  { title: 'Криоконтейнеры', cargo: 'Образцы льда для спектрального анализа', min: 24, max: 74, risk: .12 },
  { title: 'Солнечные ячейки', cargo: 'Гибкие панели аварийного энергоконтура', min: 38, max: 96, risk: .07 },
  { title: 'Медицинский модуль', cargo: 'Стерильный комплект первой помощи', min: 18, max: 46, risk: .13 },
  { title: 'Детали шлюза', cargo: 'Приводы и уплотнения внешнего контура', min: 58, max: 142, risk: .09 },
  { title: 'Запас кислорода', cargo: 'Баллоны высокого давления', min: 72, max: 166, risk: .18 },
  { title: 'Навигационные маяки', cargo: 'Комплект автономных ретрансляторов', min: 28, max: 62, risk: .08 },
  { title: 'Реагенты лаборатории', cargo: 'Изолированный химический бокс', min: 16, max: 52, risk: .16 },
  { title: 'Роботы-разведчики', cargo: 'Два складных исследовательских дрона', min: 44, max: 88, risk: .11 },
]

function random(seed: number) {
  let value = seed >>> 0
  return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296 }
}

export function appendGeneratedOrders(input: GameSnapshot, createdAt: number, count: number): GameSnapshot {
  const game = structuredClone(input)
  const usedCargo = new Set<number>()
  for (let index = 0; index < count; index += 1) {
    const sequence = game.gameState.orderSequence++
    const rng = random(game.gameState.seed + sequence * 7919 + Math.floor(createdAt / 60) * 97)
    let cargoIndex = Math.floor(rng() * cargoPool.length)
    while (usedCargo.has(cargoIndex)) cargoIndex = (cargoIndex + 1) % cargoPool.length
    usedCargo.add(cargoIndex)
    const cargo = cargoPool[cargoIndex]
    const station = stations[1 + Math.floor(rng() * (stations.length - 1))]
    const route = routes.find(candidate => candidate.stationId === station.id)!
    const urgencyRoll = rng()
    const urgency: Order['urgency'] = urgencyRoll > .78 ? 'critical' : urgencyRoll > .42 ? 'priority' : 'standard'
    const weight = Math.round(cargo.min + rng() * (cargo.max - cargo.min))
    const hours = urgency === 'critical' ? 5 + rng() * 5 : urgency === 'priority' ? 8 + rng() * 7 : 12 + rng() * 9
    const risk = Math.min(.28, cargo.risk + route.danger * .28 + rng() * .05)
    const urgencyMultiplier = urgency === 'critical' ? 1.48 : urgency === 'priority' ? 1.22 : 1
    const reward = Math.round((220 + weight * 5.1 + route.distance * 8.5) * urgencyMultiplier / 10) * 10
    const order: Order = { id: `gen-${game.gameState.seed}-${sequence}`, title: cargo.title, cargo: cargo.cargo, stationId: station.id, sector: Math.floor(createdAt / 1440), weight, reward, deadline: Math.round(createdAt + hours * 60), urgency, risk, status: 'available' }
    game.orders.push(order)
  }
  game.events.unshift({ id: `evt-orders-${createdAt}-${game.gameState.orderSequence}`, time: createdAt, tone: 'info', title: `Новые заявки: ${count}`, detail: 'Станции передали обновлённый список потребностей.' })
  return game
}
