import type { GameSnapshot, Rover, RoverCatalogItem, RoverUpgrades, UpgradeType } from './types'

export const emptyUpgrades = (): RoverUpgrades => ({ engine: 0, battery: 0, cargo: 0, armor: 0 })

export const roverCatalog: RoverCatalogItem[] = [
  { id: 'swift-x4', name: 'Стриж', model: 'SCT-X4', kind: 'scout', price: 1250, capacity: 52, speed: 19, energyRate: .69, description: 'Манёвренный курьер нового поколения.', trait: 'Самый быстрый на коротких маршрутах' },
  { id: 'nomad-r7', name: 'Номад', model: 'PTH-R7', kind: 'pathfinder', price: 1850, capacity: 108, speed: 14, energyRate: .74, description: 'Автономная платформа для сложного рельефа.', trait: 'Снижение риска в кратерах и тени' },
  { id: 'mammoth-6', name: 'Мамонт', model: 'HLR-M6', kind: 'hauler', price: 2350, capacity: 220, speed: 8.5, energyRate: .9, description: 'Тяжёлый промышленный транспортёр.', trait: 'Рекордная грузоподъёмность 220 кг' },
]

export const upgradeDefinitions: Record<UpgradeType, { title: string; short: string; description: string; baseCost: number }> = {
  engine: { title: 'Привод', short: 'SPD', description: '+1,5 км/ч к скорости', baseCost: 340 },
  battery: { title: 'Энергосистема', short: 'NRG', description: '−7% расхода энергии', baseCost: 390 },
  cargo: { title: 'Грузовой модуль', short: 'CRG', description: '+15 кг грузоподъёмности', baseCost: 430 },
  armor: { title: 'Защита корпуса', short: 'ARM', description: '−12% риска происшествия', baseCost: 470 },
}

export const MAX_UPGRADE_LEVEL = 3
export function upgradeCost(type: UpgradeType, currentLevel: number) { return Math.round(upgradeDefinitions[type].baseCost * (1 + currentLevel * .65)) }

export function normalizeRover(rover: Rover): Rover { return { ...rover, model: rover.model ?? 'LEGACY', upgrades: { ...emptyUpgrades(), ...(rover.upgrades ?? {}) } } }

export function buyRover(input: GameSnapshot, catalogId: string): { game: GameSnapshot; ok: boolean; message: string; roverId?: string } {
  const item = roverCatalog.find(candidate => candidate.id === catalogId)
  if (!item) return { game: input, ok: false, message: 'Модель не найдена в каталоге' }
  if (input.rovers.length >= 6) return { game: input, ok: false, message: 'Ангар заполнен: максимум 6 машин' }
  if (input.gameState.credits < item.price) return { game: input, ok: false, message: `Не хватает ${item.price - input.gameState.credits} LCR` }
  const game = structuredClone(input)
  const sequence = game.rovers.filter(r => r.model === item.model).length + 1
  const rover: Rover = { id: `rv-${item.id}-${game.gameState.seed}-${game.rovers.length}`, name: sequence === 1 ? item.name : `${item.name}-${sequence}`, model: item.model, kind: item.kind, battery: 100, capacity: item.capacity, speed: item.speed, energyRate: item.energyRate, status: 'ready', condition: 100, upgrades: emptyUpgrades() }
  game.rovers.push(rover); game.gameState.credits -= item.price
  game.events.unshift({ id: `evt-buy-${rover.id}`, time: game.gameState.time, tone: 'success', title: 'Флот пополнен', detail: `${item.model} «${rover.name}» принят в ангар. −${item.price} LCR.` })
  return { game, ok: true, message: `${rover.name} готов к рейсам`, roverId: rover.id }
}

export function upgradeRover(input: GameSnapshot, roverId: string, type: UpgradeType): { game: GameSnapshot; ok: boolean; message: string } {
  const source = input.rovers.find(r => r.id === roverId)
  if (!source) return { game: input, ok: false, message: 'Ровер не найден' }
  if (source.status !== 'ready') return { game: input, ok: false, message: 'Прокачка доступна только для готового ровера' }
  const level = source.upgrades[type]
  if (level >= MAX_UPGRADE_LEVEL) return { game: input, ok: false, message: 'Достигнут максимальный уровень' }
  const cost = upgradeCost(type, level)
  if (input.gameState.credits < cost) return { game: input, ok: false, message: `Не хватает ${cost - input.gameState.credits} LCR` }
  const game = structuredClone(input); const rover = game.rovers.find(r => r.id === roverId)!
  rover.upgrades[type] += 1; game.gameState.credits -= cost
  if (type === 'engine') rover.speed = Math.round((rover.speed + 1.5) * 10) / 10
  if (type === 'battery') { rover.energyRate = Math.round(rover.energyRate * .93 * 1000) / 1000; rover.battery = Math.min(100, rover.battery + 12) }
  if (type === 'cargo') rover.capacity += 15
  const definition = upgradeDefinitions[type]
  game.events.unshift({ id: `evt-upgrade-${rover.id}-${type}-${rover.upgrades[type]}`, time: game.gameState.time, tone: 'success', title: `${definition.title}: уровень ${rover.upgrades[type]}`, detail: `${rover.name} модернизирован. −${cost} LCR.` })
  return { game, ok: true, message: `${definition.title} улучшен до уровня ${rover.upgrades[type]}` }
}
