import { installScriptedPlanner } from "./scripted-planner.js";

installScriptedPlanner();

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
      window.agenticMission = { engine: booted.engine, AssistantMount };
      status.textContent = booted.engine.mockLLM
        ? "Mission control connected. Zero-key scripted planner active; choosing a real BYOK provider switches to live model reasoning."
        : "Mission control connected to live BYOK model reasoning.";
      return booted.engine;
    } catch (error) {
      status.textContent = "The mission-control assistant could not load.";
      console.error("Assistant startup failed", error);
      return null;
    }
  }
}

if (typeof window !== "undefined") {
  await AssistantMount.start();
  document.querySelector("#use-example")?.addEventListener("click", () => {
    const input = document.querySelector("#ns-input");
    const query = document.querySelector("#example-query")?.textContent || "";
    if (input) {
      input.value = query;
      input.focus();
    }
  });
}
