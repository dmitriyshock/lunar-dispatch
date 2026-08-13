import { routes, stations } from './data'
import type { Route, Station, Terrain } from './types'

export interface LunarSector { id: string; name: string; subtitle: string; moonX: number; moonY: number; accent: string }
export interface SectorLayout { sector: LunarSector; base: { x: number; y: number }; stations: Station[]; routes: Route[] }
export interface RoutePoint { x: number; y: number; angle: number }

export const lunarSectors: LunarSector[] = [
  { id: 'imbrium', name: 'Море Дождей', subtitle: 'Равнина Имбриум', moonX: 37, moonY: 31, accent: '#a8d5d5' },
  { id: 'procellarum', name: 'Океан Бурь', subtitle: 'Западный промышленный пояс', moonX: 22, moonY: 47, accent: '#83b9c8' },
  { id: 'copernicus', name: 'Коперник', subtitle: 'Кратерный исследовательский узел', moonX: 42, moonY: 48, accent: '#eab764' },
  { id: 'tranquility', name: 'Море Спокойствия', subtitle: 'Исторический восточный сектор', moonX: 68, moonY: 46, accent: '#b8ed72' },
  { id: 'serenity', name: 'Море Ясности', subtitle: 'Высокогорная сеть ретрансляции', moonX: 62, moonY: 28, accent: '#91c7b6' },
  { id: 'shackleton', name: 'Шеклтон', subtitle: 'Южный полярный рубеж', moonX: 51, moonY: 82, accent: '#9eb9d2' },
  { id: 'farside', name: 'Дальняя сторона', subtitle: 'Неизведанное нагорье', moonX: 82, moonY: 52, accent: '#d1a6e8' },
]

function random(seed: number) { let value = seed >>> 0; return () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296 } }

export function getSectorLayout(solIndex: number, seed: number): SectorLayout {
  const index = Math.max(0, Math.min(6, solIndex)); const sector = lunarSectors[index]; const rng = random(seed + index * 104729)
  const base = { x: 45 + rng() * 10, y: 45 + rng() * 10 }
  const terrainTypes: Terrain[] = ['plain', 'crater', 'shadow']
  const localStations = stations.filter(station => station.id !== 'base').map((station, stationIndex) => {
    const angle = (Math.PI * 2 * stationIndex / 7) + rng() * .48 + index * .17
    const radius = 27 + rng() * 14
    return { ...station, x: Math.max(8, Math.min(92, base.x + Math.cos(angle) * radius)), y: Math.max(9, Math.min(91, base.y + Math.sin(angle) * radius)), terrain: terrainTypes[(stationIndex + index + Math.floor(rng() * 3)) % 3] }
  })
  const localRoutes = localStations.map((station, stationIndex): Route => {
    const middleX = (base.x + station.x) / 2 + (rng() - .5) * 13; const middleY = (base.y + station.y) / 2 + (rng() - .5) * 13
    const terrain = station.terrain; const distance = Math.round(15 + Math.hypot(station.x - base.x, station.y - base.y) * .38 + rng() * 8)
    return { ...routes[stationIndex], id: `${sector.id}-${station.id}`, stationId: station.id, distance, terrain, danger: terrain === 'shadow' ? .32 + rng() * .13 : terrain === 'crater' ? .2 + rng() * .1 : .06 + rng() * .06, label: `${sector.name}: маршрут ${stationIndex + 1}`, controlX: middleX, controlY: middleY, path: `M${base.x} ${base.y} Q${middleX} ${middleY} ${station.x} ${station.y}` }
  })
  return { sector, base, stations: localStations, routes: localRoutes }
}

export function getSectorRoute(stationId: string, sectorIndex: number, seed: number) { return getSectorLayout(sectorIndex, seed).routes.find(route => route.stationId === stationId)! }

export function pointOnRoute(route: Route, start: { x: number; y: number }, end: { x: number; y: number }, progress: number, returning = false): RoutePoint {
  const t = Math.max(0, Math.min(1, progress)); const inverse = 1 - t
  const control = { x: route.controlX ?? (start.x + end.x) / 2, y: route.controlY ?? (start.y + end.y) / 2 }
  const x = inverse * inverse * start.x + 2 * inverse * t * control.x + t * t * end.x
  const y = inverse * inverse * start.y + 2 * inverse * t * control.y + t * t * end.y
  const dx = 2 * inverse * (control.x - start.x) + 2 * t * (end.x - control.x)
  const dy = 2 * inverse * (control.y - start.y) + 2 * t * (end.y - control.y)
  return { x, y, angle: Math.atan2(returning ? -dy : dy, returning ? -dx : dx) * 180 / Math.PI }
}
