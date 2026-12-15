const state = {
  scan: null,
  artifacts: null,
  networkName: null,
  validation: null,
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => [...document.querySelectorAll(selector)];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[char]));
}

function highlightJson(text) {
  const escaped = escapeHtml(text);
  return escaped.replace(/(&quot;(?:\\.|[^&])*?&quot;)(\s*:)?|\b(true|false)\b|\b(null)\b|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g, (match, stringToken, colon, boolToken, nullToken, numberToken) => {
    if (stringToken) return `<span class="${colon ? "key" : "string"}">${stringToken}</span>${colon || ""}`;
    if (boolToken) return `<span class="boolean">${boolToken}</span>`;
    if (nullToken) return `<span class="null">${nullToken}</span>`;
    if (numberToken) return `<span class="number">${numberToken}</span>`;
    return match;
  });
}

function setEditor(textareaId, highlightId, text) {
  const textarea = $(`#${textareaId}`);
  const highlight = $(`#${highlightId}`);
  textarea.value = text;
  highlight.innerHTML = highlightJson(text);
  textarea.scrollTop = 0;
  textarea.scrollLeft = 0;
}

function wireEditor(textareaId, highlightId, errorId) {
  const textarea = $(`#${textareaId}`);
  const highlight = $(`#${highlightId}`);
  const sync = () => {
    highlight.innerHTML = highlightJson(textarea.value);
    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;
    try {
      JSON.parse(textarea.value);
      $(`#${errorId}`).textContent = "";
    } catch (error) {
      $(`#${errorId}`).textContent = error.message;
    }
  };
  textarea.addEventListener("input", sync);
  textarea.addEventListener("scroll", () => {
    highlight.scrollTop = textarea.scrollTop;
    highlight.scrollLeft = textarea.scrollLeft;
  });
}

function showProgress(url) {
  $("#scan-status-panel").innerHTML = `
    <div class="scan-progress">
      <div class="progress-row"><span>Target</span><strong>${escapeHtml(url)}</strong></div>
      <div class="progress-row"><span>SSRF guard</span><strong>validating public destination</strong></div>
      <div class="progress-row"><span>Fetch</span><strong>read-only HTML capture</strong></div>
      <div class="progress-row"><span>Analysis</span><strong>forms, links, capabilities, risk evidence</strong></div>
      <div class="progress-row"><span>Generation</span><strong>manifest, network, passport, runtime bundle</strong></div>
    </div>`;
}

function showScanError(error) {
  $("#scan-status-panel").innerHTML = `
    <div class="empty-state">
      <strong>Scan refused or failed</strong>
      <span>${escapeHtml(error)}</span>
    </div>`;
}

function capabilityCard(capability) {
  const status = capability.readiness || "inferred";
  return `<article class="capability-card">
    <header><h3>${escapeHtml(capability.label)}</h3><span class="status-pill status-${escapeHtml(status)}">${escapeHtml(status.replaceAll("_", " "))}</span></header>
    <p>${status === "read_only" ? "Safe to expose as a public read after artifact review." : "Candidate only: requires owner review, schema design, permission classification, and runtime mapping before execution."}</p>
    <ul class="evidence-list">${(capability.evidence || []).map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
  </article>`;
}

function renderScanSummary(scan, elapsedMs) {
  const capabilityCount = scan.capabilities?.length || 0;
  const forms = scan.forms?.length || 0;
  const pages = scan.pages_analyzed?.length || 1;
  const links = scan.links?.length || 0;
  $("#scan-summary").innerHTML = [
    [pages, "pages analyzed"],
    [forms, "forms observed"],
    [capabilityCount, "capability candidates"],
    [links, "links inventoried"],
    [`${elapsedMs}ms`, "scan time"],
  ].map(([value, label]) => `<div class="summary-card"><strong>${escapeHtml(value)}</strong><span>${escapeHtml(label)}</span></div>`).join("");
}

function renderPassport(passport) {
  if (!passport) {
    $("#passport").innerHTML = "<p>No passport generated.</p>";
    return;
  }
  const rows = (passport.permissions?.actions || []).map((action) => `<tr><td>${escapeHtml(action.name || action.capability)}</td><td>${escapeHtml(action.effect)}</td><td>${escapeHtml(action.approval)}</td><td>${escapeHtml(action.data_class || "public scan evidence")}</td></tr>`).join("");
  $("#passport").innerHTML = `
    <h3>${escapeHtml(passport.subject?.network || "agent passport")}</h3>
    <div>${escapeHtml(passport.passport_version)} · self-attested · ${escapeHtml(passport.reputation?.conformance?.profile)}</div>
    <div class="passport-grid">
      <div class="passport-box"><strong>Identity</strong><br><code>${escapeHtml(passport.subject?.identity || passport.subject?.network_url)}</code></div>
      <div class="passport-box"><strong>Artifact integrity</strong><br><code>sha256:${escapeHtml(passport.artifact_integrity?.network_json_sha256 || "")}</code></div>
      <div class="passport-box"><strong>Inference permission</strong><br>${escapeHtml(passport.permissions?.inference?.credential_rule || "")}</div>
      <div class="passport-box"><strong>Private context</strong><br>${escapeHtml(passport.permissions?.private_context?.default || "deny")} by default</div>
    </div>
    <table class="permission-table"><thead><tr><th>Action</th><th>Effect</th><th>Approval</th><th>Data class</th></tr></thead><tbody>${rows}</tbody></table>
    <p><strong>Reputation status:</strong> ${escapeHtml(passport.reputation?.conformance?.status)} · endorsements: ${(passport.reputation?.endorsements || []).length} · revocation: ${escapeHtml(passport.reputation?.revocation?.status)}</p>`;
}

function populateVisualEditor() {
  try {
    const network = JSON.parse($("#network-editor").value);
    const front = network.tools?.[0] || {};
    $("#edit-front-agent").value = front.name || "";
    $("#edit-description").value = network.metadata?.description || "";
    $("#edit-instructions").value = front.instructions || "";
    $("#edit-sample-query").value = network.metadata?.sample_queries?.[0] || "";
  } catch {
    // Validation already shows the parse error.
  }
}

function refreshValidationBadge(validation) {
  const badge = $("#validation-badge");
  badge.classList.remove("ok", "bad");
  if (!validation) {
    badge.textContent = "not validated";
    return;
  }
  if (validation.ok) {
    badge.textContent = "conformance checks pass";
    badge.classList.add("ok");
  } else {
    badge.textContent = `${validation.errors.length} validation error${validation.errors.length === 1 ? "" : "s"}`;
    badge.classList.add("bad");
  }
}

function renderWorkbench(result) {
  state.scan = result.scan;
  state.artifacts = result.artifacts;
  state.networkName = result.networkName;
  state.validation = result.validation;
  $("#workbench").classList.remove("hidden");
  renderScanSummary(result.scan, result.elapsedMs);
  $("#capability-grid").innerHTML = (result.scan.capabilities || []).map(capabilityCard).join("") || `<div class="empty-state"><strong>No capability candidates found</strong><span>The scan still generated a read-only facts agent.</span></div>`;
  setEditor("network-editor", "network-highlight", result.artifacts[`${result.networkName}.network.json`]);
  setEditor("manifest-editor", "manifest-highlight", result.artifacts["agent-manifest.json"]);
  populateVisualEditor();
  renderPassport(JSON.parse(result.artifacts["agent-passport.json"]));
  refreshValidationBadge(result.validation);
  $("#validation-output").textContent = JSON.stringify(result.validation, null, 2);
  $("#scan-status-panel").innerHTML = `
    <div class="scan-progress">
      <div class="progress-row"><span>Scanned</span><strong>${escapeHtml(result.scan.title)}</strong></div>
      <div class="progress-row"><span>Final URL</span><strong>${escapeHtml(result.scan.final_url)}</strong></div>
      <div class="progress-row"><span>Network</span><strong>${escapeHtml(result.networkName)}</strong></div>
      <div class="progress-row"><span>Artifact validation</span><strong>${result.validation.ok ? "passes" : "needs review"}</strong></div>
      <div class="progress-row"><span>Generated files</span><strong>${Object.keys(result.artifacts).length} plus browser runtime</strong></div>
    </div>`;
  $("#export-bundle").disabled = false;
  $("#export-status").textContent = "Artifact bundle ready. Runtime is included by the CLI exporter.";
  $("#workbench").scrollIntoView({ behavior: "smooth", block: "start" });
}

async function scanUrl(url, crawl) {
  const response = await fetch("/api/scan", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url, crawl }),
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || `Scan failed with HTTP ${response.status}`);
  return result;
}

async function validateCurrent() {
  let manifest;
  let network;
  try {
    manifest = JSON.parse($("#manifest-editor").value);
    network = JSON.parse($("#network-editor").value);
  } catch (error) {
    $("#validation-output").textContent = `JSON parse error: ${error.message}`;
    refreshValidationBadge({ ok: false, errors: [error.message] });
    return;
  }
  const response = await fetch("/api/validate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ manifest, network, networkName: state.networkName }),
  });
  const validation = await response.json();
  state.validation = validation;
  refreshValidationBadge(validation);
  $("#validation-output").textContent = JSON.stringify(validation, null, 2);
}

function download(filename, text, type = "application/json") {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

function applyVisualEditor(event) {
  event.preventDefault();
  try {
    const network = JSON.parse($("#network-editor").value);
    const manifest = JSON.parse($("#manifest-editor").value);
    const oldName = network.tools?.[0]?.name;
    const newName = $("#edit-front-agent").value.trim().replace(/\s+/g, "_");
    if (!newName) throw new Error("Front agent name is required.");
    if (oldName && newName !== oldName) {
      network.tools[0].name = newName;
      for (const entry of manifest.networks || []) {
        if (entry.front_man === oldName) entry.front_man = newName;
      }
      for (const exported of manifest.linking?.exports || []) {
        if (exported.front_man === oldName) exported.front_man = newName;
      }
    }
    network.metadata = { ...(network.metadata || {}), description: $("#edit-description").value.trim() };
    network.tools[0].instructions = $("#edit-instructions").value;
    const sample = $("#edit-sample-query").value.trim();
    if (sample) network.metadata.sample_queries = [sample];
    if (manifest.networks?.[0]) manifest.networks[0].description = network.metadata.description;
    setEditor("network-editor", "network-highlight", `${JSON.stringify(network, null, 2)}\n`);
    setEditor("manifest-editor", "manifest-highlight", `${JSON.stringify(manifest, null, 2)}\n`);
    validateCurrent();
  } catch (error) {
    $("#network-error").textContent = error.message;
  }
}

function wireUi() {
  wireEditor("network-editor", "network-highlight", "network-error");
  wireEditor("manifest-editor", "manifest-highlight", "manifest-error");
  $("#scan-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const url = $("#scan-url").value.trim();
    showProgress(url);
    try {
      const result = await scanUrl(url, $("#crawl-toggle").checked);
      renderWorkbench(result);
    } catch (error) {
      showScanError(error.message);
    }
  });
  for (const tab of $$(".tab")) {
    tab.addEventListener("click", () => {
      $$(".tab").forEach((item) => item.classList.toggle("active", item === tab));
      $$(".tab-panel").forEach((panel) => panel.classList.toggle("active", panel.id === `tab-${tab.dataset.tab}`));
    });
  }
  $("#visual-editor").addEventListener("submit", applyVisualEditor);
  $("#validate-button").addEventListener("click", validateCurrent);
  for (const button of $$("[data-copy]")) {
    button.addEventListener("click", async () => {
      await navigator.clipboard.writeText($(`#${button.dataset.copy}`).value);
      button.textContent = "Copied";
      setTimeout(() => { button.textContent = "Copy"; }, 1200);
    });
  }
  for (const button of $$("[data-download]")) {
    button.addEventListener("click", () => {
      if (!state.networkName) return;
      if (button.dataset.download === "network") download(`${state.networkName}.network.json`, $("#network-editor").value);
      else download("agent-manifest.json", $("#manifest-editor").value);
    });
  }
  $("#export-bundle").addEventListener("click", () => {
    if (!state.artifacts) return;
    const artifacts = { ...state.artifacts };
    artifacts[`${state.networkName}.network.json`] = $("#network-editor").value;
    artifacts["agent-manifest.json"] = $("#manifest-editor").value;
    download("agentic-web-bundle.json", JSON.stringify({
      format: "agentic-web-in-a-box-bundle/0.1",
      note: "Use the CLI exporter for a filesystem bundle including the browser runtime.",
      networkName: state.networkName,
      artifacts,
      scan: state.scan,
    }, null, 2));
  });
}

function wireVisualPolish() {
  const glow = $(".cursor-glow");
  if (glow) {
    window.addEventListener("pointermove", (event) => {
      document.documentElement.style.setProperty("--mx", `${event.clientX}px`);
      document.documentElement.style.setProperty("--my", `${event.clientY}px`);
    }, { passive: true });
  }
  const tilt = $("[data-tilt]");
  if (tilt && matchMedia("(pointer: fine)").matches) {
    tilt.addEventListener("pointermove", (event) => {
      const rect = tilt.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width - 0.5;
      const y = (event.clientY - rect.top) / rect.height - 0.5;
      tilt.style.setProperty("--ry", `${x * 7}deg`);
      tilt.style.setProperty("--rx", `${y * -7}deg`);
    });
    tilt.addEventListener("pointerleave", () => {
      tilt.style.setProperty("--rx", "0deg");
      tilt.style.setProperty("--ry", "0deg");
    });
  }
  const revealTargets = [
    ...$$(".metrics article"), ...$$(".section-copy"), ...$$(".status-panel"), ...$$(".workbench"),
    ...$$(".demo-copy"), ...$$(".federation-map"), ...$$(".demo-instructions"), ...$$(".publish-section > div"),
  ];
  revealTargets.forEach((el) => el.classList.add("reveal"));
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (entry.isIntersecting) {
        entry.target.classList.add("is-visible");
        observer.unobserve(entry.target);
      }
    }
  }, { threshold: 0.16 });
  revealTargets.forEach((el) => observer.observe(el));
  const metricObserver = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const el = entry.target;
      metricObserver.unobserve(el);
      const suffix = el.textContent.includes("%") ? "%" : "";
      const target = Number(el.textContent.replace(/\D/g, ""));
      if (!Number.isFinite(target)) continue;
      const started = performance.now();
      const tick = (now) => {
        const progress = Math.min((now - started) / 900, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        el.textContent = `${Math.round(target * eased)}${suffix}`;
        if (progress < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
  }, { threshold: 0.4 });
  $$(".metrics strong").forEach((el) => metricObserver.observe(el));
}

wireUi();
wireVisualPolish();
