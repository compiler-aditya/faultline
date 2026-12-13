export interface FaultlinePreset {
  id: string;
  name: string;
  badge: string;
  tagline: string;
  program: string;
  hardenPatch: string;
}

export const FAULTLINE_PRESETS: FaultlinePreset[] = [
  {
    id: "ticketmaster",
    name: "Ticketmaster Drop",
    badge: "DEFAULT",
    tagline: "Taylor Swift On-Sale · 50k RPS seat-lock contention",
    program: `root = Topology("Ticketmaster On-Sale", "High-contention stadium ticket drop", [cdn, gw, api, db, stripe], [e1, e2, e3, e4], [dial, repApi, brkDb, brkStripe], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 14000
$repApi = 4
$killDb = false
$stripeSlow = false
cdn = ServiceNode("cdn", "CloudFront Edge", "cdn", 1, 250000, 8, 420)
gw = ServiceNode("gw", "API Gateway", "gateway", 2, 45000, 11, 310)
api = ServiceNode("api", "Booking API", "api", $repApi, 5500, 24, 180)
db = DataNode("db", "Postgres Primary", "postgres", 1, 9000, 18, 0, 950)
stripe = ServiceNode("stripe", "Stripe Checkout", "external", 1, 16000, 130, 0)
e1 = Edge("cdn", "gw", "http", 1.0, "none", false)
e2 = Edge("gw", "api", "http", 1.0, "exp_backoff", false)
e3 = Edge("api", "db", "sql", 1.0, "fixed", false)
e4 = Edge("api", "stripe", "http", 0.35, "exp_backoff", false)
dial = TrafficDial("rps", "On-Sale Traffic (RPS)", 1000, 120000, 1000, $rps)
repApi = ReplicaControl("repApi", "api", "Booking API Replicas", 1, 32, $repApi)
brkDb = FaultBreaker("killDb", "db", "crash", "Kill Postgres Primary", $killDb)
brkStripe = FaultBreaker("stripeSlow", "stripe", "latency", "Stripe 1.8s Brownout", $stripeSlow)
mask = ($killDb ? "db:crash," : "") + ($stripeSlow ? "stripe:latency" : "")
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 Latency", "" + @Round(p99, 0), "ms", p99 > 600 ? "danger" : (p99 > 220 ? "warn" : "ok"))
mErr = MetricCard("Error Rate", "" + @Round(err, 2), "%", err > 1 ? "danger" : "ok")
mCost = MetricCard("Monthly Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("Live Latency & Drop Scope", p99, err, 400)
alert = err > 1 || p99 > 600 ? FaultCallout("danger", "Cascade on " + @BottleneckNode($rps, mask), "Seat-lock contention & queue overflow exceeding SLA.", "⚡ Auto-Harden Architecture", @ToAssistant("Harden the saturated bottleneck with Redis seat-hold cache, Postgres read replicas, and circuit breakers", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`,
    hardenPatch: `root = Topology("Ticketmaster On-Sale", "Hardened · Redis Seat Cache + Read Replicas + Circuit Breakers", [cdn, gw, api, redis, db, dbRead, stripe], [e1, e2, e3a, e3b, e3c, e4], [dial, repApi, brkDb, brkStripe], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
api = ServiceNode("api", "Booking API", "api", 10, 5500, 24, 180)
redis = DataNode("redis", "Redis Seat Cache", "redis", 3, 180000, 2, 0.88, 340)
dbRead = DataNode("dbRead", "Postgres Read Replica", "postgres", 3, 22000, 15, 0, 720)
e2 = Edge("gw", "api", "http", 1.0, "exp_backoff", true)
e3a = Edge("api", "redis", "tcp", 0.85, "none", true)
e3b = Edge("redis", "dbRead", "sql", 0.15, "none", false)
e3c = Edge("api", "db", "sql", 0.15, "none", true)
e4 = Edge("api", "stripe", "http", 0.35, "exp_backoff", true)`,
  },
  {
    id: "ai-gateway",
    name: "AI Agent Gateway",
    badge: "OPENUI + NEBIUS",
    tagline: "Multi-model LLM router · Semantic cache & failover",
    program: `root = Topology("AI Agent Gateway", "OpenUI Lang Router · Gateway + Nebius GPU Pool", [gw, router, semCache, nebius, qdrant], [e1, e2, e3, e4], [dial, repRouter, brkCache, brkGpu], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 4500
$repRouter = 3
$flushCache = false
$gpuLimit = false
gw = ServiceNode("gw", "Edge Auth & Rate Limit", "gateway", 2, 40000, 9, 220)
router = ServiceNode("router", "OpenUI Stream Router", "api", $repRouter, 4500, 18, 210)
semCache = DataNode("semCache", "Redis Semantic Cache", "redis", 2, 85000, 3, 0.48, 260)
nebius = ServiceNode("nebius", "Nebius Token Factory", "llm", 4, 1400, 190, 920)
qdrant = DataNode("qdrant", "Vector Knowledge DB", "vector_db", 2, 16000, 16, 0, 410)
e1 = Edge("gw", "router", "stream", 1.0, "exp_backoff", false)
e2 = Edge("router", "semCache", "tcp", 1.0, "none", false)
e3 = Edge("semCache", "nebius", "http", 1.0, "exp_backoff", false)
e4 = Edge("router", "qdrant", "grpc", 0.45, "none", false)
dial = TrafficDial("rps", "Agent Stream Traffic (RPS)", 500, 60000, 500, $rps)
repRouter = ReplicaControl("repRouter", "router", "Stream Router Pods", 1, 24, $repRouter)
brkCache = FaultBreaker("flushCache", "semCache", "cache_flush", "Flush Semantic Cache", $flushCache)
brkGpu = FaultBreaker("gpuLimit", "nebius", "rate_limit", "Nebius GPU Throttle", $gpuLimit)
mask = ($flushCache ? "semCache:cache_flush," : "") + ($gpuLimit ? "nebius:rate_limit" : "")
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 TTFT", "" + @Round(p99, 0), "ms", p99 > 800 ? "danger" : (p99 > 320 ? "warn" : "ok"))
mErr = MetricCard("Drop Rate", "" + @Round(err, 2), "%", err > 1 ? "danger" : "ok")
mCost = MetricCard("Token + GPU Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("Token Stream P99 Scope", p99, err, 600)
alert = err > 1 || p99 > 800 ? FaultCallout("danger", "Inference Bottleneck on " + @BottleneckNode($rps, mask), "GPU pool saturated or cache cold.", "⚡ Add Failover & Batching", @ToAssistant("Add a fallback LLM pool, Kafka async queue, and circuit breaker to prevent inference starvation", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`,
    hardenPatch: `root = Topology("AI Agent Gateway", "Hardened · Multi-Provider Failover + Async Queue + Circuit Breakers", [gw, router, semCache, nebius, fallbackLlm, qdrant], [e1, e2, e3a, e3b, e4], [dial, repRouter, brkCache, brkGpu], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
semCache = DataNode("semCache", "Redis Semantic Cache", "redis", 3, 120000, 3, 0.72, 340)
nebius = ServiceNode("nebius", "Nebius Token Factory", "llm", 8, 2000, 175, 920)
fallbackLlm = ServiceNode("fallbackLlm", "OpenUI Gateway Failover", "llm", 4, 3000, 210, 680)
e3a = Edge("semCache", "nebius", "http", 0.7, "exp_backoff", true)
e3b = Edge("semCache", "fallbackLlm", "http", 0.3, "exp_backoff", true)
e4 = Edge("router", "qdrant", "grpc", 0.45, "none", true)`,
  },
  {
    id: "stripe-checkout",
    name: "Stripe Checkout",
    badge: "FINTECH",
    tagline: "Idempotent payments · Ledger + webhook brownout",
    program: `root = Topology("Global Checkout Pipeline", "Idempotent payment processing & ledger", [gw, auth, payApi, ledger, fraud], [e1, e2, e3, e4], [dial, repPay, brkFraud, brkLedger], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 8500
$repPay = 4
$fraudLag = false
$ledgerCrash = false
gw = ServiceNode("gw", "Edge WAF & Gateway", "gateway", 2, 50000, 9, 280)
auth = ServiceNode("auth", "Idempotency & Auth", "auth", 3, 22000, 10, 210)
payApi = ServiceNode("payApi", "Payment Orchestrator", "api", $repPay, 4500, 25, 290)
ledger = DataNode("ledger", "Ledger Postgres", "postgres", 1, 11000, 14, 0, 1100)
fraud = ServiceNode("fraud", "ML Fraud Scoring", "external", 2, 12000, 65, 340)
e1 = Edge("gw", "auth", "http", 1.0, "none", false)
e2 = Edge("auth", "payApi", "grpc", 1.0, "exp_backoff", false)
e3 = Edge("payApi", "ledger", "sql", 1.0, "fixed", false)
e4 = Edge("payApi", "fraud", "grpc", 0.9, "exp_backoff", false)
dial = TrafficDial("rps", "Checkout Traffic (RPS)", 500, 80000, 500, $rps)
repPay = ReplicaControl("repPay", "payApi", "Orchestrator Replicas", 1, 28, $repPay)
brkFraud = FaultBreaker("fraudLag", "fraud", "latency", "Fraud API +1.8s Lag", $fraudLag)
brkLedger = FaultBreaker("ledgerCrash", "ledger", "crash", "Kill Ledger Primary", $ledgerCrash)
mask = ($fraudLag ? "fraud:latency," : "") + ($ledgerCrash ? "ledger:crash" : "")
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 Checkout", "" + @Round(p99, 0), "ms", p99 > 600 ? "danger" : (p99 > 250 ? "warn" : "ok"))
mErr = MetricCard("Failed Tx", "" + @Round(err, 2), "%", err > 0.5 ? "danger" : "ok")
mCost = MetricCard("Monthly Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("Checkout Latency Scope", p99, err, 350)
alert = err > 0.5 || p99 > 600 ? FaultCallout("danger", "Payment Stall on " + @BottleneckNode($rps, mask), "Retry amplification or blocking ML fraud call.", "⚡ Isolate & Add Kafka DLQ", @ToAssistant("Add Kafka outbox queue, circuit breaker on Fraud ML, and read-through Redis idempotency cache", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`,
    hardenPatch: `root = Topology("Global Checkout Pipeline", "Hardened · Circuit-Broken Fraud + Kafka Outbox + Redis", [gw, auth, payApi, redis, kafka, ledger, fraud], [e1, e2, e2r, e3a, e3b, e4], [dial, repPay, brkFraud, brkLedger], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
payApi = ServiceNode("payApi", "Payment Orchestrator", "api", 8, 4500, 25, 290)
redis = DataNode("redis", "Redis Idempotency", "redis", 2, 140000, 2, 0.8, 280)
kafka = DataNode("kafka", "Kafka Settlement Log", "kafka", 3, 95000, 6, 0, 420)
e2r = Edge("auth", "redis", "tcp", 0.7, "none", true)
e3a = Edge("payApi", "kafka", "async", 1.0, "exp_backoff", true)
e3b = Edge("kafka", "ledger", "sql", 0.5, "exp_backoff", true)
e4 = Edge("payApi", "fraud", "grpc", 0.9, "exp_backoff", true)`,
  },
  {
    id: "startup-hn",
    name: "Startup MVP (HN #1)",
    badge: "CLASSIC FIRE",
    tagline: "Single monolith + Postgres hitting Hacker News front page",
    program: `root = Topology("Startup MVP on HN #1", "Single monolith + uncached Postgres", [gw, mono, db], [e1, e2], [dial, repMono, brkLoss, brkDb], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 6500
$repMono = 1
$pktLoss = false
$killDb = false
gw = ServiceNode("gw", "Reverse Proxy", "gateway", 1, 18000, 12, 60)
mono = ServiceNode("mono", "Next.js Monolith", "api", $repMono, 4200, 34, 95)
db = DataNode("db", "Single Postgres", "postgres", 1, 5000, 20, 0, 240)
e1 = Edge("gw", "mono", "http", 1.0, "fixed", false)
e2 = Edge("mono", "db", "sql", 1.0, "fixed", false)
dial = TrafficDial("rps", "HN Traffic Surge (RPS)", 500, 75000, 500, $rps)
repMono = ReplicaControl("repMono", "mono", "Monolith Containers", 1, 20, $repMono)
brkLoss = FaultBreaker("pktLoss", "mono", "packet_loss", "35% Packet Loss", $pktLoss)
brkDb = FaultBreaker("killDb", "db", "crash", "OOM Kill Postgres", $killDb)
mask = ($pktLoss ? "mono:packet_loss," : "") + ($killDb ? "db:crash" : "")
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 Latency", "" + @Round(p99, 0), "ms", p99 > 600 ? "danger" : (p99 > 200 ? "warn" : "ok"))
mErr = MetricCard("5xx Drops", "" + @Round(err, 2), "%", err > 1 ? "danger" : "ok")
mCost = MetricCard("Monthly Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("HN Hug of Death Scope", p99, err, 400)
alert = err > 1 || p99 > 600 ? FaultCallout("danger", "Site Down: " + @BottleneckNode($rps, mask), "Monolith & Postgres melted under HN traffic.", "⚡ Survive Hacker News!", @ToAssistant("Add Cloudflare CDN, Redis cache, auto-scaled API pods, and Postgres read replica", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`,
    hardenPatch: `root = Topology("Startup MVP on HN #1", "Hardened · Edge CDN + Redis + Auto-Scaled API + Read Replica", [cdn, gw, mono, redis, db, dbRead], [e0, e1, e2a, e2b, e2c], [dial, repMono, brkLoss, brkDb], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
cdn = ServiceNode("cdn", "Edge CDN Cache", "cdn", 1, 250000, 6, 120)
gw = ServiceNode("gw", "Reverse Proxy", "gateway", 2, 60000, 8, 90)
mono = ServiceNode("mono", "Next.js API Cluster", "api", 8, 5200, 24, 95)
redis = DataNode("redis", "Upstash Redis", "redis", 2, 160000, 2, 0.85, 190)
dbRead = DataNode("dbRead", "Postgres Replica", "postgres", 2, 18000, 15, 0, 320)
e0 = Edge("cdn", "gw", "http", 1.0, "none", true)
e1 = Edge("gw", "mono", "http", 1.0, "exp_backoff", true)
e2a = Edge("mono", "redis", "tcp", 0.85, "none", true)
e2b = Edge("redis", "dbRead", "sql", 0.15, "none", false)
e2c = Edge("mono", "db", "sql", 0.15, "none", true)`,
  },
  {
    id: "uber-dispatch",
    name: "Uber Geo-Dispatch",
    badge: "REALTIME",
    tagline: "High-frequency location pings · Kafka + Redis Geo",
    program: `root = Topology("Uber Geo-Dispatch", "Driver telemetry & rider matching engine", [gw, match, geoRedis, kafka, worker, db], [e1, e2, e3, e4, e5], [dial, repMatch, brkGeo, brkKafka], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 24000
$repMatch = 5
$flushGeo = false
$kafkaLag = false
gw = ServiceNode("gw", "WebSocket Edge", "gateway", 3, 60000, 8, 420)
match = ServiceNode("match", "Dispatch Matcher", "api", $repMatch, 8000, 16, 280)
geoRedis = DataNode("geoRedis", "Redis Geo Index", "redis", 3, 190000, 2, 0.82, 390)
kafka = DataNode("kafka", "Kafka Location Stream", "kafka", 3, 120000, 5, 0, 480)
worker = ServiceNode("worker", "ETA & Surge Worker", "worker", 4, 9000, 18, 220)
db = DataNode("db", "Trip Postgres", "postgres", 2, 18000, 14, 0, 880)
e1 = Edge("gw", "match", "grpc", 1.0, "none", true)
e2 = Edge("match", "geoRedis", "tcp", 0.75, "none", true)
e3 = Edge("match", "kafka", "async", 0.6, "exp_backoff", false)
e4 = Edge("kafka", "worker", "stream", 1.0, "none", false)
e5 = Edge("worker", "db", "sql", 0.35, "exp_backoff", false)
dial = TrafficDial("rps", "GPS Ping Rate (RPS)", 2000, 150000, 2000, $rps)
repMatch = ReplicaControl("repMatch", "match", "Matcher Pods", 1, 32, $repMatch)
brkGeo = FaultBreaker("flushGeo", "geoRedis", "cache_flush", "Flush Geo Cache", $flushGeo)
brkKafka = FaultBreaker("kafkaLag", "kafka", "latency", "Kafka Broker Stall", $kafkaLag)
mask = ($flushGeo ? "geoRedis:cache_flush," : "") + ($kafkaLag ? "kafka:latency" : "")
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 Match", "" + @Round(p99, 0), "ms", p99 > 350 ? "danger" : (p99 > 150 ? "warn" : "ok"))
mErr = MetricCard("Drop Rate", "" + @Round(err, 2), "%", err > 1 ? "danger" : "ok")
mCost = MetricCard("Monthly Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("Dispatch P99 Scope", p99, err, 250)
alert = err > 1 || p99 > 350 ? FaultCallout("danger", "Dispatch Lag on " + @BottleneckNode($rps, mask), "Geo-index miss or stream backpressure.", "⚡ Harden Dispatch Mesh", @ToAssistant("Scale ETA workers, add circuit breakers on Postgres writes, and replicate Geo Redis", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`,
    hardenPatch: `root = Topology("Uber Geo-Dispatch", "Hardened · Sharded Geo + Scaled Workers + Circuit Breakers", [gw, match, geoRedis, kafka, worker, db], [e1, e2, e3, e4, e5], [dial, repMatch, brkGeo, brkKafka], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
match = ServiceNode("match", "Dispatch Matcher", "api", 10, 8000, 16, 280)
worker = ServiceNode("worker", "ETA & Surge Worker", "worker", 8, 9000, 18, 220)
e3 = Edge("match", "kafka", "async", 0.6, "exp_backoff", true)
e5 = Edge("worker", "db", "sql", 0.35, "exp_backoff", true)`,
  },
  {
    id: "url-shortener",
    name: "URL Shortener (100:1)",
    badge: "INTERVIEW CLASSIC",
    tagline: "Read-heavy redirect mesh · Edge CDN + Redis + S3",
    program: `root = Topology("URL Shortener (100:1 R/W)", "Global redirect & analytics pipeline", [cdn, gw, api, redis, db, s3], [e1, e2, e3, e4, e5], [dial, repApi, brkRedis, brkDb], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
$rps = 32000
$repApi = 3
$flushRedis = false
$killDb = false
cdn = ServiceNode("cdn", "Anycast Edge CDN", "cdn", 1, 300000, 5, 390)
gw = ServiceNode("gw", "Redirect Router", "gateway", 2, 90000, 7, 210)
api = ServiceNode("api", "Shortlink Service", "api", $repApi, 12000, 10, 150)
redis = DataNode("redis", "Redis Key Cache", "redis", 2, 220000, 2, 0.92, 290)
db = DataNode("db", "Postgres Shards", "postgres", 2, 16000, 14, 0, 620)
s3 = DataNode("s3", "Clickhouse / S3 Logs", "s3", 1, 90000, 22, 0, 180)
e1 = Edge("cdn", "gw", "http", 1.0, "none", true)
e2 = Edge("gw", "api", "http", 1.0, "none", true)
e3 = Edge("api", "redis", "tcp", 0.95, "none", true)
e4 = Edge("redis", "db", "sql", 1.0, "none", false)
e5 = Edge("api", "s3", "async", 0.4, "none", true)
dial = TrafficDial("rps", "Redirect Load (RPS)", 2000, 200000, 2000, $rps)
repApi = ReplicaControl("repApi", "api", "Shortlink Pods", 1, 24, $repApi)
brkRedis = FaultBreaker("flushRedis", "redis", "cache_flush", "Evict Hot Link Cache", $flushRedis)
brkDb = FaultBreaker("killDb", "db", "crash", "Kill Postgres Shards", $killDb)
mask = ($flushRedis ? "redis:cache_flush," : "") + ($killDb ? "db:crash" : "")
p99 = @P99Latency($rps, mask)
err = @ErrorRate($rps, mask)
cost = @MonthlyCost($rps, mask)
sla = @SLABudgetLeft($rps, mask)
mP99 = MetricCard("P99 Redirect", "" + @Round(p99, 0), "ms", p99 > 250 ? "danger" : (p99 > 90 ? "warn" : "ok"))
mErr = MetricCard("Error Rate", "" + @Round(err, 2), "%", err > 1 ? "danger" : "ok")
mCost = MetricCard("Monthly Burn", "$" + @Round(cost, 0), "/mo", "neutral")
mSla = MetricCard("99.99% Budget", sla, "", err > 0.1 ? "danger" : "ok")
scope = LatencyScope("Redirect Latency Scope", p99, err, 150)
alert = err > 1 || p99 > 250 ? FaultCallout("danger", "Cache Miss Stampede at " + @BottleneckNode($rps, mask), "Cold cache flooding Postgres shards.", "⚡ Add Multi-Tier Read Replicas", @ToAssistant("Add Postgres read replicas and circuit-breaker fallback on Redis miss", {rps: $rps})) : null
btnGauntlet = FixButton("Run 5-Stage Chaos Gauntlet", "primary", @RunGauntlet())`,
    hardenPatch: `root = Topology("URL Shortener (100:1 R/W)", "Hardened · Multi-AZ Redis + DB Replicas + Circuit Breaker", [cdn, gw, api, redis, db, dbRead, s3], [e1, e2, e3, e4a, e4b, e5], [dial, repApi, brkRedis, brkDb], [mP99, mErr, mCost, mSla, scope, alert, btnGauntlet])
redis = DataNode("redis", "Redis Key Cache", "redis", 4, 240000, 2, 0.95, 390)
dbRead = DataNode("dbRead", "Postgres Read Shards", "postgres", 3, 24000, 12, 0, 580)
e4a = Edge("redis", "dbRead", "sql", 0.85, "none", true)
e4b = Edge("redis", "db", "sql", 0.15, "none", true)`,
  },
];
