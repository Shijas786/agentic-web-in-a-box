import { LlmClient } from "./runtime/llm.js";

function toolNames(tools) {
  return new Set((tools || []).map((tool) => tool?.function?.name).filter(Boolean));
}

function calledNames(messages) {
  return new Set((messages || []).filter((message) => message?.role === "tool" && message.name).map((message) => message.name));
}

function lastUserText(messages) {
  const user = [...(messages || [])].reverse().find((message) => message?.role === "user");
  return typeof user?.content === "string" ? user.content : JSON.stringify(user?.content || "");
}

function toolResult(messages, name) {
  const result = [...(messages || [])].reverse().find((message) => message?.role === "tool" && message.name === name);
  return typeof result?.content === "string" ? result.content : "";
}

function call(name, args) {
  return {
    content: "",
    toolCalls: [{ id: `scripted_${name}`, type: "function", function: { name, arguments: JSON.stringify(args) } }],
    finishReason: "tool_calls",
    usage: null,
    model: "agentic-web-scripted-planner",
  };
}

function answer(content) {
  return { content, toolCalls: [], finishReason: "stop", usage: null, model: "agentic-web-scripted-planner" };
}

function parseJson(text) {
  try {
    const parsed = JSON.parse(text);
    return parsed?.status === "succeeded" && parsed.result ? parsed.result : parsed;
  } catch {
    return null;
  }
}

function requestParameters(text) {
  const date = text.match(/20\d{2}-\d{2}-\d{2}/)?.[0] || "2027-03-20";
  const guests = Number(text.match(/guests=(\d+)/i)?.[1] || text.match(/(?:for|party of)\s+(\d+)\s+(?:people|guests|person)/i)?.[1] || 2);
  const budget = Number(text.match(/budget=(\d+)/i)?.[1] || text.match(/under\s+\$?(\d+)/i)?.[1] || 300);
  return { date, guests, budget };
}

function chooseItem(state, vertical) {
  const items = state?.items || [];
  if (!items.length) return null;
  if (vertical === "hotel") return items.find((item) => item.id.includes("double")) || items[0];
  if (vertical === "event") return items.find((item) => item.id.includes("jazz")) || items[0];
  return items.find((item) => item.id.includes("sunrise")) || items[0];
}

function peerAnswer(stateResult, quoteResult) {
  const state = parseJson(stateResult);
  const quote = parseJson(quoteResult);
  if (!state?.ok) return "PEER_ERROR: site state was unavailable; no facts are grounded.";
  if (!quote?.ok) return `PEER_REFUSAL ${state.site.brand}: ${quote?.reason || "quote failed"}. No reservation was created.`;
  const payload = {
    site: state.site.brand,
    vertical: state.site.vertical,
    item: quote.item.name,
    itemId: quote.item.id,
    date: quote.date,
    units: quote.units,
    guests: quote.guests,
    totalCents: quote.totalCents,
    total: quote.total,
    capacityBefore: quote.availableBefore,
    status: "quoted_only",
    permission: "public read and deterministic quote; reservation write remains on owning origin and was not invoked",
  };
  return `PEER_QUOTE ${JSON.stringify(payload)}`;
}

function peerText(content) {
  if (typeof content !== "string") return "";
  if (content.startsWith("PEER_QUOTE ") || content.startsWith("PEER_REFUSAL")) return content;
  const parsed = parseJson(content);
  return typeof parsed?.text === "string" ? parsed.text : content;
}

function extractPeerQuotes(messages) {
  return (messages || [])
    .filter((message) => message?.role === "tool" && peerText(message.content).startsWith("PEER_QUOTE "))
    .map((message) => {
      try { return { tool: message.name, ...JSON.parse(peerText(message.content).slice("PEER_QUOTE ".length)) }; }
      catch { return null; }
    })
    .filter(Boolean);
}

function money(cents) {
  return `$${(cents / 100).toFixed(2)}`;
}

function planSummary(messages) {
  const quotes = extractPeerQuotes(messages);
  if (!quotes.length) return "I could not gather grounded peer quotes. No peer write was invoked.";
  const total = quotes.reduce((sum, quote) => sum + quote.totalCents, 0);
  const rows = quotes.map((quote) => `| ${quote.site} | ${quote.item} | ${quote.units} × ${quote.date} | ${quote.total} | ${quote.permission} |`).join("\n");
  const auditRaw = toolResult(messages, "budget_auditor");
  const auditParsed = parseJson(auditRaw);
  const audit = typeof auditParsed?.text === "string" ? auditParsed.text : auditRaw;
  return `## Permissioned weekend plan\n\n${rows ? `| Site | Grounded option | Scope | Quote | Boundary |\n| --- | --- | --- | --- | --- |\n${rows}\n` : ""}\n\n**Visible total: ${money(total)}.** ${audit || "The budget audit did not return additional notes."}\n\nNo bakery preorder, hotel reservation, or event ticket was created. Those writes stay on each owning origin and require a separate explicit human confirmation.`;
}

async function scriptedChat({ messages = [], tools = [], onContentDelta }) {
  const names = toolNames(tools);
  const called = calledNames(messages);
  const userText = lastUserText(messages);
  const params = requestParameters(userText);
  let result;

  if (names.has("website_get_mission_state") || names.has("golden_crust_bakery") || names.has("harborlight_hotel") || names.has("marrow_point_events")) {
    if (names.has("website_get_mission_state") && !called.has("website_get_mission_state")) {
      result = call("website_get_mission_state", {});
    } else if (names.has("golden_crust_bakery") && !called.has("golden_crust_bakery")) {
      result = call("golden_crust_bakery", { request: `Quote only; do not reserve. vertical=bakery date=${params.date} guests=${params.guests} units=1. Choose a breakfast option and return exact item, units, total, and permission boundary.` });
    } else if (names.has("harborlight_hotel") && !called.has("harborlight_hotel")) {
      result = call("harborlight_hotel", { request: `Quote only; do not reserve. vertical=hotel date=${params.date} guests=${params.guests} units=1. Choose one suitable room-night and return exact item, units, total, and permission boundary.` });
    } else if (names.has("marrow_point_events") && !called.has("marrow_point_events")) {
      result = call("marrow_point_events", { request: `Quote only; do not reserve. vertical=event date=${params.date} guests=${params.guests} units=${params.guests}. Choose one event and return exact item, units, total, and permission boundary.` });
    } else if (names.has("budget_auditor") && !called.has("budget_auditor")) {
      const quotes = extractPeerQuotes(messages);
      const total = quotes.reduce((sum, quote) => sum + quote.totalCents, 0);
      result = call("budget_auditor", { request: `AUDIT budget=${params.budget} totalCents=${total} quotes=${JSON.stringify(quotes)}` });
    } else {
      const content = planSummary(messages);
      onContentDelta?.(content);
      result = answer(content);
    }
  } else if (names.has("website_get_site_state") || names.has("website_quote_option")) {
    const stateResult = toolResult(messages, "website_get_site_state");
    if (names.has("website_get_site_state") && !called.has("website_get_site_state")) {
      result = call("website_get_site_state", {});
    } else if (names.has("website_quote_option") && !called.has("website_quote_option")) {
      const state = parseJson(stateResult);
      const item = chooseItem(state, state?.site?.vertical);
      if (!item) {
        result = answer("PEER_REFUSAL: the public catalog is empty, so no grounded quote is possible.");
      } else {
        const vertical = state?.site?.vertical;
        const units = vertical === "event" ? params.guests : 1;
        result = call("website_quote_option", { itemId: item.id, date: params.date, units, guests: params.guests });
      }
    } else {
      const content = peerAnswer(stateResult, toolResult(messages, "website_quote_option"));
      onContentDelta?.(content);
      result = answer(content);
    }
  } else if (/^AUDIT\s/i.test(userText)) {
    const budget = Number(userText.match(/budget=(\d+)/)?.[1] || 0);
    const total = Number(userText.match(/totalCents=(\d+)/)?.[1] || 0);
    const verdict = total <= budget * 100
      ? `within the stated ${money(budget * 100)} budget by ${money(budget * 100 - total)}`
      : `over the stated ${money(budget * 100)} budget by ${money(total - budget * 100)}`;
    const content = `Budget audit: the grounded peer quotes are ${verdict}. This audit used quoted amounts only; no reservation state or private context crossed a site boundary.`;
    onContentDelta?.(content);
    result = answer(content);
  } else if (names.has("website_get_site_snapshot") && !called.has("website_get_site_snapshot")) {
    result = call("website_get_site_snapshot", {});
  } else {
    const evidence = (messages || []).filter((message) => message?.role === "tool").map((message) => String(message.content || "")).join(" ").slice(0, 900);
    const content = evidence
      ? `Scripted zero-key summary: ${evidence}`
      : "Scripted zero-key mode can answer only after a grounded tool or peer result. Add a BYOK provider for open-ended reasoning.";
    onContentDelta?.(content);
    result = answer(content);
  }
  return result;
}

export function installScriptedPlanner() {
  if (LlmClient.prototype.__agenticWebScriptedPlanner) return false;
  const originalChat = LlmClient.prototype.chat;
  const routedChat = function routedMissionPlanner(args) {
    const model = typeof args?.model === "string" ? args.model : "";
    if (this.baseUrl === "browser://mock" || this.mock || /neuro-san-mock/.test(model)) {
      return scriptedChat.call(this, args);
    }
    return originalChat.call(this, args);
  };
  LlmClient.prototype.__agenticWebScriptedPlanner = routedChat;
  LlmClient.prototype.chat = routedChat;
  return true;
}
