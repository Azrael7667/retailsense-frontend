import { useState, useRef, useEffect, useLayoutEffect } from "react"
import { createPortal } from "react-dom"
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react"
import { useCalendarStore } from "../../store/calendarStore"
import { adToBS, bsToAD, daysInBSMonth, formatAD, formatBS, BS_MONTHS } from "../../utils/dateHelpers"

const AD_MONTHS = ["January","February","March","April","May","June","July","August","September","October","November","December"]
const WEEKDAYS = ["Su","Mo","Tu","We","Th","Fr","Sa"]
const POP_W = 296
const POP_H = 372

// Local-time ISO (not toISOString, which shifts the day in Nepal's timezone)
function toISO(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`
}

function parseISO(s) {
  if (!s) return null
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number)
  if (!y || !m || !d) return null
  return new Date(y, m - 1, d)
}

// Month to show first: the selected date's month in the active calendar
function viewFor(date, cal) {
  const base = date || new Date()
  if (cal === "BS") {
    const bs = adToBS(base)
    if (bs) return { y: bs.year, m: bs.month }
  }
  return { y: base.getFullYear(), m: base.getMonth() + 1 }
}

// Build the grid cells for a month in the active calendar.
// Each cell: { date (JS Date, AD), main (number shown big), sub (small other-calendar label) }
function buildCells(view, cal) {
  const cells = []
  if (cal === "AD") {
    const first = new Date(view.y, view.m - 1, 1)
    const n = new Date(view.y, view.m, 0).getDate()
    for (let i = 0; i < first.getDay(); i++) cells.push(null)
    for (let d = 1; d <= n; d++) {
      const date = new Date(view.y, view.m - 1, d)
      const bs = adToBS(date)
      cells.push({ date, main: d, sub: bs ? (bs.day === 1 ? bs.monthNameShort : bs.day) : "" })
    }
  } else {
    const start = bsToAD(view.y, view.m, 1)
    if (!start) return cells
    const n = daysInBSMonth(view.y, view.m)
    for (let i = 0; i < start.getDay(); i++) cells.push(null)
    for (let d = 1; d <= n; d++) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + d - 1)
      cells.push({ date, main: d, sub: date.getDate() === 1 ? AD_MONTHS[date.getMonth()].slice(0, 3) : date.getDate() })
    }
  }
  return cells
}

/**
 * Drop-in replacement for a native date input.
 * value / onChange work in AD "YYYY-MM-DD", onChange gets { target: { value } }.
 * The picker follows the BS/AD toggle in the top bar, and the field always
 * shows the date in both calendars.
 */
export default function DateInput({ value, onChange, className = "", style, disabled, min, max, placeholder = "Select date" }) {
  const calendarType = useCalendarStore((s) => s.calendarType)
  const [open, setOpen] = useState(false)
  const [view, setView] = useState({ y: 2026, m: 1 })
  const [pos, setPos] = useState({ top: 0, left: 0 })
  const btnRef = useRef(null)
  const popRef = useRef(null)

  const selected = parseISO(value)
  const bs = selected ? formatBS(selected) : ""
  const ad = selected ? formatAD(selected) : ""
  const primary   = calendarType === "BS" ? bs : ad
  const secondary = calendarType === "BS" ? ad : bs

  function openPicker() {
    if (disabled) return
    setView(viewFor(selected, calendarType))
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return
    const r = btnRef.current.getBoundingClientRect()
    const below = window.innerHeight - r.bottom
    const top = below < POP_H + 8 && r.top > POP_H ? r.top - POP_H - 6 : r.bottom + 6
    const left = Math.max(8, Math.min(r.left, window.innerWidth - POP_W - 8))
    setPos({ top, left })
  }, [open])

  useEffect(() => {
    if (!open) return
    const onDown = (e) => {
      if (btnRef.current?.contains(e.target) || popRef.current?.contains(e.target)) return
      setOpen(false)
    }
    const onKey = (e) => { if (e.key === "Escape") setOpen(false) }
    const onScroll = (e) => { if (!popRef.current?.contains(e.target)) setOpen(false) }
    document.addEventListener("mousedown", onDown)
    document.addEventListener("keydown", onKey)
    window.addEventListener("scroll", onScroll, true)
    const onResize = () => setOpen(false)
    window.addEventListener("resize", onResize)
    return () => {
      document.removeEventListener("mousedown", onDown)
      document.removeEventListener("keydown", onKey)
      window.removeEventListener("scroll", onScroll, true)
      window.removeEventListener("resize", onResize)
    }
  }, [open])

  const emit = (v) => onChange && onChange({ target: { value: v } })
  const pick = (date) => { emit(toISO(date)); setOpen(false) }

  const outOfRange = (date) => {
    const iso = toISO(date)
    return (min && iso < min) || (max && iso > max)
  }

  function shift(delta) {
    setView((v) => {
      let m = v.m + delta, y = v.y
      if (m < 1)  { m = 12; y -= 1 }
      if (m > 12) { m = 1;  y += 1 }
      return { y, m }
    })
  }

  const cells = open ? buildCells(view, calendarType) : []
  const todayISO = toISO(new Date())
  const selISO = selected ? toISO(selected) : ""
  const monthNames = calendarType === "BS" ? BS_MONTHS : AD_MONTHS
  const yearBase = calendarType === "BS" ? 2083 : new Date().getFullYear()
  const years = []
  for (let y = Math.min(yearBase - 12, view.y); y <= Math.max(yearBase + 8, view.y); y++) years.push(y)

  const sel = "h-8 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 text-sm text-slate-800 dark:text-gray-100 px-1.5 focus:outline-none focus:border-lime-500"

  return (
    <>
      <div
        ref={btnRef}
        role="button"
        tabIndex={disabled ? -1 : 0}
        aria-haspopup="dialog"
        aria-disabled={disabled || undefined}
        onClick={() => (open ? setOpen(false) : openPicker())}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); openPicker() } }}
        style={style}
        className={`${className} flex items-center justify-between gap-2 text-left ${disabled ? "opacity-60 cursor-not-allowed" : "cursor-pointer"}`}
      >
        <span className="flex items-center gap-2 min-w-0">
          <CalendarDays size={15} className="text-slate-400 shrink-0" />
          <span className={`truncate ${primary ? "" : "text-slate-400"}`}>{primary || placeholder}</span>
        </span>
        {secondary && <span className="text-[11px] text-slate-400 whitespace-nowrap shrink-0">{secondary}</span>}
      </div>

      {open && createPortal(
        <div
          ref={popRef}
          style={{ position: "fixed", top: pos.top, left: pos.left, width: POP_W, zIndex: 9999 }}
          className="bg-white dark:bg-gray-900 border border-gray-100 dark:border-gray-800 rounded-xl shadow-xl p-3"
        >
          <div className="flex items-center justify-between gap-1 mb-2">
            <button type="button" onClick={() => shift(-1)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-gray-100 dark:hover:bg-gray-800">
              <ChevronLeft size={16} />
            </button>
            <div className="flex items-center gap-1">
              <select value={view.m} onChange={(e) => setView({ ...view, m: Number(e.target.value) })} className={sel}>
                {monthNames.map((n, i) => <option key={n} value={i + 1}>{n}</option>)}
              </select>
              <select value={view.y} onChange={(e) => setView({ ...view, y: Number(e.target.value) })} className={sel}>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </select>
            </div>
            <button type="button" onClick={() => shift(1)} className="w-8 h-8 flex items-center justify-center rounded-lg text-slate-500 hover:bg-gray-100 dark:hover:bg-gray-800">
              <ChevronRight size={16} />
            </button>
          </div>

          <p className="text-[11px] text-center text-slate-400 mb-1.5">
            {calendarType === "BS" ? "Bikram Sambat (small numbers = AD)" : "Gregorian (small numbers = BS)"}
          </p>

          <div className="grid grid-cols-7 gap-0.5 text-center">
            {WEEKDAYS.map((w) => (
              <div key={w} className="text-[11px] font-medium text-slate-400 py-1">{w}</div>
            ))}
            {cells.map((c, i) => {
              if (!c) return <div key={i} />
              const iso = toISO(c.date)
              const isSel = iso === selISO
              const isToday = iso === todayISO
              const off = outOfRange(c.date)
              return (
                <button
                  key={i}
                  type="button"
                  disabled={off}
                  onClick={() => pick(c.date)}
                  className={`h-10 rounded-lg flex flex-col items-center justify-center leading-none transition-colors ${
                    isSel
                      ? "bg-slate-900 text-white dark:bg-lime-300 dark:text-slate-900"
                      : isToday
                        ? "bg-lime-100 text-slate-900 dark:bg-gray-800 dark:text-lime-300 font-semibold"
                        : "text-slate-700 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-800"
                  } ${off ? "opacity-30 cursor-not-allowed" : ""}`}
                >
                  <span className="text-sm">{c.main}</span>
                  <span className={`text-[9px] mt-0.5 ${isSel ? "opacity-70" : "text-slate-400"}`}>{c.sub}</span>
                </button>
              )
            })}
          </div>

          <div className="flex items-center justify-between mt-2 pt-2 border-t border-gray-100 dark:border-gray-800 text-sm">
            <button type="button" onClick={() => { emit(""); setOpen(false) }} className="text-slate-500 hover:text-slate-700 dark:hover:text-gray-200">Clear</button>
            <button type="button" onClick={() => pick(new Date())} className="font-medium text-lime-700 dark:text-lime-300 hover:underline">Today</button>
          </div>
        </div>,
        document.body
      )}
    </>
  )
}
