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

  ensureWriteUx() {
    if (this.writeUx) return this.writeUx;
    const backdrop = document.createElement("div");
    backdrop.className = "write-backdrop";
    backdrop.hidden = true;
    backdrop.innerHTML = `
      <div class="write-modal" role="dialog" aria-modal="true" aria-labelledby="write-title">
        <p class="eyebrow">Irreversible local write · owner origin only</p>
        <h3 id="write-title">Confirm demo reservation</h3>
        <div class="write-details"></div>
        <div class="write-boundary">
          <strong>Permission boundary</strong>
          <span>This write executes only on ${this.site.brand}'s origin. Mission control and peer agents cannot invoke it remotely; no payment or real fulfillment occurs in this demo.</span>
        </div>
        <div class="write-actions"><button type="button" class="write-confirm">Confirm local write</button><button type="button" class="write-cancel">Cancel</button></div>
      </div>`;
    document.body.append(backdrop);
    const receipt = document.createElement("aside");
    receipt.className = "write-receipt";
    receipt.hidden = true;
    document.querySelector("#reservation-form")?.after(receipt);
    this.writeUx = { backdrop, receipt, pending: null };
    backdrop.querySelector(".write-cancel").addEventListener("click", () => this.closeWriteReview("Write cancelled. No state changed."));
    backdrop.querySelector(".write-confirm").addEventListener("click", () => this.executePendingWrite());
    backdrop.addEventListener("click", (event) => {
      if (event.target === backdrop) this.closeWriteReview("Write cancelled. No state changed.");
    });
    return this.writeUx;
  }

  reviewWrite(payload) {
    const ux = this.ensureWriteUx();
    ux.pending = payload;
    const item = findItem(this.site, payload.itemId);
    ux.backdrop.querySelector(".write-details").innerHTML = `
      <dl>
        <div><dt>Action</dt><dd>create_demo_reservation</dd></div>
        <div><dt>Item</dt><dd>${item?.name || payload.itemId}</dd></div>
        <div><dt>Date</dt><dd>${payload.date}</dd></div>
        <div><dt>Units / guests</dt><dd>${payload.units} / ${payload.guests}</dd></div>
        <div><dt>Customer</dt><dd>${payload.customerName} · ${payload.email}</dd></div>
        <div><dt>Expected state</dt><dd>version ${payload.expectedVersion}</dd></div>
      </dl>`;
    ux.backdrop.hidden = false;
    ux.backdrop.querySelector(".write-confirm").focus();
  }

  closeWriteReview(message) {
    const ux = this.ensureWriteUx();
    ux.backdrop.hidden = true;
    ux.pending = null;
    const status = document.querySelector("#reservation-status");
    if (status && message) {
      status.textContent = message;
      status.className = "quote-error";
    }
  }

  async payloadHash(payload) {
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(payload));
      const digest = await crypto.subtle.digest("SHA-256", bytes);
      return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    } catch {
      return "unavailable-in-this-browser";
    }
  }

  async executePendingWrite() {
    const ux = this.ensureWriteUx();
    const payload = ux.pending;
    if (!payload) return;
    ux.backdrop.hidden = true;
    ux.pending = null;
    const result = this.createDemoReservation(payload);
    const status = document.querySelector("#reservation-status");
    if (!result.ok) {
      status.textContent = result.reason;
      status.className = "quote-error";
      return;
    }
    const hash = await this.payloadHash({ ...payload, confirmation: result.id });
    status.textContent = `${result.id} confirmed locally. Audit receipt is visible below.`;
    status.className = "quote-ok";
    ux.receipt.hidden = false;
    ux.receipt.innerHTML = `
      <p class="eyebrow">Write audit receipt</p>
      <h3>${result.id}</h3>
      <dl>
        <div><dt>Origin</dt><dd>${location.origin}</dd></div>
        <div><dt>Action</dt><dd>create_demo_reservation</dd></div>
        <div><dt>Item</dt><dd>${result.itemName}</dd></div>
        <div><dt>Total</dt><dd>${result.total}</dd></div>
        <div><dt>Payload hash</dt><dd><code>sha256:${hash}</code></dd></div>
        <div><dt>Time</dt><dd>${new Date().toISOString()}</dd></div>
      </dl>
      <p>Cross-origin peers were not involved. No payment, email, or real-world fulfillment occurred.</p>`;
    const form = document.querySelector("#reservation-form");
    form.reset();
    document.querySelector("#item-id").value = this.selectedItemId;
    document.querySelector("#units").value = "1";
    document.querySelector("#guests").value = "1";
    this.render();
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
      const payload = {
        ...this.formArgs(),
        customerName: document.querySelector("#customer-name")?.value || "",
        email: document.querySelector("#email")?.value || "",
        expectedVersion: this.version,
      };
      const quote = this.quoteOption(this.formArgs());
      const status = document.querySelector("#reservation-status");
      if (!quote.ok) {
        status.textContent = quote.reason;
        status.className = "quote-error";
        return;
      }
      if (!payload.customerName.trim() || !payload.email.trim()) {
        status.textContent = "Name and email are required before local write review.";
        status.className = "quote-error";
        return;
      }
      status.textContent = "Review the write before anything executes.";
      status.className = "quote-ok";
      this.reviewWrite(payload);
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
