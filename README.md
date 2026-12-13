# FAULTLINE

**Design it. Break it. Patch it live.**  
Describe any distributed system—or click the top-bar **GitHub** icon to import a public GitHub repo / `docker-compose.yml`—and **OpenUI Lang 1.0** compiles a live **60fps interactive architecture, latency, cost & chaos simulator** in your browser.

Built for **Burn The Chat · OpenUI Buildathon** (**Application Track**).

---

## Why FAULTLINE?

Asking a chatbot *"How do I scale my backend?"* gives you 800 words of static text.  
**FAULTLINE** compiles OpenUI Lang 1.0 directly into a spacious, draggable, customizable visual studio:

- **Full-Bleed Interactive Canvas:** Drag any service card freely anywhere on the canvas while Bezier traffic curves and 60fps request pulses follow live, or click **`Tidy Up`** in the floating dock to snap every card back into alignment. Hover to toggle services `ON`/`OFF` directly, or click any card to open the **`NodeDrawer`** inspector for replica scaling, custom card colors, and fault injection.
- **Creative Studio Customization (`Style`):** Switch live between **4 Canvas Moods** (*Atelier Light*, *Midnight Velvet*, *Botanical Mist*, *Blueprint Pro*), **5 Accent Colors**, **2 Card Finishes** (*Soft Elevated*, *Glass Prism*), and display toggles (**Compact Cards**, **Edge Throughput Pills**, **Animated Traffic Pulses**) across every canvas element, drawer, and modal.
- **Deterministic Queuing Physics (0 LLM Calls on Click):** Trigger **`Spike Load`**, adjust the `$rps` slider or scale controls inside the **`Traffic`** popover, or trip switches inside **`Chaos`**. Every metric recalculates at 0ms using M/M/c queuing theory, cache absorption, retry amplification, and circuit-breaker fast-fail math.
- **Zero-Drop Live Patching (`mergeStatements` + `+ Add` Builder + `OpenUI Live Workbench`):** Click **`Auto-Fix`** on a melting bottleneck, add Redis/Kafka/Read Replicas via the **`+ Add`** no-code builder, ask AI in natural language, or open the **`</> OpenUI`** Workbench to inspect `mergeStatements()` diffs and live-edit OpenUI Lang 1.0 source directly. Every patch reports an instant **`Patch Impact`** P99/Error delta pill.
- **GitHub & Stack Ingestion:** Click the top-bar **GitHub** logo to paste any public GitHub URL (e.g., `https://github.com/thesysdev/openui`) or `docker-compose.yml` / `package.json` manifest and stress-test your real stack.
- **5-Stage Automated Chaos Gauntlet (`A+` to `F` Grade) + Exports & `@openuidev/channels`:** Run *10× HN Spike → Cache Flush → Primary Blackout → 1.8s Brownout → Retry Storm*, export a **1200×630 PNG Scorecard**, deterministic **`terraform.tf`**, **`docker-compose.yml`**, **`ADR.md`**, stateless `#arch=` share URL, and native **Slack Block Kit** & **Discord Components V2** incident payloads via `@openuidev/channels`.

---

## OpenUI Lang 1.0 Features Exercised

| OpenUI 1.0 Primitive | How FAULTLINE Uses It |
|---|---|
| `defineComponent` + `createLibrary` | Unified `Topology` root compiling the full-bleed `TopologyCanvas`, top hero status bar, slide-over `NodeDrawer`, and floating pill dock popovers (`ServiceNode`, `DataNode`, `Edge`, `TrafficDial`, `FaultBreaker`, `ReplicaControl`, `MetricCard`, `LatencyScope`, `FaultCallout`, `FixButton`). |
| `defineFunction` (Custom `@Functions`) | `@P99Latency`, `@ErrorRate`, `@MonthlyCost`, `@BottleneckNode`, `@SLABudgetLeft`, and `@MaxSafeRps` evaluate deterministically in-browser whenever `$variables` change. |
| `defineAction` (Custom `@Actions`) | `@InjectFault`, `@RunGauntlet`, `@ExportArtifact`, `@PreviewChannelCard`, `@CopyShareLink`, plus context-aware `@ToAssistant`. |
| `reactive(...)` + `useStateField` | Two-way reactive `$rps`, `$rep_*`, and `$fault_*` bindings synchronized between OpenUI popovers and direct canvas interactions. |
| `mergeStatements` + `editMode: true` | Used by `+ Add` node patching, instant `Auto-Fix`, AI architect patches, and live editing inside the `</> OpenUI` Workbench (`mergeStatements() Diff` + editable AST source). |
| `buildMessage` / `parseMessage` | Packs full OpenUI program + live `$state` into compressed stateless `#arch=` share links. |
| `@openuidev/channels` | Server-side `slackChannel` & `discordChannel` engines compile live incident telemetry into native Slack Block Kit and Discord Components V2 JSON. |

---

## Quick Start

```bash
npm install
cp .env.example .env.local
# Add THESYS_API_KEY and/or NEBIUS_API_KEY (all 6 presets, chaos physics, Gauntlet, + Add patches, and exports work offline with zero keys!)
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

## Verification

```bash
npm run lint   # TypeScript strict check
npm test       # Vitest suite (physics invariants, OpenUI presets/patches/patchBuilder, IaC & @openuidev/channels)
npm run build  # Production Next.js 15 build
```
