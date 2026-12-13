import {
  createLibrary,
  createParser,
  defineComponent,
  generateSystemPrompt,
} from "@openuidev/lang-core";
import { z } from "zod/v4";
import {
  DataNodeProps,
  EdgeProps,
  FAULTLINE_ACTIONS,
  FAULTLINE_COMPONENT_GROUPS,
  FAULTLINE_FUNCTIONS,
  FaultBreakerProps,
  FaultCalloutProps,
  FixButtonProps,
  LatencyScopeProps,
  MetricCardProps,
  ReplicaControlProps,
  ServiceNodeProps,
  TrafficDialProps,
} from "./schemas";

const stub = () => null;

const ServiceNodeSpec = defineComponent({
  name: "ServiceNode",
  description: "Compute/edge/external service node in the architecture",
  props: ServiceNodeProps,
  component: stub,
});

const DataNodeSpec = defineComponent({
  name: "DataNode",
  description: "Cache, queue, database, object store, or vector store node",
  props: DataNodeProps,
  component: stub,
});

const EdgeSpec = defineComponent({
  name: "Edge",
  description: "Directed request/data link between two node IDs",
  props: EdgeProps,
  component: stub,
});

const TrafficDialSpec = defineComponent({
  name: "TrafficDial",
  description: "Interactive RPS load slider/dial bound to a $variable",
  props: TrafficDialProps,
  component: stub,
});

const FaultBreakerSpec = defineComponent({
  name: "FaultBreaker",
  description: "Physical chaos toggle switch that injects a failure on targetId",
  props: FaultBreakerProps,
  component: stub,
});

const ReplicaControlSpec = defineComponent({
  name: "ReplicaControl",
  description: "Interactive horizontal replica stepper bound to a $variable",
  props: ReplicaControlProps,
  component: stub,
});

const MetricCardSpec = defineComponent({
  name: "MetricCard",
  description: "Live KPI telemetry tile (P99, Error Rate, Monthly Burn, SLA)",
  props: MetricCardProps,
  component: stub,
});

const LatencyScopeSpec = defineComponent({
  name: "LatencyScope",
  description: "60fps rolling oscilloscope plotting P99 latency & error rate",
  props: LatencyScopeProps,
  component: stub,
});

const FaultCalloutSpec = defineComponent({
  name: "FaultCallout",
  description: "Conditional alert card with optional 1-click Auto-Harden action",
  props: FaultCalloutProps,
  component: stub,
});

const FixButtonSpec = defineComponent({
  name: "FixButton",
  description: "Action button triggering custom @Actions or @ToAssistant patches",
  props: FixButtonProps,
  component: stub,
});

export const TopologySpecProps = z.object({
  title: z.string(),
  subtitle: z.string(),
  nodes: z.array(z.union([ServiceNodeSpec.ref, DataNodeSpec.ref])),
  edges: z.array(EdgeSpec.ref),
  controls: z.array(
    z.union([TrafficDialSpec.ref, FaultBreakerSpec.ref, ReplicaControlSpec.ref])
  ),
  telemetry: z.array(
    z.union([
      MetricCardSpec.ref,
      LatencyScopeSpec.ref,
      FaultCalloutSpec.ref,
      FixButtonSpec.ref,
    ])
  ),
});

const TopologySpec = defineComponent({
  name: "Topology",
  description: "Root Mission Control workspace compiling nodes, edges, controls, and telemetry",
  props: TopologySpecProps,
  component: stub,
});

export const specLibrary = createLibrary({
  root: "Topology",
  id: "faultline@1.0.0",
  components: [
    TopologySpec,
    ServiceNodeSpec,
    DataNodeSpec,
    EdgeSpec,
    TrafficDialSpec,
    FaultBreakerSpec,
    ReplicaControlSpec,
    MetricCardSpec,
    LatencyScopeSpec,
    FaultCalloutSpec,
    FixButtonSpec,
  ],
  componentGroups: FAULTLINE_COMPONENT_GROUPS,
  functions: FAULTLINE_FUNCTIONS,
  actions: FAULTLINE_ACTIONS,
});

export const specJSONSchema = specLibrary.toJSONSchema();
export const specPromptJSON = specLibrary.toSpec();

export function createSpecParser() {
  return createParser(specJSONSchema, specLibrary.root);
}

export { generateSystemPrompt };
