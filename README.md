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
- **Your systems stay put:** Every imported repo, pasted config and AI-designed system is saved in the browser (with every patch, dial position and fault switch) and listed under **Your systems** until you delete it. A refresh reopens whatever was on screen.
- **Sized to your real traffic:** A repo shows how a system is built, not how busy it is, so the import dialog asks "How busy is it today?". That number sets the starting load and every stress test; if you skip it, the load is labelled as an estimate.
- **Live check (measured, not modelled):** The **Live** button in the dock opens your deployed site six times, one after another, and times each visit: typical, fastest and slowest response, status code, host and edge-cache header. It sets the measurement beside the model's prediction and can match the model to it with one OpenUI `mergeStatements()` patch. Private and local addresses are refused.
- **Sign in with GitHub (optional):** With a GitHub OAuth app configured, the import dialog lets you sign in and pick from your own repositories, including private ones if you opt in. The token stays in an encrypted, httpOnly cookie and is only used to read config files; signing out cancels it on GitHub.
- **Add parts where they work:** **`+ Add`** asks what to add and where. A cache, CDN or queue is spliced *in front of* the part you pick (its callers are re-routed), a database replica takes the read share, and each choice explains its effect in one sentence.
- **5-Stage What-If Stress Test (`A+` to `F` Grade) + Exports & `@openuidev/channels`:** Starting from today's traffic, run *10× traffic jump → cold cache → main database down → slow outside service → a service dropping calls*. Stages that do not apply (no cache, no database) are skipped, each failure names its fix, and "Apply fixes and re-test" re-runs it. Then export a **1200×630 PNG Scorecard**, deterministic **`terraform.tf`**, **`docker-compose.yml`**, **`ADR.md`**, stateless `#arch=` share URL, and native **Slack Block Kit** & **Discord Components V2** incident payloads via `@openuidev/channels`.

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

## GitHub sign-in setup (optional)

Without this, Fault Line still imports any public repo by address.

1. Go to **GitHub → Settings → Developer settings → OAuth Apps → New OAuth App**.
2. Set **Homepage URL** to your site (locally `http://localhost:3000`) and **Authorization callback URL** to `<your site>/api/auth/github/callback`.
3. Copy the client ID, generate a client secret, and put both in `.env.local` as `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Restart the server.

GitHub offers no read-only permission for private repositories in an OAuth app, so private access is a separate opt-in at sign-in and GitHub's consent screen will mention write access. Fault Line never writes to a repository.

## Verification

```bash
npm run lint   # TypeScript strict check
npm test       # Vitest suite (physics invariants, OpenUI presets/patches/patchBuilder, IaC & @openuidev/channels)
npm run build  # Production Next.js 15 build
```
