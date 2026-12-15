export function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

export function itemIds(site) {
  return site.items.map((item) => item.id);
}

export function findItem(site, id) {
  return site.items.find((item) => item.id === id) || null;
}

export function isDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(`${value}T12:00:00Z`));
}

export function validateQuote(site, args, reservations = []) {
  const item = findItem(site, args?.itemId);
  if (!item) return { ok: false, field: "itemId", reason: `Choose one of: ${itemIds(site).join(", ")}.` };
  if (!isDate(args?.date)) return { ok: false, field: "date", reason: "Give a date as YYYY-MM-DD." };
  const units = Number(args?.units);
  if (!Number.isInteger(units) || units < 1 || units > site.rules.maxUnits) {
    return { ok: false, field: "units", reason: `${site.labels.unitLabel} must be a whole number from 1 to ${site.rules.maxUnits}.` };
  }
  const guests = args?.guests === undefined || args?.guests === null || args?.guests === "" ? 1 : Number(args.guests);
  if (!Number.isInteger(guests) || guests < 1 || guests > item.maxGuests) {
    return { ok: false, field: "guests", reason: `Guests must be a whole number from 1 to ${item.maxGuests} for ${item.name}.` };
  }
  const used = reservations
    .filter((reservation) => reservation.itemId === item.id && reservation.date === args.date && reservation.status !== "cancelled")
    .reduce((total, reservation) => total + reservation.units, 0);
  const available = Math.max(0, item.capacity - used);
  if (units > available) {
    return { ok: false, field: "units", reason: `Only ${available} ${site.labels.capacityNoun} remain for ${item.name} on ${args.date}.`, available };
  }
  const totalCents = item.priceCents * units + (site.rules.serviceFeeCents || 0);
  return {
    ok: true,
    item: { ...item },
    date: args.date,
    units,
    guests,
    availableBefore: available,
    unitPriceCents: item.priceCents,
    serviceFeeCents: site.rules.serviceFeeCents || 0,
    totalCents,
    total: money(totalCents),
    unitLabel: site.labels.unitLabel,
    actionLabel: site.labels.actionLabel,
  };
}

export function makeReservation(site, args, state) {
  if (!args?.customerName || !String(args.customerName).trim()) {
    return { ok: false, field: "customerName", reason: "Give the name for the reservation." };
  }
  if (!/^\S+@\S+\.\S+$/.test(String(args?.email || ""))) {
    return { ok: false, field: "email", reason: "Give a valid email address for the demo receipt." };
  }
  if (!Number.isInteger(Number(args?.expectedVersion)) || Number(args.expectedVersion) !== state.version) {
    return { ok: false, field: "expectedVersion", reason: `The page changed after the quote. Read the state again and use version ${state.version}.` };
  }
  const quote = validateQuote(site, args, state.reservations);
  if (!quote.ok) return quote;
  const reservation = {
    ok: true,
    id: `${site.confirmationPrefix}-${String(state.reservations.length + 1).padStart(3, "0")}`,
    status: "demo-confirmed",
    itemId: quote.item.id,
    itemName: quote.item.name,
    date: quote.date,
    units: quote.units,
    guests: quote.guests,
    customerName: String(args.customerName).trim(),
    email: String(args.email).trim(),
    totalCents: quote.totalCents,
    total: quote.total,
    note: "Demo reservation only: no payment, email, or real-world fulfillment.",
  };
  state.reservations.push(reservation);
  state.version += 1;
  return { ...reservation, version: state.version };
}
