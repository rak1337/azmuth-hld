import type { NodeKind } from "@azmuth-hld/contracts";

/** Drawing staples, shared by the drawer and pointer picker; all kinds remain searchable. */
export const ESSENTIAL_COMPONENTS: readonly NodeKind[] = [
  "service", "database", "cache", "queue", "web_client", "api_gateway", "load_balancer", "object_storage",
];
