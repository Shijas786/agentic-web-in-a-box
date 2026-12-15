import { App } from "./script.js";
import { SITE } from "./site-config.js";

export class AssistantMount {
  static async start() {
    const status = document.querySelector("#assistant-status");
    const siteBase = new URL("./", import.meta.url).href;
    try {
      const { boot } = await import("./runtime/index.js");
      const booted = await boot("#agent-app", {
        originUrl: siteBase,
        sandboxWorkerUrl: new URL("runtime/sandbox-worker.js", siteBase).href,
      });
      AssistantMount.engine = booted.engine;
      AssistantMount.defaultReview = booted.engine.onActionConfirm;
      booted.engine.onActionConfirm = AssistantMount.review;
      status.textContent = booted.engine.mockLLM
        ? "Assistant connected in deterministic zero-key demo mode. Add an AI provider key for full reasoning."
        : "Assistant connected to this page.";
      return booted.engine;
    } catch (error) {
      status.textContent = "The assistant could not load. You can still use the page directly.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }

  static async review(items) {
    const pageOrigin = new URL(document.URL).origin;
    if (items.length === 1 && items[0].origin === pageOrigin && items[0].action === "create_demo_reservation") {
      const item = items[0];
      const quote = App.page.quoteOption(item.arguments);
      if (!quote.ok) throw new Error(quote.reason);
      return AssistantMount.openDialog({
        title: `Create this demo ${SITE.vertical} reservation?`,
        sentence: `This creates a simulated reservation only. No payment, email, or real-world fulfillment occurs.`,
        details: {
          Option: quote.item.name,
          Date: quote.date,
          [SITE.labels.unitLabel]: quote.units,
          Guests: quote.guests,
          Total: quote.total,
          Name: item.arguments.customerName,
        },
        exact: `${item.action} on ${item.origin} (${item.effect})\n${JSON.stringify(item.arguments, null, 2)}`,
      });
    }
    return AssistantMount.defaultReview(items);
  }

  static openDialog(content) {
    return new Promise((resolve) => {
      const dialog = document.createElement("dialog");
      dialog.className = "assistant-review";
      const heading = document.createElement("h2");
      heading.textContent = content.title;
      heading.tabIndex = -1;
      const sentence = document.createElement("p");
      sentence.textContent = content.sentence;
      const list = document.createElement("dl");
      for (const [label, value] of Object.entries(content.details)) {
        const term = document.createElement("dt");
        term.textContent = label;
        const description = document.createElement("dd");
        description.textContent = String(value);
        list.append(term, description);
      }
      const exact = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = "Technical details";
      const pre = document.createElement("pre");
      pre.textContent = content.exact;
      exact.append(summary, pre);
      const confirm = document.createElement("button");
      confirm.textContent = "Create the demo reservation";
      confirm.addEventListener("click", () => dialog.close("confirm"));
      const decline = document.createElement("button");
      decline.className = "assistant-decline";
      decline.textContent = "Don't reserve";
      decline.addEventListener("click", () => dialog.close("decline"));
      dialog.addEventListener("close", () => {
        dialog.remove();
        document.querySelector("#ns-input")?.focus();
        resolve(dialog.returnValue === "confirm");
      });
      dialog.append(heading, sentence, list, exact, confirm, decline);
      document.body.append(dialog);
      dialog.showModal();
      heading.focus();
    });
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
}
