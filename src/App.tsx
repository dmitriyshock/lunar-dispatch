import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, ArrowLeft, ArrowUpCircle, BatteryCharging, Box, CheckCircle2, ChevronRight, Clock3, Coins, Database, Download, Gauge, Globe2, MapPin, Menu as MenuIcon, Play, Radio, RefreshCw, RotateCcw, Route as RouteIcon, Settings, Shield, ShieldAlert, ShoppingCart, Sparkles, Upload, Wrench, XCircle, Zap } from 'lucide-react'
import { EXPEDITION_END, routes, roverKinds, SOL_MINUTES, stations, terrainNames } from './data'
import { loadGame, normalizeSnapshot, resetGame, saveGame } from './db'
import { buyRover, MAX_UPGRADE_LEVEL, roverCatalog, upgradeCost, upgradeDefinitions, upgradeRover } from './economy'
import { advanceGame, createDelivery, forecastDelivery, formatClock, formatDuration, getRoute } from './gameLogic'
import { getSectorLayout, lunarSectors, pointOnRoute } from './sectors'
import type { Difficulty, GameSettings, GameSnapshot, Order, Rover, UpgradeType } from './types'

const statusOrder = { available: 'доступен', in_transit: 'в пути', delivered: 'доставлен', expired: 'просрочен', failed: 'сорван' }
const statusRover = { ready: 'готов', delivery: 'доставка', returning: 'возврат', charging: 'зарядка', damaged: 'повреждён' }

function Metric({ label, value, detail, tone = '', gain = 0 }: { label: string; value: string; detail?: string; tone?: string; gain?: number }) {
  return <div className={`metric ${tone} ${gain ? 'credited' : ''}`}><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}{gain > 0 && <em className="credit-gain" aria-live="polite">+{gain} LCR</em>}</div>
}

function App() {
  const [game, setGame] = useState<GameSnapshot | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState('o1')
  const [selectedRoverId, setSelectedRoverId] = useState('rv-scout')
  const [activeTab, setActiveTab] = useState<'orders' | 'rovers' | 'hangar' | 'log'>('orders')
  const [saved, setSaved] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(true)
  const [menuView, setMenuView] = useState<'home' | 'settings'>('home')
  const [worldMapOpen, setWorldMapOpen] = useState(false)
  const [toast, setToast] = useState('')
  const [creditGain, setCreditGain] = useState(0)
  const importRef = useRef<HTMLInputElement>(null)
  const previousCredits = useRef<number | null>(null)
  const toastTimer = useRef<number | null>(null)
  const hasActiveDelivery = game?.deliveries.some(delivery => delivery.status === 'outbound' || delivery.status === 'returning' || delivery.status === 'failed') ?? false

  useEffect(() => { loadGame().then(setGame) }, [])
  useEffect(() => {
    if (!game) return
    const id = window.setTimeout(() => saveGame(game).then(() => { setSaved(true); window.setTimeout(() => setSaved(false), 900) }), 220)
    return () => window.clearTimeout(id)
  }, [game])
  useEffect(() => {
    if (!game || game.gameState.ended || !hasActiveDelivery) return
    const id = window.setInterval(() => setGame(current => current ? advanceGame(current, current.gameState.time + 18 * current.gameState.settings.simulationSpeed) : current), 1000)
    return () => window.clearInterval(id)
  }, [hasActiveDelivery, game?.gameState.ended, game?.gameState.settings.simulationSpeed])
  useEffect(() => {
    if (!game) return
    const sector = Math.min(6, Math.floor(game.gameState.time / SOL_MINUTES))
    const selected = game.orders.find(item => item.id === selectedOrderId)
    if (!selected || selected.status !== 'available' || (selected.sector ?? 0) !== sector) {
      const next = game.orders.find(item => item.status === 'available' && (item.sector ?? 0) === sector)
      if (next) setSelectedOrderId(next.id)
    }
  }, [game?.gameState.time, game?.orders.length])
  useEffect(() => {
    if (!game) return
    const previous = previousCredits.current; previousCredits.current = game.gameState.credits
    if (previous === null || game.gameState.credits <= previous) return
    const gain = game.gameState.credits - previous; setCreditGain(gain); flash(`Заказ оплачен: +${gain} LCR`)
    const pulse = window.setTimeout(() => setCreditGain(0), 1800)
    return () => window.clearTimeout(pulse)
  }, [game?.gameState.credits])

  const order = game?.orders.find(o => o.id === selectedOrderId) ?? null
  const rover = game?.rovers.find(r => r.id === selectedRoverId) ?? null
  const route = order ? getRoute(order, game?.gameState.seed) : null
  const station = order ? stations.find(s => s.id === order.stationId)! : null
  const forecast = game && order && rover && route ? forecastDelivery(order, rover, route, game.gameState.time, game.gameState.settings.difficulty) : null

  const activeDeliveries = game?.deliveries.filter(d => d.status !== 'completed') ?? []
  const stats = useMemo(() => {
    if (!game) return { success: 0, failed: 0, avgRisk: 0 }
    const resolved = game.deliveries.filter(d => d.outcomeApplied)
    return { success: game.orders.filter(o => o.status === 'delivered').length, failed: game.orders.filter(o => o.status === 'failed' || o.status === 'expired').length, avgRisk: resolved.length ? resolved.reduce((s, d) => s + d.risk, 0) / resolved.length : 0 }
  }, [game])

  if (!game) return <main className="boot"><div className="boot-mark"><Radio /><span>LD</span></div><p>Поднимаем канал диспетчерской…</p></main>
  const clock = formatClock(game.gameState.time)

  function flash(message: string) {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current)
    setToast(message); toastTimer.current = window.setTimeout(() => { setToast(''); toastTimer.current = null }, 2600)
  }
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
    if (mode === 'charge' && target.battery >= 100) { flash(`${target.name}: батарея уже заряжена`); return }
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
  function chargeAllRovers() {
    if (!game) return
    const targets = game.rovers.filter(unit => unit.battery < 100 && unit.status !== 'delivery' && unit.status !== 'returning')
    if (!targets.length) {
      const away = game.rovers.some(unit => unit.status === 'delivery' || unit.status === 'returning')
      flash(away ? 'Дождитесь возвращения транспорта на базу' : 'Весь транспорт уже заряжен'); return
    }
    setGame(previous => {
      if (!previous) return previous
      const next = advanceGame(previous, previous.gameState.time + 180)
      const targetIds = new Set(targets.map(unit => unit.id)); next.rovers.forEach(unit => { if (targetIds.has(unit.id)) unit.battery = 100 })
      next.events.unshift({ id: `evt-charge-all-${Date.now()}`, time: next.gameState.time, tone: 'success', title: 'Флот заряжен', detail: `${targets.length} ед. транспорта заряжено до 100%. Прошло 3 часа.` })
      return next
    })
    flash(`Заряжено машин: ${targets.length}`)
  }
  function purchaseRover(catalogId: string) {
    if (!game) return
    const result = buyRover(game, catalogId)
    setGame(result.game); flash(result.message)
    if (result.ok && result.roverId) setSelectedRoverId(result.roverId)
  }
  function applyUpgrade(type: UpgradeType) {
    if (!game) return
    const result = upgradeRover(game, selectedRoverId, type)
    setGame(result.game); flash(result.message)
  }
  async function newExpedition() { const fresh = await resetGame(undefined, game?.gameState.settings); setGame(fresh); setSelectedOrderId('o1'); setSelectedRoverId('rv-scout'); setResetOpen(false); setMenuOpen(false); flash('Новая экспедиция подготовлена') }
  function updateSettings(patch: Partial<GameSettings>) { setGame(current => current ? { ...current, gameState: { ...current.gameState, settings: { ...current.gameState.settings, ...patch } } } : current) }
  function exportSave() {
    const blob = new Blob([JSON.stringify(game, null, 2)], { type: 'application/json' }); const url = URL.createObjectURL(blob)
    const a = document.createElement('a'); a.href = url; a.download = `lunar-dispatch-sol-${clock.sol}.json`; a.click(); URL.revokeObjectURL(url)
  }
  async function importSave(file?: File) {
    if (!file) return
    try { const parsed = JSON.parse(await file.text()) as GameSnapshot; if (![1, 2].includes(Number(parsed.schemaVersion)) || !parsed.gameState || !parsed.orders) throw new Error(); setGame(normalizeSnapshot({ ...parsed, schemaVersion: 2 })); flash('Сохранение импортировано') }
    catch { flash('Файл не похож на сохранение Lunar Dispatch') }
  }

  const sectorIndex = Math.min(6, Math.floor(game.gameState.time / SOL_MINUTES)); const currentSector = lunarSectors[sectorIndex]
  return <main className={`app-shell ${game.gameState.settings.reducedMotion ? 'force-reduced-motion' : ''}`}>
    <div className="space-backdrop" aria-hidden="true"><i className="planet-glow" /><i className="lunar-horizon" /><i className="orbital-line" /></div>
    <header className="topbar">
      <div className="brand"><div className="brand-mark"><Radio size={18} /><span>LD</span></div><div><b>LUNAR DISPATCH</b><small>Сеть лунной логистики · SEL-00</small></div></div>
      <div className="mission-clock"><span>СОЛ <b>{String(clock.sol).padStart(2, '0')}</b> / 07</span><strong>{clock.text}</strong><div className="sol-progress"><i style={{ width: `${Math.min(100, (game.gameState.time / EXPEDITION_END) * 100)}%` }} /></div></div>
      <div className="top-metrics">
        <Metric label="Лунные кредиты" value={game.gameState.credits.toLocaleString('ru-RU')} detail="LCR" tone="currency" gain={creditGain} />
        <Metric label="Очки" value={game.gameState.score.toLocaleString('ru-RU')} />
        <Metric label="Рейтинг" value={`${game.gameState.rating}%`} tone={game.gameState.rating < 50 ? 'danger' : 'lime'} />
        <Metric label="На маршруте" value={String(activeDeliveries.length)} />
      </div>
      <div className="top-actions">
        <span className={`save-dot ${saved ? 'show' : ''}`}><Database size={13} /> сохранено</span>
        <button className="charge-all-btn" onClick={chargeAllRovers} title="Зарядить весь транспорт на базе"><BatteryCharging /><span>Зарядить все</span></button>
        <button className="icon-btn" onClick={exportSave} title="Экспортировать сохранение"><Download /></button>
        <button className="icon-btn" onClick={() => importRef.current?.click()} title="Импортировать сохранение"><Upload /></button>
        <input ref={importRef} hidden type="file" accept="application/json" onChange={e => importSave(e.target.files?.[0])} />
        <button className="icon-btn" onClick={() => setResetOpen(true)} title="Новая экспедиция"><RotateCcw /></button>
        <button className="icon-btn" onClick={() => { setMenuView('home'); setMenuOpen(true) }} title="Главное меню"><MenuIcon /></button>
      </div>
    </header>

    <section className="workspace">
      <aside className="left-rail panel">
        <div className="tabs" role="tablist">
          <button className={activeTab === 'orders' ? 'active' : ''} onClick={() => setActiveTab('orders')}>Заказы <em>{game.orders.filter(o => o.status === 'available').length}</em></button>
          <button className={activeTab === 'rovers' ? 'active' : ''} onClick={() => setActiveTab('rovers')}>Флот <em>{game.rovers.filter(r => r.status === 'ready').length}</em></button>
          <button className={activeTab === 'hangar' ? 'active' : ''} onClick={() => setActiveTab('hangar')}>Ангар</button>
          <button className={activeTab === 'log' ? 'active' : ''} onClick={() => setActiveTab('log')}>Журнал</button>
        </div>
        {activeTab === 'orders' && <div className="scroll-list" aria-label="Список заказов">
          <div className="section-heading"><span>Очередь станции</span><small>По сроку исполнения</small></div>
          {[...game.orders].sort((a,b) => Number(a.status !== 'available') - Number(b.status !== 'available') || a.deadline - b.deadline).map(item => {
            const st = stations.find(s => s.id === item.stationId)!
            const left = item.deadline - game.gameState.time
            return <button key={item.id} className={`order-card ${item.id === selectedOrderId ? 'selected' : ''} ${item.status !== 'available' ? 'resolved' : ''}`} onClick={() => setSelectedOrderId(item.id)}>
              <span className={`urgency ${item.urgency}`}>{item.urgency === 'critical' ? 'критический' : item.urgency === 'priority' ? 'приоритет' : 'стандарт'}</span>
              <strong>{item.title}</strong><small>{st.code} · {st.name}</small>
              <div className="order-meta"><span><Box />{item.weight} кг</span><span><Coins />{item.reward} LCR</span><span className={left < 240 ? 'hot' : ''}><Clock3 />{left > 0 ? formatDuration(left) : 'истёк'}</span></div>
              <div className="card-footer"><span className={`status-text ${item.status}`}>{statusOrder[item.status]}</span><ChevronRight /></div>
            </button>
          })}
        </div>}
        {activeTab === 'rovers' && <div className="scroll-list rover-list">
          <div className="section-heading"><span>Гараж SEL-00</span><small>{game.rovers.length} машин</small></div>
          {game.rovers.map(unit => <button key={unit.id} className={`rover-card ${unit.id === selectedRoverId ? 'selected' : ''}`} onClick={() => setSelectedRoverId(unit.id)}>
            <div className={`rover-avatar ${unit.kind}`}><RoverGlyph kind={unit.kind} /></div>
            <div className="rover-main"><span>{unit.model} · {roverKinds[unit.kind]} · {statusRover[unit.status]}</span><strong>{unit.name}</strong><div className="battery"><i style={{ width: `${unit.battery}%` }} /><small>{Math.round(unit.battery)}%</small></div><div className="rover-spec"><span>{unit.capacity} кг</span><span>{unit.speed} км/ч</span><span>мод. {Object.values(unit.upgrades).reduce((a,b) => a+b, 0)}</span></div></div>
            <div className="service-actions">
              <span role="button" tabIndex={0} title="Зарядить: 3 часа" onClick={e => { e.stopPropagation(); serviceRover(unit, 'charge') }}><BatteryCharging /></span>
              {unit.status === 'damaged' && <span role="button" tabIndex={0} title="Ремонт: 4 часа, 300 LCR" onClick={e => { e.stopPropagation(); serviceRover(unit, 'repair') }}><Wrench /></span>}
            </div>
          </button>)}
        </div>}
        {activeTab === 'hangar' && <HangarPanel game={game} selectedRover={rover} onSelect={setSelectedRoverId} onUpgrade={applyUpgrade} onBuy={purchaseRover} />}
        {activeTab === 'log' && <EventLog events={game.events} />}
      </aside>

      <section className="map-panel panel">
        <div className="map-head"><div><span className="eyebrow">СОЛ {sectorIndex + 1} · {currentSector.subtitle}</span><h1>{currentSector.name}</h1></div><div className="map-controls"><button onClick={() => setWorldMapOpen(true)}><Globe2 /> Вся Луна</button><button onClick={() => advance(60)}><Clock3 /> +1 час</button><button onClick={() => advance(SOL_MINUTES - (game.gameState.time % SOL_MINUTES))}>Следующая смена</button></div></div>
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
            <div><span><Coins />Награда</span><strong>{forecast.expectedReward}</strong><small>LCR</small></div>
          </div>
          <div className="load-meter"><div><span>Загрузка отсека</span><b>{Math.round(forecast.payloadRatio * 100)}%</b></div><div className={forecast.payloadRatio > 1 ? 'over' : ''}><i style={{ width: `${Math.min(100, forecast.payloadRatio * 100)}%` }} /></div><small>{order.weight} из {rover.capacity} кг · вес снижает скорость и повышает расход</small></div>
          <div className={`launch-status ${forecast.canLaunch ? 'ok' : 'blocked'}`}>
            {forecast.canLaunch ? <CheckCircle2 /> : <XCircle />}
            <div><strong>{forecast.canLaunch ? 'Маршрут готов к запуску' : 'Запуск заблокирован'}</strong>{forecast.canLaunch ? <p>{forecast.notes[2]}. Безопасный резерв соблюдён.</p> : forecast.reasons.map(reason => <p key={reason}>{reason}</p>)}</div>
          </div>
          {game.gameState.settings.tooltips && <details className="calculation"><summary>Как рассчитан прогноз?</summary>{forecast.notes.map(note => <p key={note}>{note}</p>)}<p>Риск учитывает маршрут, груз, тип ровера и рельеф.</p></details>}
          <button className="launch-button" disabled={!forecast.canLaunch} onClick={launch}><Play />{forecast.canLaunch ? 'ЗАПУСТИТЬ ДОСТАВКУ' : 'ЗАПУСК НЕДОСТУПЕН'}</button>
          {!forecast.canLaunch && <button className="hint-button" onClick={() => { setSelectedOrderId('o1'); setSelectedRoverId('rv-scout') }}>Выбрать рекомендованную пару</button>}
        </> : <div className="empty"><MapPin /><p>Выберите заказ и ровер для расчёта маршрута.</p></div>}
      </aside>
    </section>

    {toast && <div className="toast"><Sparkles />{toast}</div>}
    {worldMapOpen && <MoonOverview currentSector={sectorIndex} onClose={() => setWorldMapOpen(false)} />}
    {menuOpen && <MainMenu game={game} view={menuView} onView={setMenuView} onContinue={() => setMenuOpen(false)} onNew={() => { setMenuOpen(false); setResetOpen(true) }} onSettings={updateSettings} />}
    {resetOpen && <div className="modal-backdrop" role="presentation"><div className="modal" role="dialog" aria-modal="true"><AlertTriangle /><h2>Начать новую экспедицию?</h2><p>Текущий прогресс, журнал и история доставок будут удалены из локального хранилища.</p><div><button onClick={() => setResetOpen(false)}>Отмена</button><button className="danger-button" onClick={newExpedition}>Сбросить и начать</button></div></div></div>}
    {game.gameState.ended && <FinalResults game={game} stats={stats} onRestart={newExpedition} />}
  </main>
}

function MainMenu({ game, view, onView, onContinue, onNew, onSettings }: { game: GameSnapshot; view: 'home' | 'settings'; onView: (view: 'home' | 'settings') => void; onContinue: () => void; onNew: () => void; onSettings: (patch: Partial<GameSettings>) => void }) {
  const clock = formatClock(game.gameState.time); const settings = game.gameState.settings
  return <div className="main-menu-overlay">
    <div className="menu-noise" />
    <section className="main-menu-card">
      <header className="menu-brand"><div className="brand-mark"><Radio /><span>LD</span></div><div><span>LUNAR</span><strong>DISPATCH</strong><small>Экспедиционная логистическая сеть</small></div></header>
      {view === 'home' ? <>
        <div className="menu-sector"><span>ТЕКУЩАЯ ЭКСПЕДИЦИЯ</span><strong>{lunarSectors[Math.min(6, clock.sol - 1)].name}</strong><small>Сол {clock.sol} · {clock.text} · флот {game.rovers.length} · {game.gameState.credits.toLocaleString('ru-RU')} LCR</small></div>
        <nav className="menu-actions" aria-label="Главное меню">
          <button className="menu-primary" onClick={onContinue}><Play /><span><strong>{game.gameState.time === 0 && game.deliveries.length === 0 ? 'Начать экспедицию' : 'Продолжить'}</strong><small>{game.gameState.time === 0 ? 'Открыть диспетчерскую первого сола' : 'Вернуться в диспетчерскую'}</small></span><ChevronRight /></button>
          <button onClick={onNew}><RefreshCw /><span><strong>Новая экспедиция</strong><small>Начать путь с первого сола</small></span><ChevronRight /></button>
          <button onClick={() => onView('settings')}><Settings /><span><strong>Настройки</strong><small>Сложность, темп и интерфейс</small></span><ChevronRight /></button>
        </nav>
        <footer><span>SEL NETWORK // ONLINE</span><span>СОХРАНЕНИЕ: INDEXEDDB</span></footer>
      </> : <div className="settings-screen">
        <button className="menu-back" onClick={() => onView('home')}><ArrowLeft /> Главное меню</button>
        <div className="settings-title"><span className="eyebrow">КОНФИГУРАЦИЯ МИССИИ</span><h2>Настройки экспедиции</h2><p>Изменения сохраняются автоматически и применяются сразу.</p></div>
        <div className="settings-group"><label>Сложность</label><div className="difficulty-grid">{([
          ['relaxed','Исследователь','−22% риск · +12% выплаты'],['standard','Диспетчер','Сбалансированные правила'],['veteran','Ветеран','+20% риск · усиленные штрафы']
        ] as [Difficulty,string,string][]).map(([value,title,detail]) => <button key={value} className={settings.difficulty === value ? 'selected' : ''} onClick={() => onSettings({ difficulty:value })}><ShieldAlert /><strong>{title}</strong><small>{detail}</small></button>)}</div></div>
        <div className="settings-group inline-setting"><div><label>Скорость симуляции</label><small>Темп движения игрового времени</small></div><div className="segment-control">{([1,2,4] as const).map(value => <button key={value} className={settings.simulationSpeed === value ? 'selected' : ''} onClick={() => onSettings({ simulationSpeed:value })}>×{value}</button>)}</div></div>
        <SettingToggle label="Динамические заказы" detail="Создавать 2–3 новые заявки в каждом секторе" checked={settings.dynamicOrders} onChange={value => onSettings({ dynamicOrders:value })} />
        <SettingToggle label="Уменьшить анимации" detail="Убрать движение маршрутов, пульсацию и переходы" checked={settings.reducedMotion} onChange={value => onSettings({ reducedMotion:value })} />
        <SettingToggle label="Расширенные подсказки" detail="Показывать объяснения расчётов и эффектов" checked={settings.tooltips} onChange={value => onSettings({ tooltips:value })} />
      </div>}
    </section>
    <aside className="menu-mission-stamp"><Globe2 /><span>ЛУННАЯ ЭКСПЕДИЦИЯ</span><strong>07 СОЛОВ · 07 СЕКТОРОВ</strong></aside>
  </div>
}

function SettingToggle({ label, detail, checked, onChange }: { label: string; detail: string; checked: boolean; onChange: (value: boolean) => void }) { return <label className="setting-toggle"><div><strong>{label}</strong><small>{detail}</small></div><input type="checkbox" checked={checked} onChange={event => onChange(event.target.checked)} /><i /></label> }

function MoonOverview({ currentSector, onClose }: { currentSector: number; onClose: () => void }) {
  const active = lunarSectors[currentSector]; const routePoints = lunarSectors.map(sector => `${sector.moonX},${sector.moonY}`).join(' ')
  return <div className="moon-overview-backdrop"><section className="moon-overview" role="dialog" aria-modal="true" aria-labelledby="moon-atlas-title">
    <header><div><span className="eyebrow">ОРБИТАЛЬНАЯ КАРТОГРАФИЯ · LRO / SEL-NET</span><h2 id="moon-atlas-title">Атлас лунной экспедиции</h2></div><button onClick={onClose} aria-label="Закрыть карту Луны"><XCircle /></button></header>
    <div className="atlas-status"><span><Radio /> ТЕКУЩАЯ ПОЗИЦИЯ</span><strong>{active.name}</strong><small>СОЛ {currentSector + 1} / 7 · {active.moonY.toFixed(1)}° N · {active.moonX.toFixed(1)}° E</small></div>
    <div className="moon-layout"><div className="moon-atlas-panel">
      <svg className="moon-atlas" viewBox="0 0 100 100" role="img" aria-label={`Карта Луны. Текущий сектор: ${active.name}`}>
        <defs>
          <radialGradient id="atlas-surface" cx="34%" cy="26%"><stop offset="0" stopColor="#c9d2cd"/><stop offset=".42" stopColor="#78847f"/><stop offset=".78" stopColor="#3c4745"/><stop offset="1" stopColor="#172020"/></radialGradient>
          <linearGradient id="atlas-terminator" x1="0" x2="1"><stop offset=".56" stopColor="#020606" stopOpacity="0"/><stop offset="1" stopColor="#020606" stopOpacity=".88"/></linearGradient>
          <clipPath id="lunar-disc"><circle cx="50" cy="50" r="45"/></clipPath>
          <filter id="atlas-glow"><feGaussianBlur stdDeviation="1.1" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
        </defs>
        <circle className="atlas-orbit orbit-a" cx="50" cy="50" r="48"/><circle className="atlas-orbit orbit-b" cx="50" cy="50" r="46.5"/>
        <g clipPath="url(#lunar-disc)">
          <rect width="100" height="100" fill="#202a29"/><circle cx="50" cy="50" r="45" fill="url(#atlas-surface)"/>
          <g className="lunar-maria"><path d="M15 31c8-13 18-18 29-16 7 1 8 8 4 14-4 7-2 11 3 17-7 5-15 4-22 1-10-4-16-8-14-16Z"/><path d="M48 32c5-11 17-15 27-8 8 6 8 15 2 22-7 8-19 7-26 2-5-4-7-9-3-16Z"/><path d="M26 55c9-5 22 0 24 10 2 9-6 18-17 17-13-2-18-20-7-27Z"/><path d="M54 55c9-6 23-2 27 8 4 11-5 23-17 22-9-1-18-9-17-18 0-5 2-9 7-12Z"/></g>
          <g className="atlas-grid"><path d="M5 50h90M8 36c24 7 60 7 84 0M8 64c24-7 60-7 84 0M50 5c-9 24-9 66 0 90M50 5c9 24 9 66 0 90M23 10c-7 26-7 54 0 80M77 10c7 26 7 54 0 80"/></g>
          <g className="atlas-craters"><circle cx="40" cy="47" r="5.8"/><circle cx="69" cy="31" r="4.2"/><circle cx="25" cy="68" r="5"/><circle cx="61" cy="72" r="3.6"/><circle cx="80" cy="55" r="2.5"/><circle cx="34" cy="24" r="2.2"/><circle cx="48" cy="84" r="2.7"/></g>
          <rect width="100" height="100" fill="url(#atlas-terminator)"/><polyline className="expedition-trail-shadow" points={routePoints}/><polyline className="expedition-trail" points={routePoints}/>
          {lunarSectors.map((sector,index) => <g key={sector.id} className={`atlas-sector ${index === currentSector ? 'current' : ''} ${index < currentSector ? 'visited' : ''}`} transform={`translate(${sector.moonX} ${sector.moonY})`}>
            {index === currentSector && <circle className="sector-scan" r="4.6"/>}<circle className="sector-node" r="2.1"/><text y=".8">{index + 1}</text>{index === currentSector && <g className="atlas-label"><rect x="3.5" y="-5" width="21" height="8" rx="1"/><text x="5" y="-1.7">ВЫ ЗДЕСЬ</text><text className="sector-name" x="5" y="1.2">{sector.name.toUpperCase()}</text></g>}
          </g>)}
        </g>
        <path className="atlas-limb" d="M50 5a45 45 0 1 0 0 90a45 45 0 1 0 0-90Z"/><text className="atlas-north" x="50" y="2.8">N · 000°</text><text className="atlas-scale" x="4" y="97">⊢──── 500 KM ────⊣</text>
      </svg>
      <div className="atlas-readout"><span><i className="live-dot"/> ОРБИТАЛЬНЫЕ ДАННЫЕ АКТУАЛЬНЫ</span><span>МАСШТАБ 1:8 400 000</span><span>БЛИЖНЯЯ СТОРОНА</span></div>
    </div><div className="sector-itinerary"><div className="itinerary-title"><span>МАРШРУТ МИССИИ</span><strong>{currentSector + 1} из 7 секторов</strong></div>{lunarSectors.map((sector,index) => <div key={sector.id} className={`${index === currentSector ? 'current' : ''} ${index < currentSector ? 'visited' : ''}`}><i>{index < currentSector ? <CheckCircle2 /> : index === currentSector ? <Radio /> : <MapPin />}</i><span>СОЛ {String(index+1).padStart(2,'0')}</span><strong>{sector.name}</strong><small>{sector.subtitle}</small></div>)}</div></div>
    <footer><RouteIcon /> На рассвете нового сола база перебрасывается в следующий регион; локальная сеть станций и все трассы строятся заново.</footer>
  </section></div>
}

function HangarPanel({ game, selectedRover, onSelect, onUpgrade, onBuy }: { game: GameSnapshot; selectedRover: Rover | null; onSelect: (id: string) => void; onUpgrade: (type: UpgradeType) => void; onBuy: (id: string) => void }) {
  return <div className="scroll-list hangar-list">
    <div className="wallet-banner"><div className="coin-orbit"><Coins /></div><div><small>БАЛАНС ЭКСПЕДИЦИИ</small><strong>{game.gameState.credits.toLocaleString('ru-RU')} <em>LCR</em></strong><span>Лунные кредиты начисляются за доставки</span></div></div>
    <div className="section-heading"><span>Модернизация</span><small>макс. уровень 3</small></div>
    {selectedRover && <div className="upgrade-console">
      <div className="upgrade-rover-head"><div className={`rover-avatar ${selectedRover.kind}`}><RoverGlyph kind={selectedRover.kind} /></div><div><small>{selectedRover.model} · {roverKinds[selectedRover.kind]}</small><strong>{selectedRover.name}</strong><span>{selectedRover.capacity} кг · {selectedRover.speed} км/ч · расход {selectedRover.energyRate}</span></div></div>
      <label className="rover-select-label">Машина<select value={selectedRover.id} onChange={event => onSelect(event.target.value)}>{game.rovers.map(unit => <option key={unit.id} value={unit.id}>{unit.name} · {unit.model}</option>)}</select></label>
      <div className="upgrade-list">{(Object.keys(upgradeDefinitions) as UpgradeType[]).map(type => {
        const definition = upgradeDefinitions[type]; const level = selectedRover.upgrades[type]; const cost = upgradeCost(type, level); const maxed = level >= MAX_UPGRADE_LEVEL
        const disabled = maxed || selectedRover.status !== 'ready' || game.gameState.credits < cost
        return <div className="upgrade-row" key={type}><div className="upgrade-code">{type === 'armor' ? <Shield /> : type === 'battery' ? <BatteryCharging /> : type === 'cargo' ? <Box /> : <Gauge />}<span>{definition.short}</span></div><div className="upgrade-info"><strong>{definition.title}</strong><small>{definition.description}</small><div className="level-pips" aria-label={`Уровень ${level} из ${MAX_UPGRADE_LEVEL}`}>{[1,2,3].map(value => <i key={value} className={value <= level ? 'filled' : ''} />)}</div></div><button disabled={disabled} onClick={() => onUpgrade(type)} title={selectedRover.status !== 'ready' ? 'Ровер должен находиться в состоянии «готов»' : undefined}>{maxed ? 'MAX' : <><ArrowUpCircle />{cost} LCR</>}</button></div>
      })}</div>
    </div>}
    <div className="section-heading"><span>Транспортный рынок</span><small>{game.rovers.length}/6 мест</small></div>
    <div className="market-list">{roverCatalog.map(item => {
      const affordable = game.gameState.credits >= item.price && game.rovers.length < 6
      return <article className={`market-card ${item.kind}`} key={item.id}><div className="market-visual"><img src={`./assets/rover-${item.kind}.jpg`} alt={`${item.model} «${item.name}»`} /><span>{item.model}</span></div><div className="market-copy"><small>{roverKinds[item.kind]}</small><strong>«{item.name}»</strong><p>{item.description}</p><div><span>{item.capacity} кг</span><span>{item.speed} км/ч</span><span>−{Math.round((1-item.energyRate)*100)}% NRG</span></div><em>{item.trait}</em></div><button disabled={!affordable} onClick={() => onBuy(item.id)}><ShoppingCart />{item.price.toLocaleString('ru-RU')} LCR</button></article>
    })}</div>
  </div>
}

function RoverGlyph({ kind }: { kind: Rover['kind'] }) { return <svg viewBox="0 0 64 40" aria-hidden="true"><path d={kind === 'hauler' ? 'M9 11h38l8 11v8H9z' : 'M13 12h31l8 10v8H10z'} /><path d="M21 5h17v8H21zM31 2h2v5" /><circle cx="18" cy="32" r="6" /><circle cx="46" cy="32" r="6" /></svg> }

function LunarMap({ game, selectedOrder, onSelectStation }: { game: GameSnapshot; selectedOrder: Order | null; onSelectStation: (id: string) => void }) {
  const sectorIndex = Math.min(6, Math.floor(game.gameState.time / SOL_MINUTES)); const layout = getSectorLayout(sectorIndex, game.gameState.seed)
  const selectedRoute = selectedOrder ? getRoute(selectedOrder, game.gameState.seed) : null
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
      <g className="routes">{layout.routes.map(route => <path key={route.id} d={route.path} className={`${selectedRoute?.id === route.id ? 'selected' : ''} ${route.terrain}`} />)}</g>
      {game.deliveries.filter(d => d.status !== 'completed' && (game.orders.find(o => o.id === d.orderId)?.sector ?? 0) === sectorIndex).map(d => {
        const order = game.orders.find(o => o.id === d.orderId); const dest = layout.stations.find(s => s.id === order?.stationId); const route = layout.routes.find(item => item.stationId === order?.stationId)
        if (!dest || !route) return null
        const outward = game.gameState.time < d.arriveAt
        const segment = outward ? (game.gameState.time - d.departAt) / (d.arriveAt - d.departAt) : 1 - ((game.gameState.time - d.arriveAt) / (d.returnAt - d.arriveAt))
        const p = Math.max(0, Math.min(1, segment)); const position = pointOnRoute(route, layout.base, dest, p, !outward)
        return <g key={d.id} className="moving-rover" transform={`translate(${position.x} ${position.y}) rotate(${position.angle})`}><circle r="2.4"/><path d="M-1.6-1h3.2v2h-3.2zM-1.2 1.5a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4zm2.4 0a.7.7 0 1 0 0-1.4.7.7 0 0 0 0 1.4z"/></g>
      })}
      <g className="base-node" transform={`translate(${layout.base.x} ${layout.base.y})`} filter="url(#glow)"><circle r="6"/><path d="M-4 2V-2l4-3 4 3v4zM-6 3h12"/><text y="10">SEL-{String(sectorIndex).padStart(2,'0')}</text></g>
      {layout.stations.map(st => {
        const hasOrder = game.orders.some(o => o.stationId === st.id && o.status === 'available'); const selected = selectedOrder?.stationId === st.id
        return <g key={st.id} className={`station-node ${selected ? 'selected' : ''} ${hasOrder ? 'has-order' : ''}`} transform={`translate(${st.x} ${st.y})`} onClick={() => onSelectStation(st.id)} tabIndex={0} role="button" aria-label={`Станция ${st.name}`}>
          <circle className="ping" r="4.3"/><circle r="2.4"/><path d="M-1.4 1.2v-2.4h2.8v2.4M0-1.4v-1.8"/><text y="6.6">{st.code}</text>
          {hasOrder && <g className="order-marker" transform="translate(3 -3)"><circle r="1.8"/><text y=".7">!</text></g>}
        </g>
      })}
      <text className="zone-label" x="66" y="39">{layout.sector.name.toUpperCase()}</text><text className="zone-label" x="4" y="39">СЕКТОР {sectorIndex + 1} / 7</text><text className="coord" x="2" y="98">{layout.sector.moonY.toFixed(1)}°N · {layout.sector.moonX.toFixed(1)}°E // GRID ACTIVE</text>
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
  return <div className="final-screen"><div className="final-card"><span className="eyebrow">ЭКСПЕДИЦИЯ ЗАВЕРШЕНА · 7 СОЛОВ</span><div className="rank-emblem"><Sparkles /><span>РАНГ</span><strong>{rank}</strong></div><h2>Смена передана следующему экипажу</h2><p>Архив миссии SEL-00 сформирован. Результаты сохранены локально.</p><div className="final-score"><small>ИТОГОВЫЙ СЧЁТ</small><strong>{game.gameState.score.toLocaleString('ru-RU')}</strong></div><div className="final-grid"><Metric label="Баланс" value={`${game.gameState.credits.toLocaleString('ru-RU')} LCR`} /><Metric label="Успешно" value={String(stats.success)} /><Metric label="Сорвано" value={String(stats.failed)} tone={stats.failed ? 'danger' : ''} /><Metric label="Средний риск" value={`${Math.round(stats.avgRisk*100)}%`} /><Metric label="Рейтинг базы" value={`${game.gameState.rating}%`} tone="lime" /><Metric label="Флот исправен" value={`${game.rovers.filter(r => r.condition >= 55).length}/${game.rovers.length}`} /></div><button className="launch-button" onClick={onRestart}><RefreshCw />НАЧАТЬ НОВУЮ ЭКСПЕДИЦИЮ</button></div></div>
}

export default App
