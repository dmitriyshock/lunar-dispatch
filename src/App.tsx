import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, BatteryCharging, Box, CheckCircle2, ChevronRight, Clock3, Database, Download, Gauge, MapPin, Play, Radio, RefreshCw, RotateCcw, ShieldAlert, Sparkles, Upload, Wrench, XCircle, Zap } from 'lucide-react'
import { EXPEDITION_END, routes, roverKinds, SOL_MINUTES, stations, terrainNames } from './data'
import { db, loadGame, resetGame, saveGame } from './db'
import { advanceGame, createDelivery, forecastDelivery, formatClock, formatDuration, getRoute } from './gameLogic'
import type { GameSnapshot, Order, Rover } from './types'

const statusOrder = { available: 'доступен', in_transit: 'в пути', delivered: 'доставлен', expired: 'просрочен', failed: 'сорван' }
const statusRover = { ready: 'готов', delivery: 'доставка', returning: 'возврат', charging: 'зарядка', damaged: 'повреждён' }

function Metric({ label, value, detail, tone = '' }: { label: string; value: string; detail?: string; tone?: string }) {
  return <div className={`metric ${tone}`}><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>
}

function App() {
  const [game, setGame] = useState<GameSnapshot | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState('o1')
  const [selectedRoverId, setSelectedRoverId] = useState('rv-scout')
  const [activeTab, setActiveTab] = useState<'orders' | 'rovers' | 'log'>('orders')
  const [saved, setSaved] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [toast, setToast] = useState('')
  const importRef = useRef<HTMLInputElement>(null)

  useEffect(() => { loadGame().then(setGame) }, [])
  useEffect(() => {
    if (!game) return
    const id = window.setTimeout(() => saveGame(game).then(() => { setSaved(true); window.setTimeout(() => setSaved(false), 900) }), 220)
    return () => window.clearTimeout(id)
  }, [game])
  useEffect(() => {
    if (!game || game.gameState.ended || !game.deliveries.some(d => d.status === 'outbound' || d.status === 'returning' || d.status === 'failed')) return
    const id = window.setInterval(() => setGame(current => current ? advanceGame(current, current.gameState.time + 18) : current), 1000)
    return () => window.clearInterval(id)
  }, [game?.deliveries.length, game?.gameState.ended])

  const order = game?.orders.find(o => o.id === selectedOrderId) ?? null
  const rover = game?.rovers.find(r => r.id === selectedRoverId) ?? null
  const route = order ? getRoute(order) : null
  const station = order ? stations.find(s => s.id === order.stationId)! : null
  const forecast = game && order && rover && route ? forecastDelivery(order, rover, route, game.gameState.time) : null

  const activeDeliveries = game?.deliveries.filter(d => d.status !== 'completed') ?? []
  const stats = useMemo(() => {
    if (!game) return { success: 0, failed: 0, avgRisk: 0 }
    const resolved = game.deliveries.filter(d => d.outcomeApplied)
    return { success: game.orders.filter(o => o.status === 'delivered').length, failed: game.orders.filter(o => o.status === 'failed' || o.status === 'expired').length, avgRisk: resolved.length ? resolved.reduce((s, d) => s + d.risk, 0) / resolved.length : 0 }
  }, [game])

  if (!game) return <main className="boot"><div className="boot-mark"><Radio /><span>LD</span></div><p>Поднимаем канал диспетчерской…</p></main>
  const clock = formatClock(game.gameState.time)

  function flash(message: string) { setToast(message); window.setTimeout(() => setToast(''), 2600) }
  function launch() {
    if (!game || !order || !rover || !route || !forecast?.canLaunch) return
    const delivery = createDelivery(game, order, rover, route, forecast)
    setGame(prev => {
      if (!prev) return prev
      const next = structuredClone(prev)
      next.orders.find(o => o.id === order.id)!.status = 'in_transit'
      next.rovers.find(r => r.id === rover.id)!.status = 'delivery'
      next.deliveries.push(delivery)
      next.events.unshift({ id: `evt-launch-${delivery.id}`, time: prev.gameState.time, tone: 'info', title: `${rover.name} вышел на маршрут`, detail: `${order.title} → ${station?.name}. Возврат через ${formatDuration(forecast.duration)}.` })
      if (forecast.risk >= .25) next.events.unshift({ id: `evt-risk-${delivery.id}`, time: prev.gameState.time + 1, tone: 'warning', title: 'Опасный сектор впереди', detail: `Риск ${Math.round(forecast.risk * 100)}%: телеметрия переведена в усиленный режим.` })
      return next
    })
    flash('Маршрут принят. Ровер начал движение.')
  }
  function advance(minutes: number) { setGame(g => g ? advanceGame(g, g.gameState.time + minutes) : g) }
  function serviceRover(target: Rover, mode: 'charge' | 'repair') {
    if (target.status === 'delivery' || target.status === 'returning') return
    if (mode === 'repair' && (game?.gameState.credits ?? 0) < 300) { flash('Недостаточно кредитов для ремонта'); return }
    setGame(prev => {
      if (!prev) return prev
      let next = advanceGame(prev, prev.gameState.time + (mode === 'charge' ? 180 : 240))
      const unit = next.rovers.find(r => r.id === target.id)!
      if (mode === 'charge') unit.battery = Math.min(100, unit.battery + 48)
      else { unit.condition = 100; unit.status = 'ready'; next.gameState.credits -= 300 }
      next.events.unshift({ id: `evt-service-${Date.now()}`, time: next.gameState.time, tone: 'info', title: mode === 'charge' ? 'Зарядка завершена' : 'Ремонт завершён', detail: `${target.name} снова готов к работе.` })
      return next
    })
  }
  async function newExpedition() { const fresh = await resetGame(); setGame(fresh); setSelectedOrderId('o1'); setSelectedRoverId('rv-scout'); setResetOpen(false); flash('Новая экспедиция подготовлена') }
  function exportSave() {
    const blob = new Blob([JSON.stringify(game, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `lunar-dispatch-sol-${clock.sol}.json`; a.click(); URL.revokeObjectURL(url)
  }
  async function importSave(file?: File) {
    if (!file) return
    try { const parsed = JSON.parse(await file.text()) as GameSnapshot; if (parsed.schemaVersion !== 1 || !parsed.gameState || !parsed.orders) throw new Error(); setGame(parsed); flash('Сохранение импортировано') }
    catch { flash('Файл не похож на сохранение Lunar Dispatch') }
  }

  return <main className="app-shell">
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Radio size={18} /><span>LD</span></div><div><b>LUNAR DISPATCH</b><small>Сеть лунной логистики · SEL-00</small></div></div>
      <div className="mission-clock"><span>СОЛ <b>{String(clock.sol).padStart(2, '0')}</b> / 07</span><strong>{clock.text}</strong><div className="sol-progress"><i style={{ width: `${Math.min(100, (game.gameState.time / EXPEDITION_END) * 100)}%` }} /></div></div>
      <div className="top-metrics">
        <Metric label="Кредиты" value={game.gameState.credits.toLocaleString('ru-RU')} detail="CR" />
        <Metric label="Очки" value={game.gameState.score.toLocaleString('ru-RU')} />
        <Metric label="Рейтинг" value={`${game.gameState.rating}%`} tone={game.gameState.rating < 50 ? 'danger' : 'lime'} />
        <Metric label="На маршруте" value={String(activeDeliveries.length)} />
      </div>
      <div className="top-actions">
        <span className={`save-dot ${saved ? 'show' : ''}`}><Database size={13} /> сохранено</span>
        <button className="icon-btn" onClick={exportSave} title="Экспортировать сохранение"><Download /></button>
        <button className="icon-btn" onClick={() => importRef.current?.click()} title="Импортировать сохранение"><Upload /></button>
        <input ref={importRef} hidden type="file" accept="application/json" onChange={e => importSave(e.target.files?.[0])} />
        <button className="icon-btn" onClick={() => setResetOpen(true)} title="Новая экспедиция"><RotateCcw /></button>
      </div>
    </header>

    <section className="workspace">
      <aside className="left-rail panel">
        <div className="tabs" role="tablist">
          <button className={activeTab === 'orders' ? 'active' : ''} onClick={() => setActiveTab('orders')}>Заказы <em>{game.orders.filter(o => o.status === 'available').length}</em></button>
          <button className={activeTab === 'rovers' ? 'active' : ''} onClick={() => setActiveTab('rovers')}>Флот <em>{game.rovers.filter(r => r.status === 'ready').length}</em></button>
          <button className={activeTab === 'log' ? 'active' : ''} onClick={() => setActiveTab('log')}>Журнал</button>
        </div>
        {activeTab === 'orders' && <div className="scroll-list" aria-label="Список заказов">
          <div className="section-heading"><span>Очередь станции</span><small>По сроку исполнения</small></div>
          {[...game.orders].sort((a,b) => a.deadline - b.deadline).map(item => {
            const st = stations.find(s => s.id === item.stationId)!
            const left = item.deadline - game.gameState.time
            return <button key={item.id} className={`order-card ${item.id === selectedOrderId ? 'selected' : ''} ${item.status !== 'available' ? 'resolved' : ''}`} onClick={() => setSelectedOrderId(item.id)}>
              <span className={`urgency ${item.urgency}`}>{item.urgency === 'critical' ? 'критический' : item.urgency === 'priority' ? 'приоритет' : 'стандарт'}</span>
              <strong>{item.title}</strong><small>{st.code} · {st.name}</small>
              <div className="order-meta"><span><Box />{item.weight} кг</span><span><Zap />{item.reward} CR</span><span className={left < 240 ? 'hot' : ''}><Clock3 />{left > 0 ? formatDuration(left) : 'истёк'}</span></div>
              <div className="card-footer"><span className={`status-text ${item.status}`}>{statusOrder[item.status]}</span><ChevronRight /></div>
            </button>
          })}
        </div>}
        {activeTab === 'rovers' && <div className="scroll-list rover-list">
          <div className="section-heading"><span>Гараж SEL-00</span><small>3 активных модуля</small></div>
          {game.rovers.map(unit => <button key={unit.id} className={`rover-card ${unit.id === selectedRoverId ? 'selected' : ''}`} onClick={() => setSelectedRoverId(unit.id)}>
            <div className={`rover-avatar ${unit.kind}`}><RoverGlyph kind={unit.kind} /></div>
            <div className="rover-main"><span>{roverKinds[unit.kind]} · {statusRover[unit.status]}</span><strong>{unit.name}</strong><div className="battery"><i style={{ width: `${unit.battery}%` }} /><small>{Math.round(unit.battery)}%</small></div><div className="rover-spec"><span>{unit.capacity} кг</span><span>{unit.speed} км/ч</span><span>корпус {unit.condition}%</span></div></div>
            <div className="service-actions">
              <span role="button" tabIndex={0} title="Зарядить: 3 часа" onClick={e => { e.stopPropagation(); serviceRover(unit, 'charge') }}><BatteryCharging /></span>
              {unit.status === 'damaged' && <span role="button" tabIndex={0} title="Ремонт: 4 часа, 300 CR" onClick={e => { e.stopPropagation(); serviceRover(unit, 'repair') }}><Wrench /></span>}
            </div>
          </button>)}
        </div>}
        {activeTab === 'log' && <EventLog events={game.events} />}
      </aside>

      <section className="map-panel panel">
        <div className="map-head"><div><span className="eyebrow">ТАКТИЧЕСКАЯ СЕТКА · СЕКТОР SEL</span><h1>Карта маршрутов</h1></div><div className="map-controls"><button onClick={() => advance(60)}><Clock3 /> +1 час</button><button onClick={() => advance(SOL_MINUTES - (game.gameState.time % SOL_MINUTES))}>Следующая смена</button></div></div>
        <LunarMap game={game} selectedOrder={order} onSelectStation={stationId => { const candidate = game.orders.find(o => o.stationId === stationId && o.status === 'available') || game.orders.find(o => o.stationId === stationId); if (candidate) setSelectedOrderId(candidate.id) }} />
        <div className="legend"><span><i className="dot base" />База</span><span><i className="dot station" />Станция</span><span><i className="swatch plain" />Равнина</span><span><i className="swatch crater" />Кратеры</span><span><i className="swatch shadow" />Тень / камни</span><span><i className="route-key" />Активный маршрут</span></div>
        <div className="map-readout"><span><Radio /> КАНАЛ 03.71</span><span>ПАКЕТЫ: 100%</span><span>ЗАДЕРЖКА: 1.4 С</span><span className="online">● СЕТЬ СТАБИЛЬНА</span></div>
      </section>

      <aside className="planning panel">
        <div className="planning-head"><span className="eyebrow">ПОДГОТОВКА РЕЙСА</span><h2>Параметры запуска</h2></div>
        {order && rover && route && forecast ? <>
          <div className="assignment">
            <div><small>Груз</small><strong>{order.title}</strong><span>{station?.code} · {order.weight} кг</span></div><ChevronRight />
            <div><small>Экипаж</small><strong>{rover.name}</strong><span>{roverKinds[rover.kind]} · {Math.round(rover.battery)}%</span></div>
          </div>
          <div className="route-summary"><MapPin /><div><small>{route.label}</small><strong>{terrainNames[route.terrain]} · {route.distance} км</strong></div><span>×2</span></div>
          <div className="forecast-grid">
            <div><span><Gauge />Расход</span><strong>{Math.ceil(forecast.energyCost)}%</strong><small>резерв {Math.floor(rover.battery - forecast.energyCost)}%</small></div>
            <div><span><Clock3 />Время</span><strong>{formatDuration(forecast.duration)}</strong><small>прибытие {formatClock(forecast.arrivalAt).text}</small></div>
            <div><span><ShieldAlert />Риск</span><strong className={forecast.risk > .3 ? 'warn' : ''}>{Math.round(forecast.risk * 100)}%</strong><small>успех {Math.round(forecast.successChance * 100)}%</small></div>
            <div><span><Zap />Награда</span><strong>{forecast.expectedReward}</strong><small>кредитов</small></div>
          </div>
          <div className="load-meter"><div><span>Загрузка отсека</span><b>{Math.round(forecast.payloadRatio * 100)}%</b></div><div className={forecast.payloadRatio > 1 ? 'over' : ''}><i style={{ width: `${Math.min(100, forecast.payloadRatio * 100)}%` }} /></div><small>{order.weight} из {rover.capacity} кг · вес снижает скорость и повышает расход</small></div>
          <div className={`launch-status ${forecast.canLaunch ? 'ok' : 'blocked'}`}>
            {forecast.canLaunch ? <CheckCircle2 /> : <XCircle />}
            <div><strong>{forecast.canLaunch ? 'Маршрут готов к запуску' : 'Запуск заблокирован'}</strong>{forecast.canLaunch ? <p>{forecast.notes[2]}. Безопасный резерв соблюдён.</p> : forecast.reasons.map(reason => <p key={reason}>{reason}</p>)}</div>
          </div>
          <details className="calculation"><summary>Как рассчитан прогноз?</summary>{forecast.notes.map(note => <p key={note}>{note}</p>)}<p>Риск учитывает маршрут, груз, тип ровера и рельеф.</p></details>
          <button className="launch-button" disabled={!forecast.canLaunch} onClick={launch}><Play />{forecast.canLaunch ? 'ЗАПУСТИТЬ ДОСТАВКУ' : 'ЗАПУСК НЕДОСТУПЕН'}</button>
          {!forecast.canLaunch && <button className="hint-button" onClick={() => { setSelectedOrderId('o1'); setSelectedRoverId('rv-scout') }}>Выбрать рекомендованную пару</button>}
        </> : <div className="empty"><MapPin /><p>Выберите заказ и ровер для расчёта маршрута.</p></div>}
      </aside>
    </section>

    {toast && <div className="toast"><Sparkles />{toast}</div>}
    {resetOpen && <div className="modal-backdrop" role="presentation"><div className="modal" role="dialog" aria-modal="true"><AlertTriangle /><h2>Начать новую экспедицию?</h2><p>Текущий прогресс, журнал и история доставок будут удалены из локального хранилища.</p><div><button onClick={() => setResetOpen(false)}>Отмена</button><button className="danger-button" onClick={newExpedition}>Сбросить и начать</button></div></div></div>}
    {game.gameState.ended && <FinalResults game={game} stats={stats} onRestart={newExpedition} />}
  </main>
}

function RoverGlyph({ kind }: { kind: Rover['kind'] }) { return <svg viewBox="0 0 64 40" aria-hidden="true"><path d={kind === 'hauler' ? 'M9 11h38l8 11v8H9z' : 'M13 12h31l8 10v8H10z'} /><path d="M21 5h17v8H21zM31 2h2v5" /><circle cx="18" cy="32" r="6" /><circle cx="46" cy="32" r="6" /></svg> }

function LunarMap({ game, selectedOrder, onSelectStation }: { game: GameSnapshot; selectedOrder: Order | null; onSelectStation: (id: string) => void }) {
  const selectedRoute = selectedOrder ? getRoute(selectedOrder) : null
  return <div className="map-wrap">
    <svg className="moon-map" viewBox="0 0 100 100" role="img" aria-label="Карта лунных станций и маршрутов">
      <defs>
        <radialGradient id="surface"><stop offset="0" stopColor="#343a35"/><stop offset="1" stopColor="#171b19"/></radialGradient>
        <filter id="glow"><feGaussianBlur stdDeviation="1.2" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        <pattern id="grid" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="#aab7ae" strokeOpacity=".045" strokeWidth=".12"/></pattern>
      </defs>
      <rect width="100" height="100" fill="url(#surface)"/><rect width="100" height="100" fill="url(#grid)"/>
      <g className="contours"><path d="M-3 33C20 19 35 28 49 18S77 5 105 16"/><path d="M-4 72C21 61 33 79 54 69S80 53 106 62"/><path d="M7 91C29 81 38 96 58 88S84 72 104 79"/></g>
      <g className="crater-zone"><ellipse cx="73" cy="26" rx="18" ry="14"/><ellipse cx="31" cy="76" rx="17" ry="13"/></g>
      <g className="craters"><ellipse cx="71" cy="26" rx="8" ry="5"/><ellipse cx="79" cy="18" rx="4" ry="3"/><ellipse cx="29" cy="77" rx="7" ry="4"/><ellipse cx="38" cy="70" rx="3" ry="2"/></g>
      <path className="shadow-zone" d="M0 39C13 35 18 42 29 52S25 70 8 75L0 76z"/><path className="shadow-zone second" d="M73 42c15-7 27 1 27 1v29c-13 4-20-2-25-10s-10-14-2-20z"/>
      <g className="rocks"><path d="M7 47l2-5 3 5zM14 62l3-6 3 6zM83 48l3-6 3 6zM91 63l2-5 3 5z"/></g>
      <g className="routes">{routes.map(route => <path key={route.id} d={route.path} className={`${selectedRoute?.id === route.id ? 'selected' : ''} ${route.terrain}`} />)}</g>
      {game.deliveries.filter(d => d.status !== 'completed').map(d => {
        const dest = stations.find(s => s.id === game.orders.find(o => o.id === d.orderId)?.stationId)!
        const outward = game.gameState.time < d.arriveAt
        const segment = outward ? (game.gameState.time - d.departAt) / (d.arriveAt - d.departAt) : 1 - ((game.gameState.time - d.arriveAt) / (d.returnAt - d.arriveAt))
        const p = Math.max(0, Math.min(1, segment)); const x = 49 + (dest.x - 49) * p; const y = 52 + (dest.y - 52) * p
        return <g key={d.id} className="moving-rover" transform={`translate(${x} ${y})`}><circle r="2.4"/><path d="M-1.6-1h3.2v2h-3.2zM-1.2 1.5a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4zm2.4 0a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4z"/></g>
      })}
      <g className="base-node" transform="translate(49 52)" filter="url(#glow)"><circle r="6"/><path d="M-4 2V-2l4-3 4 3v4zM-6 3h12"/><text y="10">SEL-00</text></g>
      {stations.filter(s => s.id !== 'base').map(st => {
        const hasOrder = game.orders.some(o => o.stationId === st.id && o.status === 'available'); const selected = selectedOrder?.stationId === st.id
        return <g key={st.id} className={`station-node ${selected ? 'selected' : ''} ${hasOrder ? 'has-order' : ''}`} transform={`translate(${st.x} ${st.y})`} onClick={() => onSelectStation(st.id)} tabIndex={0} role="button" aria-label={`Станция ${st.name}`}>
          <circle className="ping" r="4.3"/><circle r="2.4"/><path d="M-1.4 1.2v-2.4h2.8v2.4M0-1.4v-1.8"/><text y="6.6">{st.code}</text>
          {hasOrder && <g className="order-marker" transform="translate(3 -3)"><circle r="1.8"/><text y=".7">!</text></g>}
        </g>
      })}
      <text className="zone-label" x="66" y="39">КРАТЕРЫ КЕПЛЕРА</text><text className="zone-label" x="4" y="39">ПОЛЯРНАЯ ТЕНЬ</text><text className="coord" x="2" y="98">47.7°N · 23.4°E // ALT 1.2 KM</text>
    </svg>
    {activeCallout(game)}
  </div>
}

function activeCallout(game: GameSnapshot) {
  const d = game.deliveries.find(x => x.status === 'outbound' || x.status === 'returning' || x.status === 'failed')
  if (!d) return <div className="map-callout idle"><Radio /><div><strong>Флот на базе</strong><span>Выберите заказ и подготовьте маршрут</span></div></div>
  const rover = game.rovers.find(r => r.id === d.roverId)!; const order = game.orders.find(o => o.id === d.orderId)!
  const progress = game.gameState.time < d.arriveAt ? (game.gameState.time - d.departAt)/(d.arriveAt-d.departAt) : (game.gameState.time-d.arriveAt)/(d.returnAt-d.arriveAt)
  return <div className="map-callout"><div className="pulse-icon"><Radio /></div><div><small>{d.status === 'outbound' ? 'ДОСТАВКА В ПУТИ' : 'ВОЗВРАЩЕНИЕ НА БАЗУ'}</small><strong>{rover.name} · {order.title}</strong><span>Прогресс участка {Math.round(Math.max(0, Math.min(1, progress))*100)}%</span></div></div>
}

function EventLog({ events }: { events: GameSnapshot['events'] }) { return <div className="scroll-list log-list"><div className="section-heading"><span>Бортовой журнал</span><small>{events.length} событий</small></div>{events.map(e => <div key={e.id} className={`event ${e.tone}`}><i /> <div><span>{formatClock(e.time).text} · сол {formatClock(e.time).sol}</span><strong>{e.title}</strong><p>{e.detail}</p></div></div>)}</div> }

function FinalResults({ game, stats, onRestart }: { game: GameSnapshot; stats: { success: number; failed: number; avgRisk: number }; onRestart: () => void }) {
  const rank = game.gameState.rating >= 85 && game.gameState.score >= 2500 ? 'КОМАНДОР ОРБИТЫ' : game.gameState.rating >= 60 ? 'СТАРШИЙ ДИСПЕТЧЕР' : 'КУРСАНТ ЛОГИСТИКИ'
  return <div className="final-screen"><div className="final-card"><span className="eyebrow">ЭКСПЕДИЦИЯ ЗАВЕРШЕНА · 7 СОЛОВ</span><div className="rank-emblem"><Sparkles /><span>РАНГ</span><strong>{rank}</strong></div><h2>Смена передана следующему экипажу</h2><p>Архив миссии SEL-00 сформирован. Результаты сохранены локально.</p><div className="final-score"><small>ИТОГОВЫЙ СЧЁТ</small><strong>{game.gameState.score.toLocaleString('ru-RU')}</strong></div><div className="final-grid"><Metric label="Заработано" value={`${game.gameState.credits.toLocaleString('ru-RU')} CR`} /><Metric label="Успешно" value={String(stats.success)} /><Metric label="Сорвано" value={String(stats.failed)} tone={stats.failed ? 'danger' : ''} /><Metric label="Средний риск" value={`${Math.round(stats.avgRisk*100)}%`} /><Metric label="Рейтинг базы" value={`${game.gameState.rating}%`} tone="lime" /><Metric label="Флот исправен" value={`${game.rovers.filter(r => r.condition >= 55).length}/3`} /></div><button className="launch-button" onClick={onRestart}><RefreshCw />НАЧАТЬ НОВУЮ ЭКСПЕДИЦИЮ</button></div></div>
}

export default App
