// Helpers for sending a supplier order by WhatsApp or e-mail.
// Both just open WhatsApp / the mail app with the order already written. The person presses send there.

// Digits for wa.me with the Nepal country code (977) added when it is missing.
//   9841234567 -> 9779841234567     +977 984-123-4567 -> 9779841234567
//   01-4123456 -> 97714123456       00977...          -> 977...
export function normalizePhoneNP(raw) {
  let d = String(raw || "").replace(/\D/g, "")
  if (!d) return ""
  if (d.startsWith("00")) return d.slice(2)
  if (d.startsWith("977") && d.length >= 12) return d
  if (d.length === 10 && d.startsWith("9")) return "977" + d
  if (d.startsWith("0")) return "977" + d.slice(1)
  return d
}

const trimNum = (n) => {
  const v = Number(n)
  return Number.isFinite(v) ? String(Math.round(v * 1000) / 1000) : String(n ?? "")
}

export function buildOrderText({ storeName, supplierName, items, note }) {
  const lines = []
  lines.push(`Order from ${storeName || "our shop"}`)
  if (supplierName) lines.push(`To: ${supplierName}`)
  lines.push(`Date: ${new Date().toLocaleDateString("en-CA")}`)       // local date, not UTC
  lines.push("")
  items.forEach((it, i) => {
    const qty = `${trimNum(it.quantity)}${it.unit ? " " + it.unit : ""}`
    lines.push(`${i + 1}. ${it.item_name} - ${qty}${it.note ? ` (${it.note})` : ""}`)
  })
  if (note && note.trim()) {
    lines.push("")
    lines.push(note.trim())
  }
  lines.push("")
  lines.push("Thank you.")
  return lines.join("\n")
}

export const whatsappUrl = (number, text) =>
  `https://wa.me/${normalizePhoneNP(number)}?text=${encodeURIComponent(text)}`

// Opens a Gmail "compose" window in the browser with everything filled in (no desktop mail program needed).
export const gmailComposeUrl = (email, subject, text) =>
  `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(String(email).trim())}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`

// Fallback for people who use a desktop mail program instead.
export const mailtoUrl = (email, subject, text) =>
  `mailto:${String(email).trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text.replace(/\n/g, "\r\n"))}`
