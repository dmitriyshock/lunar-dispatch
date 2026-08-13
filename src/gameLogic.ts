import { EXPEDITION_END, routes, SOL_MINUTES } from './data'
import { appendGeneratedOrders } from './orderGenerator'
import { getSectorRoute } from './sectors'
import type { Delivery, Difficulty, Forecast, GameSnapshot, Order, Rover, Route } from './types'

const terrain = {
  plain: { energy: 1, speed: 1, risk: 1 },
  crater: { energy: 1.28, speed: .76, risk: 1.35 },
  shadow: { energy: 1.42, speed: .67, risk: 1.62 },
}
export const difficultyModifiers: Record<Difficulty, { risk: number; reward: number; penalty: number }> = {
  relaxed: { risk: .78, reward: 1.12, penalty: .7 },
  standard: { risk: 1, reward: 1, penalty: 1 },
  veteran: { risk: 1.2, reward: .94, penalty: 1.25 },
}

export const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
export const formatClock = (minutes: number) => {
  const sol = Math.floor(minutes / SOL_MINUTES) + 1
  const local = Math.max(0, minutes % SOL_MINUTES)
  return { sol, text: `${String(Math.floor(local / 60)).padStart(2, '0')}:${String(Math.floor(local % 60)).padStart(2, '0')}` }
}
export const formatDuration = (minutes: number) => `${Math.floor(minutes / 60)}ч ${Math.round(minutes % 60)}м`

export function forecastDelivery(order: Order, rover: Rover, route: Route, now: number, difficulty: Difficulty = 'standard'): Forecast {
  const payloadRatio = order.weight / rover.capacity
  const mods = terrain[route.terrain]
  const pathfinder = rover.kind === 'pathfinder' && route.terrain !== 'plain'
  const scout = rover.kind === 'scout' && route.terrain === 'plain' && route.distance <= 21
  const effectiveSpeed = rover.speed * mods.speed * (1 - Math.min(payloadRatio, 1.5) * .24) * (scout ? 1.12 : 1)
  const outboundDuration = (route.distance / Math.max(effectiveSpeed, 2)) * 60
  const duration = outboundDuration * 2 + 24
  const energyCost = route.distance * 2 * rover.energyRate * (1 + payloadRatio * .58) * mods.energy * (pathfinder ? .84 : 1)
  const armorFactor = Math.pow(.88, rover.upgrades?.armor ?? 0)
  const difficultyMod = difficultyModifiers[difficulty]
  const risk = clamp((route.danger + order.risk + payloadRatio * .075) * mods.risk * (pathfinder ? .58 : 1) * armorFactor * difficultyMod.risk, .02, .88)
  const successChance = 1 - risk
  const arrivalAt = now + outboundDuration
  const returnAt = now + duration
  const reasons: string[] = []
  if (order.weight > rover.capacity) reasons.push(`Груз тяжелее допустимого на ${Math.ceil(order.weight - rover.capacity)} кг`)
  const batteryNeed = energyCost + 10
  if (rover.battery < batteryNeed) reasons.push(`Не хватает ${Math.ceil(batteryNeed - rover.battery)}% батареи с учётом резерва`)
  if (rover.status !== 'ready') reasons.push(rover.status === 'damaged' ? 'Ровер повреждён — сначала выполните ремонт' : 'Ровер занят и пока недоступен')
  if (order.status !== 'available') reasons.push('Заказ уже недоступен для назначения')
  if (arrivalAt > order.deadline) reasons.push('Ровер прибудет после истечения срока заказа')
  if (now >= EXPEDITION_END) reasons.push('Экспедиция уже завершена')
  const notes = [
    `Груз использует ${Math.round(payloadRatio * 100)}% грузоподъёмности`,
    `${route.label}: ${route.distance} км в одну сторону`,
    (rover.upgrades?.armor ?? 0) > 0 ? `Защита корпуса снижает риск: уровень ${rover.upgrades.armor}` : pathfinder ? 'Следопыт снижает риск и расход на сложном рельефе' : scout ? 'Scout получает бонус скорости на короткой равнине' : `Рельеф: множитель энергии ×${mods.energy.toFixed(2)}`,
  ]
  return { payloadRatio, energyCost, duration, outboundDuration, risk, successChance, expectedReward: Math.round(order.reward * (1 + risk * .18) * difficultyMod.reward), arrivalAt, returnAt, canLaunch: reasons.length === 0, reasons, notes }
}

export function seededRandom(seed: number) {
  let x = seed >>> 0
  return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296 }
}

export function createDelivery(snapshot: GameSnapshot, order: Order, rover: Rover, route: Route, forecast: Forecast): Delivery {
  const salt = [...`${order.id}${rover.id}`].reduce((sum, c) => sum + c.charCodeAt(0), 0)
  const incident = seededRandom(snapshot.gameState.seed + salt)() < forecast.risk
  return { id: `d-${order.id}-${snapshot.gameState.time}`, orderId: order.id, roverId: rover.id, routeId: route.id, departAt: snapshot.gameState.time, arriveAt: forecast.arrivalAt, returnAt: forecast.returnAt, energyCost: forecast.energyCost, risk: forecast.risk, reward: forecast.expectedReward, status: 'outbound', incident, outcomeApplied: false }
}

export function advanceGame(input: GameSnapshot, targetTime: number): GameSnapshot {
  let state = structuredClone(input)
  const previous = state.gameState.time
  state.gameState.time = Math.min(targetTime, EXPEDITION_END)
  for (const delivery of state.deliveries) {
    const order = state.orders.find(o => o.id === delivery.orderId)!
    const rover = state.rovers.find(r => r.id === delivery.roverId)!
    if (!delivery.outcomeApplied && state.gameState.time >= delivery.arriveAt) {
      delivery.outcomeApplied = true
      const late = delivery.arriveAt > order.deadline
      if (delivery.incident || late) {
        order.status = 'failed'; delivery.status = 'failed'; rover.condition = Math.max(35, rover.condition - 18 * Math.pow(.85, rover.upgrades?.armor ?? 0))
        state.gameState.rating = Math.max(0, state.gameState.rating - Math.round(8 * difficultyModifiers[state.gameState.settings.difficulty].penalty))
        state.events.unshift({ id: `evt-fail-${delivery.id}`, time: delivery.arriveAt, tone: 'danger', title: 'Доставка сорвана', detail: delivery.incident ? `${rover.name}: повреждение груза на опасном участке.` : 'Груз прибыл после дедлайна.' })
      } else {
        order.status = 'delivered'; delivery.status = 'returning'; rover.status = 'returning'
        const payout = Number.isFinite(delivery.reward) ? delivery.reward : order.reward
        delivery.reward = payout; state.gameState.credits = (Number.isFinite(state.gameState.credits) ? state.gameState.credits : 0) + payout
        state.gameState.score += Math.round(payout * (1 + delivery.risk)); state.gameState.rating = Math.min(100, state.gameState.rating + 2)
        state.events.unshift({ id: `evt-ok-${delivery.id}`, time: delivery.arriveAt, tone: 'success', title: 'Заказ оплачен', detail: `${order.title} принят станцией. На баланс зачислено +${payout} LCR.` })
      }
    }
    if (state.gameState.time >= delivery.returnAt && delivery.status !== 'completed') {
      delivery.status = 'completed'; rover.battery = Math.max(0, rover.battery - delivery.energyCost)
      rover.status = rover.condition < 55 ? 'damaged' : 'ready'
      state.events.unshift({ id: `evt-return-${delivery.id}`, time: delivery.returnAt, tone: rover.status === 'ready' ? 'info' : 'warning', title: 'Ровер вернулся', detail: `${rover.name}: батарея ${Math.round(rover.battery)}%, состояние ${Math.round(rover.condition)}%.` })
    }
  }
  const previousSol = Math.floor(previous / SOL_MINUTES)
  const currentSol = Math.floor(state.gameState.time / SOL_MINUTES)
  for (let sol = previousSol + 1; sol <= Math.min(currentSol, 6) && state.gameState.settings.dynamicOrders; sol += 1) {
    const count = 2 + Math.floor(seededRandom(state.gameState.seed + sol * 313)() * 2)
    state = appendGeneratedOrders(state, sol * SOL_MINUTES, count)
    state.events.unshift({ id: `evt-sol-${sol}`, time: sol * SOL_MINUTES, tone: 'info', title: `Началась смена ${sol + 1}`, detail: 'Диспетчерская сводка обновлена, новые заявки добавлены.' })
  }
  for (const order of state.orders) {
    const leftBehind = order.status === 'available' && (order.sector ?? 0) < currentSol
    if (order.status === 'available' && (order.deadline <= state.gameState.time || leftBehind)) {
      const penalty = leftBehind ? 1 : Math.round(5 * difficultyModifiers[state.gameState.settings.difficulty].penalty)
      order.status = 'expired'; state.gameState.rating = Math.max(0, state.gameState.rating - penalty)
      state.events.unshift({ id: `evt-exp-${order.id}`, time: leftBehind ? currentSol * SOL_MINUTES : order.deadline, tone: 'warning', title: leftBehind ? 'Сектор покинут' : 'Заказ просрочен', detail: `${order.title}: рейтинг базы снижен на ${penalty}.` })
    }
  }
  if (state.gameState.time >= EXPEDITION_END || state.gameState.rating <= 25) state.gameState.ended = true
  return state
}

export function getRoute(order: Order, seed = 731942) { return getSectorRoute(order.stationId, order.sector ?? 0, seed) }
