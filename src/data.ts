import type { GameSettings, GameSnapshot, Order, Route, Rover, Station } from './types'

export const SOL_MINUTES = 24 * 60
export const EXPEDITION_END = 7 * SOL_MINUTES

export const stations: Station[] = [
  { id: 'base', name: 'База «Селена»', code: 'SEL-00', x: 49, y: 52, terrain: 'plain', description: 'Командный и логистический центр' },
  { id: 'a1', name: 'Артемида', code: 'ART-12', x: 20, y: 25, terrain: 'plain', description: 'Северный научный модуль' },
  { id: 'b2', name: 'Кеплер', code: 'KEP-07', x: 76, y: 20, terrain: 'crater', description: 'Сейсмическая станция' },
  { id: 'c3', name: 'Тихо', code: 'TYC-31', x: 84, y: 59, terrain: 'shadow', description: 'Глубинная буровая' },
  { id: 'd4', name: 'Лавуазье', code: 'LAV-16', x: 67, y: 83, terrain: 'plain', description: 'Лаборатория реголита' },
  { id: 'e5', name: 'Гагарин', code: 'GAG-04', x: 27, y: 78, terrain: 'crater', description: 'Ретранслятор дальней стороны' },
  { id: 'f6', name: 'Шеклтон', code: 'SHK-88', x: 9, y: 56, terrain: 'shadow', description: 'Полярная добывающая платформа' },
  { id: 'g7', name: 'Луна-9', code: 'LUN-09', x: 50, y: 11, terrain: 'plain', description: 'Исторический пост наблюдения' },
]

export const routes: Route[] = [
  { id: 'r-a1', stationId: 'a1', distance: 18, terrain: 'plain', danger: .07, label: 'Путь Моря Дождей', path: 'M49 52 C38 45 29 33 20 25' },
  { id: 'r-b2', stationId: 'b2', distance: 27, terrain: 'crater', danger: .23, label: 'Гряда Кеплера', path: 'M49 52 C58 41 68 31 76 20' },
  { id: 'r-c3', stationId: 'c3', distance: 31, terrain: 'shadow', danger: .35, label: 'Теневой коридор', path: 'M49 52 C64 48 74 52 84 59' },
  { id: 'r-d4', stationId: 'd4', distance: 22, terrain: 'plain', danger: .10, label: 'Южная дуга', path: 'M49 52 C53 68 61 77 67 83' },
  { id: 'r-e5', stationId: 'e5', distance: 25, terrain: 'crater', danger: .26, label: 'Кратерная цепь', path: 'M49 52 C44 65 35 72 27 78' },
  { id: 'r-f6', stationId: 'f6', distance: 34, terrain: 'shadow', danger: .41, label: 'Полярный разлом', path: 'M49 52 C35 47 22 49 9 56' },
  { id: 'r-g7', stationId: 'g7', distance: 21, terrain: 'plain', danger: .08, label: 'Северный меридиан', path: 'M49 52 C47 37 49 23 50 11' },
]

export const initialRovers: Rover[] = [
  { id: 'rv-scout', name: 'Искра', model: 'SCT-11', kind: 'scout', battery: 100, capacity: 45, speed: 17, energyRate: .72, status: 'ready', condition: 100, upgrades: { engine: 0, battery: 0, cargo: 0, armor: 0 } },
  { id: 'rv-hauler', name: 'Атлас', model: 'HLR-90', kind: 'hauler', battery: 100, capacity: 180, speed: 9, energyRate: .86, status: 'ready', condition: 100, upgrades: { engine: 0, battery: 0, cargo: 0, armor: 0 } },
  { id: 'rv-path', name: 'Следопыт', model: 'PTH-42', kind: 'pathfinder', battery: 100, capacity: 95, speed: 13, energyRate: .78, status: 'ready', condition: 100, upgrades: { engine: 0, battery: 0, cargo: 0, armor: 0 } },
]

export const initialOrders: Order[] = [
  { id: 'o1', title: 'Полевой рацион', cargo: 'Пайки экипажа · 24 комплекта', stationId: 'a1', weight: 32, reward: 420, deadline: 570, urgency: 'priority', risk: .06, status: 'available' },
  { id: 'o2', title: 'Сейсмодатчики', cargo: 'Калиброванные научные модули', stationId: 'b2', weight: 54, reward: 690, deadline: 800, urgency: 'standard', risk: .10, status: 'available' },
  { id: 'o3', title: 'Буровые штанги', cargo: 'Титановая сборка для скважины', stationId: 'c3', weight: 138, reward: 1380, deadline: 1100, urgency: 'critical', risk: .17, status: 'available' },
  { id: 'o4', title: 'Фильтры кислорода', cargo: 'Аварийный комплект жизнеобеспечения', stationId: 'd4', weight: 41, reward: 760, deadline: 430, urgency: 'critical', risk: .07, status: 'available' },
  { id: 'o5', title: 'Антенная секция', cargo: 'Складная мачта ретранслятора', stationId: 'e5', weight: 86, reward: 940, deadline: 1250, urgency: 'priority', risk: .13, status: 'available' },
  { id: 'o6', title: 'Тепловой контур', cargo: 'Контур обогрева добывающей линии', stationId: 'f6', weight: 112, reward: 1540, deadline: 1680, urgency: 'critical', risk: .22, status: 'available' },
  { id: 'o7', title: 'Архивные батареи', cargo: 'Элементы питания поста наблюдения', stationId: 'g7', weight: 27, reward: 390, deadline: 980, urgency: 'standard', risk: .05, status: 'available' },
  { id: 'o8', title: 'Герметик корпуса', cargo: 'Ремонтный полимер, 12 кассет', stationId: 'b2', weight: 68, reward: 820, deadline: 1510, urgency: 'priority', risk: .12, status: 'available' },
  { id: 'o9', title: 'Резерв воды', cargo: 'Экран-контейнер с питьевой водой', stationId: 'c3', weight: 156, reward: 1710, deadline: 2200, urgency: 'critical', risk: .19, status: 'available' },
  { id: 'o10', title: 'Спектрометр', cargo: 'Хрупкий оптический комплекс', stationId: 'e5', weight: 22, reward: 710, deadline: 1860, urgency: 'priority', risk: .14, status: 'available' },
]

export const defaultSettings: GameSettings = { difficulty: 'standard', simulationSpeed: 1, reducedMotion: false, dynamicOrders: true, tooltips: true }

export function createNewGame(seed = 731942, settings: GameSettings = defaultSettings): GameSnapshot {
  return {
    schemaVersion: 2,
    rovers: structuredClone(initialRovers),
    orders: structuredClone(initialOrders),
    deliveries: [],
    events: [{ id: 'evt-start', time: 0, tone: 'info', title: 'Экспедиция началась', detail: 'Смена 01 принята. Флот готов к назначению.' }],
    gameState: { time: 0, credits: 2400, score: 0, rating: 92, seed, orderSequence: 0, ended: false, sound: false, settings: structuredClone(settings) },
  }
}

export const terrainNames = { plain: 'Равнина', crater: 'Кратеры', shadow: 'Теневой сектор' }
export const roverKinds = { scout: 'Scout', hauler: 'Hauler', pathfinder: 'Pathfinder' }
