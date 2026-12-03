/**
 * Party statement (customer / supplier): row building, PDF and Excel export.
 *
 * The ledger events come from the Customers / Suppliers pages:
 *   { kind, label, date, sortKey, total, effect, remarks, entryType, id }
 * `effect` is how much the event moved the party's balance (+ = they owe more).
 * A statement row splits that into a Debit and a Credit column.
 */
import { formatAD, formatBSShort } from "./dateHelpers"

const RED    = [220, 38, 38]
const GREEN  = [22, 163, 74]
const INK    = [15, 23, 42]
const MUTED  = [100, 116, 139]
const LINE   = [226, 232, 240]
const GRID   = [0, 0, 0]

export const money = (n) =>
  "Rs. " + Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100
const day = (d) => String(d || "").slice(0, 10)

function debitCredit(ev) {
  const total = Number(ev.total) || 0
  const effect = Number(ev.effect) || 0
  switch (ev.kind) {
    case "invoice":
    case "purchase":
      // The bill is a debit; whatever was paid at the counter is a credit on the same row
      return { debit: total, credit: Math.max(0, round2(total - effect)) }
    case "payment":
    case "payment_out":
      return { debit: 0, credit: total }
    case "sales_return":
    case "purchase_return":
      return { debit: 0, credit: Math.max(0, -effect) }
    case "adjustment":
      return ev.entryType === "debit" ? { debit: total, credit: 0 } : { debit: 0, credit: total }
    default:
      return effect >= 0 ? { debit: effect, credit: 0 } : { debit: 0, credit: -effect }
  }
}

/**
 * @param events  ledger events (any order)
 * @param range   { from, to } as "YYYY-MM-DD" ("" = open ended)
 * @param itemsByDoc  { [eventId]: [{ name, qty, rate, amount }] } (optional)
 */
export function buildStatement(events, { from = "", to = "" } = {}, itemsByDoc = {}) {
  const sorted = [...events].sort((a, b) => String(a.sortKey).localeCompare(String(b.sortKey)))

  let opening = 0
  const rows = []
  let running = 0
  for (const ev of sorted) {
    const d = day(ev.date)
    const { debit, credit } = debitCredit(ev)
    if (from && d < from) { opening = round2(opening + debit - credit); continue }
    if (to && d > to) continue
    rows.push({ ev, date: d, debit, credit, items: itemsByDoc[ev.id] || [] })
  }
  running = opening
  let totalDebit = 0, totalCredit = 0
  for (const r of rows) {
    running = round2(running + r.debit - r.credit)
    r.balance = running
    totalDebit = round2(totalDebit + r.debit)
    totalCredit = round2(totalCredit + r.credit)
  }
  return { rows, opening, totalDebit, totalCredit, closing: running }
}

function periodText(range, calType) {
  const f = (d) => (calType === "BS" ? formatBSShort(d) : formatAD(d))
  if (!range.from && !range.to) return "All dates"
  return `${range.from ? f(range.from) : "Start"}  to  ${range.to ? f(range.to) : "Today"}`
}

function dateCols(iso, calType) {
  const bs = iso ? formatBSShort(iso) : ""
  const ad = iso ? formatAD(iso) : ""
  return calType === "BS" ? [bs, ad] : [ad, bs]
}

function closingInfo(closing, partyType) {
  if (closing > 0.005) return { label: partyType === "customer" ? "Amount Due (To Receive)" : "Amount Due (To Pay)", color: RED }
  if (closing < -0.005) return { label: partyType === "customer" ? "Advance Received" : "Advance Paid", color: GREEN }
  return { label: "Balance", color: GREEN }
}

function fileName(party, range, ext) {
  const safe = String(party.name || "party").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "")
  const span = range.from || range.to ? `_${range.from || "start"}_to_${range.to || "today"}` : ""
  return `Party-Statement-${safe}${span}.${ext}`
}

/* ───────────────────────────── PDF ───────────────────────────── */

export async function downloadStatementPdf({ store, party, partyType, range, calType, withItems, statement }) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")])
  const doc = new jsPDF({ unit: "mm", format: "a4" })
  const PW = doc.internal.pageSize.getWidth()
  const PH = doc.internal.pageSize.getHeight()
  const M = 10
  const { rows, opening, totalDebit, totalCredit, closing } = statement

  // ── Shop header
  doc.setFont("helvetica", "bold").setFontSize(17).setTextColor(...INK)
  doc.text(store?.name || "Shop", M, 16)
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTED)
  const shopLine = [store?.phone, store?.address, store?.pan_number && `PAN: ${store.pan_number}`].filter(Boolean).join("   |   ")
  if (shopLine) doc.text(shopLine, M, 21.5)
  doc.setDrawColor(...LINE).setLineWidth(0.4).line(M, 25, PW - M, 25)

  // ── Party + period
  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(...MUTED)
  doc.text("PARTY STATEMENT", M, 32)
  doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(...INK)
  doc.text(doc.splitTextToSize(party.name || "", 110)[0], M, 38.5)
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTED)
  const partyLine = [party.phone, party.address, party.pan_number && `PAN: ${party.pan_number}`].filter(Boolean).join("   |   ")
  if (partyLine) doc.text(doc.splitTextToSize(partyLine, 120)[0], M, 43.5)

  doc.setFont("helvetica", "bold").setFontSize(9).setTextColor(...MUTED)
  doc.text("PERIOD", PW - M, 32, { align: "right" })
  doc.setFont("helvetica", "bold").setFontSize(10).setTextColor(...INK)
  doc.text(periodText(range, calType), PW - M, 38.5, { align: "right" })
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(...MUTED)
  doc.text(`${rows.length} transaction${rows.length === 1 ? "" : "s"}`, PW - M, 43.5, { align: "right" })

  // ── Summary boxes
  const cl = closingInfo(closing, partyType)
  const boxes = [
    { label: "Opening Balance", value: money(opening), color: INK },
    { label: "Total Debit", value: money(totalDebit), color: INK },
    { label: "Total Credit (Received)", value: money(totalCredit), color: GREEN },
    { label: cl.label, value: money(Math.abs(closing)), color: cl.color },
  ]
  if (partyType === "supplier") boxes[2].label = "Total Credit (Paid)"
  const gap = 3
  const bw = (PW - M * 2 - gap * 3) / 4
  boxes.forEach((b, i) => {
    const x = M + i * (bw + gap)
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED)
    doc.text(b.label, x, 54.5)
    doc.setFont("helvetica", "bold").setFontSize(i === 3 ? 11.5 : 10.5).setTextColor(...b.color)
    doc.text(b.value, x, 61.5)
  })

  // ── Table
  const widths = { d1: 28, part: 58, debit: 34, credit: 34, bal: 36 }
  doc.setFont("helvetica", "normal").setFontSize(8.5)
  const wrap = (t, w) => doc.splitTextToSize(String(t), w - 4)

  const body = []
  if (Math.abs(opening) > 0.005) {
    body.push({
      d1: "", part: "Opening Balance", debit: "", credit: "",
      bal: money(Math.abs(opening)) + (opening < -0.005 ? " Cr" : ""), _meta: { kind: "opening", balance: opening, lines: [{ t: "Opening Balance", bold: true }] },
    })
  }
  for (const r of rows) {
    const [d1, d2] = dateCols(r.date, calType)
    const lines = [{ t: r.ev.label, bold: true }]
    if (r.ev.remarks) wrap(`Remarks: ${r.ev.remarks}`, widths.part).forEach((t) => lines.push({ t, muted: true }))
    if (withItems) {
      for (const it of r.items) {
        wrap(`${it.qty} x ${it.name} @ ${money(it.rate)} = ${money(it.amount)}`, widths.part).forEach((t) => lines.push({ t, muted: true, item: true }))
      }
    }
    body.push({
      d1: d1 + "\n" + d2,
      dateLines: [d1, d2],
      part: lines.map((l) => l.t).join("\n"),
      debit: r.debit > 0 ? money(r.debit) : "---",
      credit: r.credit > 0 ? money(r.credit) : "---",
      bal: money(Math.abs(r.balance)) + (r.balance < -0.005 ? " Cr" : ""),
      _meta: { kind: r.ev.kind, dateLines: [d1, d2], balance: r.balance, lines, hasDebit: r.debit > 0, hasCredit: r.credit > 0 },
    })
  }

  body.push({
    d1: "Total", part: "",
    debit: money(totalDebit), credit: money(totalCredit),
    bal: money(Math.abs(closing)) + (closing < -0.005 ? " Cr" : ""),
    _meta: { kind: "total", balance: closing, lines: [], hasDebit: true, hasCredit: true },
  })

  autoTable(doc, {
    startY: 71,
    rowPageBreak: "avoid",
    margin: { top: 14, left: M, right: M, bottom: 16 },
    columns: [
      { header: calType === "BS" ? "Date (BS / AD)" : "Date (AD / BS)", dataKey: "d1" },
      { header: "Particulars", dataKey: "part" },
      { header: "Debit", dataKey: "debit" },
      { header: "Credit", dataKey: "credit" },
      { header: "Balance", dataKey: "bal" },
    ],
    body,
    theme: "plain",
    styles: { font: "helvetica", fontSize: 8.5, textColor: INK, cellPadding: { top: 3, bottom: 3, left: 3, right: 3 }, valign: "middle", lineColor: GRID, lineWidth: { bottom: 0.15 } },
    headStyles: { fillColor: false, textColor: INK, fontStyle: "bold", fontSize: 8.5, lineWidth: { top: 0.4, bottom: 0.4 }, lineColor: GRID },
    columnStyles: {
      d1: { cellWidth: widths.d1 },
      part: { cellWidth: widths.part },
      debit: { cellWidth: widths.debit, halign: "right" },
      credit: { cellWidth: widths.credit, halign: "right" },
      bal: { cellWidth: widths.bal, halign: "right", fontStyle: "bold" },
    },
    didParseCell: (d) => {
      const key = d.column.dataKey
      const first = key === "d1", last = key === "bal"
      const side = (w) => ({ left: first ? w : 0, right: last ? w : 0 })
      if (d.section === "head") {
        if (["debit", "credit", "bal"].includes(key)) d.cell.styles.halign = "right"
        d.cell.styles.lineWidth = { top: 0.4, bottom: 0.4, ...side(0.4) }
        return
      }
      const m = d.row.raw?._meta
      if (!m) return
      d.cell.styles.lineWidth = { bottom: 0.15, ...side(0.4) }
      if (m.kind === "total") {
        d.cell.styles.lineWidth = { top: 0.4, bottom: 0.4, ...side(0.4) }
        d.cell.styles.fontStyle = "bold"
        d.cell.styles.fontSize = 8.5
        d.cell.styles.minCellHeight = 10
        if (key === "credit") d.cell.styles.textColor = GREEN
        return
      }
      if (d.column.dataKey === "debit" && !m.hasDebit) d.cell.styles.textColor = MUTED
      if (d.column.dataKey === "credit") {
        d.cell.styles.textColor = m.hasCredit ? GREEN : MUTED
        if (m.hasCredit) d.cell.styles.fontStyle = "bold"
      }
      if (d.column.dataKey === "part") {
        const h = m.lines.reduce((sum, l) => sum + (l.muted ? 3.5 : 4.2), 0)
        d.cell.styles.minCellHeight = Math.max(12.5, h + 6)
      }
      if (d.column.dataKey === "d1") d.cell.styles.minCellHeight = 12.5
    },
    // Particulars: autotable only measures it. Its text is cleared before drawing; draw the
    // document name bold and remarks / items muted.
    willDrawCell: (d) => {
      const k = d.column.dataKey
      if (d.section === "body" && (k === "part" || (k === "d1" && d.row.raw?._meta?.dateLines)) && d.row.raw?._meta) d.cell.text = []
    },
    didDrawCell: (d) => {
      if (d.section !== "body") return
      const m = d.row.raw?._meta
      if (!m) return
      if (d.column.dataKey === "d1" && m.dateLines) {
        // Both dates in one cell: the selected calendar first, the other one smaller below
        doc.setFont("helvetica", "normal").setFontSize(8.5).setTextColor(...INK)
        const top = d.cell.y + (d.cell.height - 7.7) / 2
        doc.text(m.dateLines[0], d.cell.x + 3, top, { baseline: "top" })
        doc.setFontSize(7.5).setTextColor(...MUTED)
        doc.text(m.dateLines[1], d.cell.x + 3, top + 4.2, { baseline: "top" })
        return
      }
      if (d.column.dataKey !== "part") return
      const x = d.cell.x + 3
      const block = m.lines.reduce((sum, l) => sum + (l.muted ? 3.5 : 4.2), 0)
      let y = d.cell.y + (d.cell.height - block) / 2
      for (const l of m.lines) {
        doc.setFont("helvetica", l.bold ? "bold" : "normal").setFontSize(l.muted ? 7.5 : 8.5)
        doc.setTextColor(...(l.muted ? MUTED : INK))
        doc.text(l.t, x, y, { baseline: "top" })
        y += l.muted ? 3.5 : 4.2
      }
    },
    didDrawPage: () => {
      doc.setDrawColor(...LINE).setLineWidth(0.2).line(M, PH - 12, PW - M, PH - 12)
    },
  })

  // ── Footer on every page
  const pages = doc.getNumberOfPages()
  const generated = `${formatBSShort(new Date())}  |  ${formatAD(new Date())}`
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p)
    doc.setFont("helvetica", "normal").setFontSize(8).setTextColor(...MUTED)
    doc.text(`Generated by ${store?.name || "RetailSense"} on ${generated}`, M, PH - 7)
    doc.text(`Page ${p} of ${pages}`, PW - M, PH - 7, { align: "right" })
  }

  doc.save(fileName(party, range, "pdf"))
}

/* ───────────────────────────── Excel ───────────────────────────── */

export async function downloadStatementExcel({ store, party, partyType, range, calType, withItems, statement }) {
  const { default: ExcelJS } = await import("exceljs")
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet("Party Statement", { views: [{ state: "frozen", ySplit: 9 }] })
  const { rows, opening, totalDebit, totalCredit, closing } = statement
  const argb = (c) => "FF" + c.map((v) => v.toString(16).padStart(2, "0")).join("").toUpperCase()
  const NUM = "#,##0.00"

  ws.columns = [
    { width: 26 }, { width: 36 }, { width: 38 }, { width: 16 }, { width: 16 }, { width: 18 },
  ]

  ws.addRow([store?.name || "Shop"]).font = { bold: true, size: 14 }
  ws.addRow([[store?.phone, store?.address, store?.pan_number && `PAN: ${store.pan_number}`].filter(Boolean).join("  |  ")]).font = { color: { argb: argb(MUTED) } }
  ws.addRow([`Party Statement - ${party.name}`]).font = { bold: true, size: 12 }
  ws.addRow([[party.phone, party.address, party.pan_number && `PAN: ${party.pan_number}`].filter(Boolean).join("  |  ")]).font = { color: { argb: argb(MUTED) } }
  ws.addRow([`Period: ${periodText(range, calType)}`])
  const cl = closingInfo(closing, partyType)
  ws.addRow([`Opening: ${money(opening)}   |   Total Debit: ${money(totalDebit)}   |   Total Credit: ${money(totalCredit)}   |   ${cl.label}: ${money(Math.abs(closing))}`]).font = { bold: true }
  ws.addRow([])
  ws.addRow([])

  const head = ws.addRow([
    calType === "BS" ? "Date (BS / AD)" : "Date (AD / BS)",
    "Particulars", "Remarks", "Debit", "Credit", "Balance",
  ])
  head.font = { bold: true }
  
  ;[4, 5, 6].forEach((i) => { head.getCell(i).alignment = { horizontal: "right" } })
  const tableStart = head.number

  if (Math.abs(opening) > 0.005) {
    const r = ws.addRow(["", "Opening Balance", "", null, null, opening])
    r.font = { bold: true }
    r.getCell(6).numFmt = NUM
  }
  for (const r of rows) {
    const [d1, d2] = dateCols(r.date, calType)
    const row = ws.addRow([`${d1}  |  ${d2}`, r.ev.label, r.ev.remarks || "", r.debit || null, r.credit || null, r.balance])
    ;[4, 5, 6].forEach((i) => { row.getCell(i).numFmt = NUM })
    if (r.credit > 0) row.getCell(5).font = { bold: true, color: { argb: argb(GREEN) } }
    if (withItems) {
      for (const it of r.items) {
        const ir = ws.addRow(["", `   ${it.qty} x ${it.name}`, `@ ${money(it.rate)}`, null, null, null])
        ir.font = { size: 9, color: { argb: argb(MUTED) } }
        ir.getCell(4).value = it.amount; ir.getCell(4).numFmt = NUM; ir.getCell(4).font = { size: 9, color: { argb: argb(MUTED) } }
      }
    }
  }

  const tot = ws.addRow(["Total", "", "", totalDebit, totalCredit, Math.abs(closing)])
  tot.font = { bold: true }
  ;[4, 5, 6].forEach((i) => { tot.getCell(i).numFmt = NUM })
  tot.getCell(5).font = { bold: true, color: { argb: argb(GREEN) } }
  
  // Black horizontal lines only: heavier above and below the header and above the total
  const thin = { style: "thin", color: { argb: "FF000000" } }
  const med = { style: "medium", color: { argb: "FF000000" } }
  for (let n = tableStart; n <= tot.number; n++) {
    for (let c = 1; c <= 6; c++) {
      ws.getRow(n).getCell(c).border = {
        top: n === tableStart || n === tot.number ? med : undefined,
        bottom: n === tableStart ? med : thin,
      }
    }
  }

  const buf = await wb.xlsx.writeBuffer()
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }))
  const a = document.createElement("a")
  a.href = url
  a.download = fileName(party, range, "xlsx")
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
