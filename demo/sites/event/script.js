import { SITE } from "./site-config.js";
import { findItem, isDate, makeReservation, money, validateQuote } from "./catalog-core.js";

class CatalogPage {
  constructor(site) {
    this.site = site;
    this.version = 0;
    this.reservations = [];
    this.selectedItemId = site.items[0]?.id || "";
  }

  readState() {
    return {
      ok: true,
      site: {
        brand: this.site.brand,
        vertical: this.site.vertical,
        tagline: this.site.tagline,
        address: this.site.address,
        phone: this.site.phone,
        hours: this.site.hours,
        facts: this.site.facts,
      },
      labels: this.site.labels,
      rules: this.site.rules,
      items: this.site.items,
      version: this.version,
      reservations: this.reservations.map((reservation) => ({ ...reservation })),
      demo: true,
    };
  }

  quoteOption(args) {
    return validateQuote(this.site, args, this.reservations);
  }

  createDemoReservation(args) {
    return makeReservation(this.site, args, this);
  }

  selectItem(id) {
    if (!findItem(this.site, id)) return { ok: false, reason: "Unknown item." };
    this.selectedItemId = id;
    this.render();
    return { ok: true, selectedItemId: id };
  }

  render() {
    const catalog = document.querySelector("#catalog-items");
    if (!catalog) return;
    catalog.textContent = "";
    for (const item of this.site.items) {
      const card = document.createElement("article");
      card.className = "catalog-card";
      const title = document.createElement("h3");
      title.textContent = item.name;
      const description = document.createElement("p");
      description.textContent = item.description;
      const meta = document.createElement("p");
      meta.className = "price-line";
      meta.textContent = `${money(item.priceCents)} / ${this.site.labels.unitSingular} · up to ${item.maxGuests} guests · capacity ${item.capacity}`;
      const tags = document.createElement("p");
      tags.className = "tags";
      tags.textContent = item.tags.join(" · ");
      const choose = document.createElement("button");
      choose.type = "button";
      choose.textContent = this.selectedItemId === item.id ? "Selected" : `Choose ${item.name}`;
      choose.disabled = this.selectedItemId === item.id;
      choose.addEventListener("click", () => {
        this.selectItem(item.id);
        document.querySelector("#item-id").value = item.id;
        this.updateQuotePreview();
      });
      card.append(title, description, meta, tags, choose);
      catalog.append(card);
    }
  }

  formArgs() {
    return {
      itemId: document.querySelector("#item-id")?.value || this.selectedItemId,
      date: document.querySelector("#date")?.value || "",
      units: Number(document.querySelector("#units")?.value || 1),
      guests: Number(document.querySelector("#guests")?.value || 1),
    };
  }

  updateQuotePreview() {
    const target = document.querySelector("#quote-preview");
    if (!target) return;
    const quote = this.quoteOption(this.formArgs());
    target.textContent = quote.ok
      ? `${quote.item.name}: ${quote.units} ${quote.unitLabel} on ${quote.date}, total ${quote.total}.`
      : quote.reason;
    target.className = quote.ok ? "quote-ok" : "quote-error";
  }

  wireForm() {
    const form = document.querySelector("#reservation-form");
    if (!form) return;
    const itemInput = document.querySelector("#item-id");
    itemInput.value = this.selectedItemId;
    for (const input of form.querySelectorAll("input,select")) {
      input.addEventListener("input", this.updateQuotePreview.bind(this));
      input.addEventListener("change", this.updateQuotePreview.bind(this));
    }
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = this.createDemoReservation({
        ...this.formArgs(),
        customerName: document.querySelector("#customer-name")?.value || "",
        email: document.querySelector("#email")?.value || "",
        expectedVersion: this.version,
      });
      const status = document.querySelector("#reservation-status");
      if (!result.ok) {
        status.textContent = result.reason;
        status.className = "quote-error";
        return;
      }
      status.textContent = `${result.id}: ${result.itemName} on ${result.date} for ${result.customerName}, total ${result.total}. Demo only — nothing real was booked.`;
      status.className = "quote-ok";
      form.reset();
      document.querySelector("#item-id").value = this.selectedItemId;
      document.querySelector("#units").value = "1";
      document.querySelector("#guests").value = "1";
      this.render();
    });
    this.updateQuotePreview();
  }

  mount() {
    document.title = `${this.site.brand} · agentic demo`;
    const brand = document.querySelector("[data-site-brand]");
    if (brand) brand.textContent = this.site.brand;
    const tagline = document.querySelector("[data-site-tagline]");
    if (tagline) tagline.textContent = this.site.tagline;
    const facts = document.querySelector("#site-facts");
    if (facts) {
      facts.textContent = "";
      for (const fact of [this.site.address, this.site.phone, this.site.hours, ...this.site.facts]) {
        const li = document.createElement("li");
        li.textContent = fact;
        facts.append(li);
      }
    }
    this.render();
    this.wireForm();
  }
}

export class App {
  static page = new CatalogPage(SITE);
}

if (typeof window !== "undefined") {
  App.page.mount();
}
