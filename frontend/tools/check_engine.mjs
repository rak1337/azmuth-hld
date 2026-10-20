import { URL } from "node:url";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { initSync, execute } from "../src/engine/generated/azmuth_engine.js";

initSync({ module: readFileSync(new URL("../src/engine/generated/azmuth_engine_bg.wasm", import.meta.url)) });
const graph = JSON.parse(readFileSync("backend/api/tests/fixtures/ui-002-example.json", "utf8"));
const fixture = JSON.parse(readFileSync("frontend/src/sim/fixtures/ui-002-example-simulate.json", "utf8"));
const capacity = JSON.parse(readFileSync("frontend/src/sim/fixtures/ui-004-example-capacity.json", "utf8"));
const cachedGraph = { ...graph, schema_version: "0.3.0", nodes: graph.nodes.map(node => node.id === "cdn" ? { ...node, kind: "cdn" } : node) };
const sharedWire = JSON.parse(readFileSync("frontend/src/sim/fixtures/link-bandwidth.json", "utf8"));
const outageFixture = JSON.parse(readFileSync("frontend/src/sim/fixtures/dependency-outage.json", "utf8"));
const outageGraph = { ...graph, nodes: graph.nodes.map(node => node.id === "api" ? { ...node, configuration: { ...node.configuration, replicas: 1 } } : node) };
const returnGraph = { ...graph,edges:[...graph.edges,{ id:"cache-origin",source:"cache",target:"cdn",relationship:"calls" },{ id:"cache-response",source:"cache",target:"api",relationship:"calls" }] };
const failoverGraph={ ...graph,nodes:[...graph.nodes,{ ...graph.nodes.find(node => node.id==='api'),id:'backup',label:'Backup API' }],edges:[...graph.edges,{ id:'cdn-backup',source:'cdn',target:'backup',relationship:'calls' },{ id:'backup-primary',source:'backup',target:'primary',relationship:'reads_from' }] };
const replicationGraph={ ...graph,edges:[...graph.edges,{ id:"replica-read",source:"api",target:"replica",relationship:"reads_from" },{ id:"replica-sync",source:"primary",target:"replica",relationship:"replicates_to" }] };
const shardGraph = { ...graph,nodes:graph.nodes.map(node => node.id === "primary" ? { ...node,configuration:{ ...node.configuration,shards:2 } } : node) };
const queueGraph={ ...graph,nodes:graph.nodes.filter(node => ['api','queue','worker'].includes(node.id)).map(node => ({ ...node,configuration:{ ...node.configuration,...(node.id==='api' ? { replicas:1 } : node.id==='worker' ? { concurrency:1 } : {}) } })),edges:graph.edges.filter(edge => ['publishes_to','consumes_from'].includes(edge.relationship)) };
const infrastructureGraph={ ...graph,nodes:graph.nodes.filter(node => ['api','primary','replica'].includes(node.id)),edges:[{ id:'app-write',source:'api',target:'primary',relationship:'writes_to' },{ id:'background-replication',source:'primary',target:'replica',relationship:'replicates_to' }] };
const ackGraph={ ...replicationGraph,nodes:[...outageGraph.nodes,{ ...graph.nodes.find(node => node.id==='replica'),id:'slow',label:'Slow replica' }],edges:[...replicationGraph.edges,{ id:'slow-sync',source:'primary',target:'slow',relationship:'replicates_to' }] };
const guardedReadGraph={ ...graph,nodes:['writer','api','primary','main','fast','outsider'].map(id => ({ id,kind:['writer','api'].includes(id) ? 'service' : 'database',label:id,configuration:{} })),edges:[['writer','writes_to','primary'],['api','reads_from','main'],['api','reads_from','fast'],['api','reads_from','primary'],['api','reads_from','outsider'],['primary','replicates_to','main'],['primary','replicates_to','fast']].map(([source,relationship,target],index) => ({ id:`guard-${index}`,source,relationship,target })) };
const hopLimitedGraph={ ...graph,nodes:['a','b'].map(id => ({ id,kind:'service',label:id,configuration:{} })),edges:[{ id:'cycle-ab',source:'a',target:'b',relationship:'calls' },{ id:'cycle-ba',source:'b',target:'a',relationship:'calls' }] };
const contentCacheGraph={ ...graph,schema_version:"0.3.0",nodes:graph.nodes.map(node => node.id==="cdn" ? { ...node,kind:"cdn" } : node) };
const contentCacheOnlyGraph={ ...contentCacheGraph,nodes:contentCacheGraph.nodes.filter(node => ["cdn","api"].includes(node.id)),edges:contentCacheGraph.edges.filter(edge => edge.source==="cdn" && edge.target==="api") };
const writeThroughFixture=JSON.parse(readFileSync("frontend/src/sim/fixtures/content-cache-write-through.json","utf8"));
const cacheTtlFixture=JSON.parse(readFileSync("frontend/src/sim/fixtures/content-cache-ttl.json","utf8"));
const visibilityFixture=JSON.parse(readFileSync("frontend/src/sim/fixtures/consumer-visibility-overlap.json","utf8"));
const visibilityGraph={ schema_version:"0.3.0",graph_id:"visibility-overlap",revision:"rev-1",nodes:[{ id:"api",kind:"service",label:"api",configuration:{} },{ id:"queue",kind:"queue",label:"queue",configuration:{} },{ id:"worker",kind:"worker",label:"worker",configuration:{ concurrency:2 } }],edges:[{ id:"publish",source:"api",target:"queue",relationship:"publishes_to" },{ id:"consume",source:"worker",target:"queue",relationship:"consumes_from" }],provenance:{ sources:[] } };
const writeBackGraph={"schema_version":"0.3.0","graph_id":"write-back","revision":"rev-1","nodes":[{"id":"api","label":"api","kind":"worker","configuration":{}},{"id":"cache","label":"cache","kind":"cache","configuration":{}},{"id":"db","label":"db","kind":"service","configuration":{}}],"edges":[{"id":"lookup","source":"api","target":"cache","relationship":"reads_from"},{"id":"origin","source":"cache","target":"db","relationship":"calls"}],"provenance":{"sources":[]}};
const writeBackFixture=JSON.parse(readFileSync("frontend/src/sim/fixtures/content-cache-write-back.json","utf8"));
const durableBrokerGraph={"schema_version":"0.3.0","graph_id":"durable-broker-restart","revision":"rev-1","nodes":[{"id":"api","kind":"service","label":"api","configuration":{}},{"id":"queue","kind":"queue","label":"queue","configuration":{}},{"id":"worker","kind":"worker","label":"worker","configuration":{}}],"edges":[{"id":"publish","source":"api","target":"queue","relationship":"publishes_to"},{"id":"consume","source":"worker","target":"queue","relationship":"consumes_from"}],"provenance":{"sources":[]}};
const durableBrokerFixture=JSON.parse(readFileSync("frontend/src/sim/fixtures/durable-broker-restart.json","utf8"));
const volatileBrokerGraph={"schema_version":"0.3.0","graph_id":"volatile-broker-loss","revision":"rev-1","nodes":[{"id":"api","kind":"service","label":"api","configuration":{}},{"id":"queue","kind":"queue","label":"queue","configuration":{}},{"id":"worker","kind":"worker","label":"worker","configuration":{}}],"edges":[{"id":"publish","source":"api","target":"queue","relationship":"publishes_to"},{"id":"consume","source":"worker","target":"queue","relationship":"consumes_from"}],"provenance":{"sources":[]}};
const volatileBrokerFixture=JSON.parse(readFileSync("frontend/src/sim/fixtures/volatile-broker-queued.json","utf8"));
const requests = [
  ["simulate",{ graph:volatileBrokerGraph,run:volatileBrokerFixture.result.model.run }],
  ["simulate",{ graph:durableBrokerGraph,run:durableBrokerFixture.result.model.run }],
  ["simulate",{ graph:durableBrokerGraph,run:{ ...durableBrokerFixture.result.model.run,id:"durable-broker-sync",workloads:durableBrokerFixture.result.model.run.workloads.map(workload => ({ ...workload,async_handoff:undefined,consumer_ack_delay_ms:undefined,consumer_visibility_ms:undefined,consumer_redelivery:undefined })) } }],
  ["simulate",{ graph:writeBackGraph,run:writeBackFixture.result.model.run }],
  ["simulate",{ graph:writeBackGraph,run:{ ...writeBackFixture.result.model.run,id:"write-back-entry",workloads:writeBackFixture.result.model.run.workloads.map(workload => ({ ...workload,path:workload.path.slice(1) })) } }],
  ["simulate",{ graph:visibilityGraph,run:visibilityFixture.result.model.run }],
  ...["before","after"].map(phase => ["simulate",{ graph:contentCacheOnlyGraph,run:JSON.parse(readFileSync(`frontend/src/sim/fixtures/cache-capacity-${phase}.json`,"utf8")).result.model.run }]),
  ["simulate",{ graph:contentCacheOnlyGraph,run:writeThroughFixture.result.model.run }],
  ["simulate",{ graph:contentCacheGraph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/content-cache-warm.json","utf8")).result.model.run }],
  ["simulate",{ graph:contentCacheGraph,run:{ ...cacheTtlFixture.result.model.run,workloads:cacheTtlFixture.result.model.run.workloads.map(workload => ({ ...workload,id:"cached-ttl" })) } }],
  ["simulate",{ graph:hopLimitedGraph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/hop-limited.json","utf8")).result.model.run }],
  ["capacity",{ graph:hopLimitedGraph,run:{ ...capacity.result.run,id:'hop-limited-capacity',ingress:['a'],max_hops:4,duration_ms:1000 },sweep:{ kind:'range',start:{ value:1,unit:'per_second' },step:{ value:1,unit:'per_second' },count:2 },analysis:capacity.result.analysis }],
  ["simulate",{ graph:guardedReadGraph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/guarded-read-failover.json","utf8")).result.model.run }],
  ...['consumer-redelivery','consumer-redelivery-exhausted','consumer-redelivery-deadline'].map(name => ["simulate",{ graph:queueGraph,run:JSON.parse(readFileSync(`frontend/src/sim/fixtures/${name}.json`,"utf8")).result.model.run }]),
  ...['consumer-ack','consumer-ack-deadline','consumer-ack-pending','consumer-ack-timeout'].map(name => ["simulate",{ graph:queueGraph,run:JSON.parse(readFileSync(`frontend/src/sim/fixtures/${name}.json`,"utf8")).result.model.run }]),
  ["simulate",{ graph:{ ...graph,nodes:graph.nodes.filter(node => ['api','primary'].includes(node.id)).map(node => node.id==='api' ? { ...node,configuration:{ ...node.configuration,replicas:1 } } : node),edges:graph.edges.filter(edge => edge.source==='api' && edge.target==='primary') },run:JSON.parse(readFileSync("frontend/src/sim/fixtures/admission-backpressure.json","utf8")).result.model.run }],
  ...[1,2].map((replicas,index) => ["simulate",{ graph:{ ...graph,nodes:graph.nodes.map(node => node.id==='api' ? { ...node,configuration:{ ...node.configuration,replicas } } : node) },run:JSON.parse(readFileSync(`frontend/src/sim/fixtures/mixed-scaling-${index===0 ? 'before' : 'after'}.json`,"utf8")).result.model.run }]),
  ["simulate",{ graph:queueGraph,run:{ ...fixture.result.model.run,duration_ms:30,service_ms:[["service",1],["queue",1],["worker",10]],workloads:[{ id:"async-jobs",path:["api","queue","worker"],async_handoff:"queue",synchronous_callers:["api"],arrival_interval_ms:3,duration_ms:6 }] } }],
  ...["write-ack","write-ack-deadline","write-ack-pending"].map(name => ["simulate",{ graph:ackGraph,run:JSON.parse(readFileSync(`frontend/src/sim/fixtures/${name}.json`,"utf8")).result.model.run }]),
  ["simulate",{ graph:replicationGraph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/keyed-replication.json","utf8")).result.model.run }],
  ["simulate",{ graph:{ ...returnGraph,nodes:outageGraph.nodes },run:JSON.parse(readFileSync("frontend/src/sim/fixtures/retained-return.json","utf8")).result.model.run }],
  ["simulate",{ graph:outageGraph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/synchronous-caller.json","utf8")).result.model.run }],
  ["simulate",{ graph:infrastructureGraph,run:{ ...fixture.result.model.run,id:'infrastructure-wires',duration_ms:40,arrival_interval_ms:10,service_ms:[['service',1],['database',2]],workloads:[] } }],
  ["simulate",{ graph:queueGraph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/queue-delivery.json","utf8")).result.model.run }],
  ["simulate",{ graph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/circuit-breaker.json","utf8")).result.model.run }],
  ["simulate",{ graph:failoverGraph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/failover.json","utf8")).result.model.run }],
  ["simulate",{ graph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/read-retry.json","utf8")).result.model.run }],
  ["simulate",{ graph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/retry-deadline.json","utf8")).result.model.run }],
  ["simulate",{ graph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/transit-deadline.json","utf8")).result.model.run }],
  ["simulate",{ graph,run:JSON.parse(readFileSync("frontend/src/sim/fixtures/service-deadline.json","utf8")).result.model.run }],
  ["simulate",{ graph:replicationGraph,run:{ ...fixture.result.model.run,duration_ms:25,service_ms:[["service",0],["database",1]],workloads:[
    { id:"replica-write",operation:"write",path:["api","primary"],arrival_interval_ms:100,duration_ms:1,replication:[{ primary:"primary",replica:"replica",lag_ms:10 }] },
    { id:"replica-read",operation:"read",path:["api","replica"],arrival_interval_ms:5,duration_ms:20 },
  ] } }],
  ["simulate",{ graph:shardGraph,run:{ ...fixture.result.model.run,workloads:[{ id:"partitioned",partition_key:"hot",path:["api","primary"],arrival_interval_ms:5,duration_ms:40 }] } }],
  ["simulate",{ graph:returnGraph,run:{ ...fixture.result.model.run,workloads:[{ id:"cache-return",link_delays:[{ from:"cache",to:"api",latency_ms:10,payload_bytes:1000,bandwidth_bytes_per_sec:100000 }],path:["api","cache","cdn","api"],arrival_interval_ms:20,duration_ms:40,cache_rules:[{ node_id:"cache",hit_permille:1000,hit_return_to:"api" }] }] } }],
  ["simulate",{ graph:outageGraph,run:{ ...fixture.result.model.run,service_ms:[["service",20]],workloads:[{ id:"queue-deadline",path:["api","primary"],arrival_interval_ms:10,duration_ms:40,queue_timeout_ms:5 }] } }],
  ["simulate", { graph: outageGraph, run: outageFixture.result.model.run }],
  ["simulate", { graph, run: sharedWire.result.model.run }],
  ["simulate", { graph: cachedGraph, run: { ...fixture.result.model.run, workloads: [{ id: "cdn-read", path: ["cdn", "api", "primary"], arrival_interval_ms: 20, duration_ms: 1000, cache_rules: [{ node_id: "cdn", hit_permille: 1000 }] }] } }],
  ["simulate", { graph, run: { ...fixture.result.model.run, workloads: [
    { id: "read", path: ["api", "cache"], arrival_interval_ms: 10, duration_ms: 1000, traffic_windows: [{ start_ms: 250, end_ms: 500, arrival_interval_ms: 5 }] },
    { id: "write", path: ["api", "primary"], arrival_interval_ms: 20, duration_ms: 1000 },
  ] } }],
  ["simulate", { graph, run: { ...fixture.result.model.run, workloads: [{ id: "remote", path: ["cdn", "api"], arrival_interval_ms: 20, duration_ms: 1000, link_delays: [{ from: "cdn", to: "api", latency_ms: 20 }] }] } }],
  ["simulate", { graph, run: fixture.result.model.run }],
  ["capacity", { graph, run: capacity.result.run, sweep: capacity.result.sweep, analysis: capacity.result.analysis }],
  ["simulate", {}],
  ["capacity", {}],
];
const barrier=JSON.parse(JSON.stringify(requests.find(([,request]) => request.run?.workloads?.[0]?.id === "replica-write")[1]));
barrier.run.workloads[0].id="barrier-write";
barrier.run.workloads[1].read_consistency="primary_at_arrival";
requests.push(["simulate",barrier]);
const readQuorum=JSON.parse(JSON.stringify(barrier));
readQuorum.run.workloads[0].id='quorum-write';
readQuorum.run.workloads[1].id='quorum-read';
readQuorum.run.workloads[1].read_quorum_copies=2;
requests.push(["simulate",readQuorum]);

const pooled=JSON.parse(JSON.stringify(requests.find(([,request]) => request.run?.workloads?.[0]?.id === "partitioned")[1]));
pooled.run.workloads[0].id="pooled";
delete pooled.run.workloads[0].partition_key;
pooled.run.workloads[0].sharded=true;
requests.push(["simulate",pooled]);
const distributed=JSON.parse(JSON.stringify(requests.find(([,request]) => request.run?.workloads?.[0]?.id === "partitioned")[1]));
distributed.run.workloads[0].id="distributed";
delete distributed.run.workloads[0].partition_key;
distributed.run.workloads[0].partition_key_space=64;
requests.push(["simulate",distributed]);
for (const share of [0,800,1000]) {
  const hot=JSON.parse(JSON.stringify(distributed));
  hot.run.duration_ms=200;
  hot.run.service_ms=[["service",0],["database",0]];
  hot.run.workloads[0]={ ...hot.run.workloads[0],id:"hot-key",duration_ms:200,arrival_interval_ms:1,partition_hot_key_permille:share };
  requests.push(["simulate",hot]);
}
const cacheOnly=JSON.parse(JSON.stringify(requests.find(([,request]) => request.run?.workloads?.[0]?.id === "cached-read")[1]));
cacheOnly.graph.nodes=cacheOnly.graph.nodes.filter(node => ["cdn","api"].includes(node.id));
cacheOnly.graph.edges=cacheOnly.graph.edges.filter(edge => edge.source==="cdn" && edge.target==="api");
cacheOnly.run.workloads[0].id="cached-no-db";
cacheOnly.run.workloads[0].path=["cdn","api"];
requests.push(["simulate",cacheOnly]);
const cacheTtlOnly=JSON.parse(JSON.stringify(cacheOnly));
cacheTtlOnly.run.workloads[0].id="cached-ttl-no-db";
cacheTtlOnly.run.workloads[0].cache_rules[0].ttl_ms=10;
requests.push(["simulate",cacheTtlOnly]);
const cacheWrite = JSON.parse(JSON.stringify(requests.find(([,request]) => request.run?.workloads?.[0]?.id === "cache-return")[1]));
cacheWrite.run.workloads[0].id = "cache-write";
cacheWrite.run.workloads[0].operation = "write";
requests.push(["simulate",cacheWrite]);
for (const factor of [0.5,1,2,4]) {
  requests.push(["simulate", { graph,run:{ ...fixture.result.model.run,workloads:[
    { id:"mix-read",path:["api","cache"],arrival_interval_ms:Math.ceil(10/factor),duration_ms:1000,traffic_windows:[{ start_ms:250,end_ms:500,arrival_interval_ms:Math.ceil(5/factor) }] },
    { id:"mix-write",path:["api","primary"],arrival_interval_ms:Math.ceil(20/factor),duration_ms:1000 },
  ] } }]);
}
const physicalReadGraph={schema_version:"0.3.0",graph_id:"physical-read",revision:"rev-1",nodes:["api","primary","replica"].map(id => ({id,label:id,kind:id==="api"?"service":"database",configuration:{}})),edges:[{id:"read-primary",source:"api",target:"primary",relationship:"reads_from"},{id:"read-replica",source:"api",target:"replica",relationship:"reads_from"},{id:"replication",source:"primary",target:"replica",relationship:"replicates_to"}],provenance:{sources:[]}};
for (const [required,outage,deadline] of [[1,false,null],[2,false,null],[1,true,null],[2,true,null],[2,false,2],[2,false,5],[2,false,7],[2,false,10]]) {
  requests.push(["simulate",{graph:physicalReadGraph,run:{...fixture.result.model.run,id:"physical-read",duration_ms:30,jitter_ms:0,service_ms:[["service",1],["database",2]],workloads:[{id:"read",path:["api","primary"],operation:"read",arrival_interval_ms:100,duration_ms:1,deadline_ms:deadline,outages:outage?[{node_id:"primary",start_ms:0,end_ms:20}]:[],replication:[{primary:"primary",replica:"replica",lag_ms:0}],physical_read_quorum:{targets:["primary","replica"],required_replies:required,response_payload_bytes:0},link_delays:[{from:"api",to:"primary",latency_ms:3},{from:"api",to:"replica",latency_ms:5}]}]}}]);
}
const mixedReadPolicies=JSON.parse(JSON.stringify(requests.find(([,request]) => request.run?.id==='physical-read' && request.run.workloads[0].physical_read_quorum.required_replies===1 && !request.run.workloads[0].deadline_ms && !request.run.workloads[0].outages.length)[1]));
mixedReadPolicies.run.id='mixed-read-policies';
mixedReadPolicies.run.workloads.push({id:'logical-barrier',path:['api','primary'],operation:'read',read_quorum_copies:1,arrival_interval_ms:100,duration_ms:1});
requests.push(['simulate',mixedReadPolicies]);
const sharedQuorumGraph={...physicalReadGraph,graph_id:"quorum-shared-workers",nodes:[...physicalReadGraph.nodes,{id:"blocker",label:"blocker",kind:"worker",configuration:{}}],edges:[...physicalReadGraph.edges,{id:"blocker-read",source:"blocker",target:"replica",relationship:"reads_from"}]};
for (const name of ["quorum-overlap","quorum-overlap-deadline","quorum-two-replies"]) {
  requests.push(["simulate",{graph:sharedQuorumGraph,run:JSON.parse(readFileSync(`frontend/src/sim/fixtures/${name}.json`,"utf8")).result.model.run}]);
}
for (const phase of ["before","after"]) {
  requests.push(["simulate",{graph:physicalReadGraph,run:JSON.parse(readFileSync(`frontend/src/sim/fixtures/reply-bandwidth-${phase}.json`,"utf8")).result.model.run}]);
}
for (const [operation, request] of requests) {
  const body = JSON.stringify(request);
  const native = JSON.parse(execFileSync("cargo", ["run", "--quiet", "-p", "azmuth-hld-engine", "--example", "execute", "--", operation], { input: body, maxBuffer: 20_000_000 }).toString());
  const browser = JSON.parse(execute(operation, body));
  assert.deepEqual(browser, native, `${operation} native/browser parity`);
  if (request.run?.id === "volatile-broker-queued") {
    assert.equal(browser.outcome,"completed");
    assert.equal(browser.result.network.completed,0);
    assert.equal(browser.result.network.rejected,2);
    const broker=browser.result.workloads[0].async_handoff;
    assert.equal(broker.broker_restarts.message_losses,2);
    assert.equal(broker.broker_restarts.orphaned_completions,2);
    assert.equal(broker.broker_restarts.ignored_acks,2);
    assert.equal(browser.result.stations.find(station => station.station_id==='worker').busy_ms,20);
  }

  if (request.run?.id === "durable-broker-sync") {
    assert.equal(browser.outcome,"completed");
    assert.equal(browser.result.network.completed,1);
    assert.equal(browser.result.workloads[0].async_handoff,undefined);
    const queue=browser.result.stations.find(station => station.station_id==='queue');
    assert.equal(queue.broker_restarts.crashes,1);
    assert.equal(queue.broker_retained,undefined);
    assert.ok(browser.result.trace.some(event => event.kind==='journey_end' && event.time_ms===3));
  }
  if (request.run?.id === "durable-broker-restart") {
    assert.equal(browser.outcome,"completed");
    const broker=browser.result.workloads[0].async_handoff;
    assert.deepEqual(broker.broker_restarts,{ crashes:1,recoveries:1,message_survivals:1,interrupted_visits:0,message_losses:0,orphaned_completions:0,ignored_acks:0 });
    assert.equal(broker.broker_retained,0);
    assert.equal(browser.result.network.ingress_arrivals,1);
    assert.ok(browser.result.trace.some(event => event.kind==='journey_end' && event.time_ms===12));
  }

  if (request.run?.id === "write-back" || request.run?.id === "write-back-entry") {
    assert.equal(browser.outcome,"completed");
    const cache=browser.result.stations.find(station => station.station_id==='cache').cache;
    assert.deepEqual(cache.write_back,{ accepted:1,pending:0,completed:1,failed:0 });
    assert.equal(cache.hits,1);
    assert.equal(browser.result.workloads[0].async_handoff.accepted,1);
    assert.ok(browser.result.trace.some(event => event.kind==='async_handoff' && event.station_id==='cache' && event.time_ms===1));
  }

  if (request.run?.id === "quorum-overlap" || request.run?.id === "quorum-overlap-deadline") {
    assert.equal(browser.outcome,"completed");
    const cancelled=request.run.id==="quorum-overlap-deadline";
    const twoReplies=request.run.workloads[1].physical_read_quorum.required_replies===2;
    assert.equal(browser.result.network.ingress_arrivals,4);
    assert.equal(browser.result.network.rejected,twoReplies?2:cancelled?1:0);
    assert.equal(browser.result.stations.find(station => station.station_id==="api").busy_ms,twoReplies?20:cancelled?17:22);
    assert.equal(browser.result.workloads[1].physical_reads.late_replies,twoReplies?0:cancelled?1:2);
    assert.equal(browser.result.workloads[1].physical_reads.queries_pending,0);
  }
  if (request.run?.id === "physical-reply-bandwidth") {
    assert.equal(browser.outcome,"completed");
    const doubled=request.run.workloads[0].link_delays[0].bandwidth_bytes_per_sec===2000;
    const reply=browser.result.links.find(link => link.reply);
    assert.equal(reply.waiting,doubled?0:1);
    assert.equal(reply.deliveries,doubled?1:0);
    assert.equal(browser.result.network.completed,doubled?1:0);
  }
  if (request.run?.id === 'mixed-read-policies') {
    assert.equal(browser.outcome,'completed');
    assert.equal(browser.result.network.completed,2);
    assert.equal(browser.result.workloads[0].physical_reads.satisfied,1);
    assert.equal(browser.result.workloads[1].physical_reads,undefined);
    assert.ok(browser.result.model.assumptions.some(assumption => assumption.includes('physical read queries are a separate workload policy')));
  }
  if (request.run?.id === "physical-read") {
    assert.equal(browser.outcome,"completed");
    assert.equal(browser.result.network.ingress_arrivals,1);
    assert.ok(browser.result.model.assumptions.some(assumption => assumption.includes('only received successful replies')));
    assert.ok(!browser.not_modelled.some(limit => limit.includes('quorum protocols') || limit.includes('round-trip time between stations is not modelled')));
    const counters=browser.result.workloads[0].physical_reads;
    assert.equal(counters.started,1);
    assert.equal(counters.queries_sent,2);
    assert.equal(counters.queries_pending,0);
    assert.equal(counters.pending,0);
    assert.equal(counters.satisfied+counters.unavailable+counters.deadline,1);
  }

  if (request.run?.id === "visibility-overlap") {
    assert.equal(browser.outcome,"completed");
    const lease=browser.result.workloads[0].consumer_visibility;
    assert.deepEqual([lease.expired,lease.acknowledged,lease.completed_after_expiry,lease.ignored_acks],[1,1,1,1]);
    assert.equal(browser.result.trace.find(event => event.kind === "journey_end").time_ms,23);
    assert.ok(browser.result.trace.some(event => event.kind === "service_end" && event.delivery_expired && event.time_ms === 25));
  }

  if (operation === "simulate" && browser.result?.stations) {
    for (const station of browser.result.stations) {
      assert.equal(Object.values(station.rejection_counts).reduce((sum,count) => sum+count,0),station.rejected,"station failure causes account for actual rejected visits");
      assert.ok(station.retries_scheduled <= station.rejected,"component retries follow actual failed attempts");
    }
    assert.equal(browser.result.stations.reduce((sum,station) => sum+station.retries_scheduled,0),(browser.result.workloads ?? []).reduce((sum,workload) => sum+workload.retries_scheduled,0),"component and workload retry accounting agree");
  }

  if (request.run?.id === 'infrastructure-wires') {
    assert.equal(browser.result.network.completed,4,"application writes finish at the primary");
    assert.equal(browser.result.stations.find(station => station.station_id==='replica').arrivals,0,"replication does not create application visits");
    assert.ok(!browser.result.trace.some(event => event.station_id==='replica' || event.route_to==='replica'),"no invented replication packets");
    assert.equal(browser.result.replication,undefined,"background visibility requires an explicit rule");
  }
  if (request.run?.workloads?.some(workload => workload.id === "queue-delivery")) {
    assert.equal(browser.result.network.ingress_arrivals,3,"consumer does not generate demand");
    assert.deepEqual(browser.result.trace.filter(event => event.kind==='journey_end').map(event => [event.station_id,event.time_ms]),[['worker',13],['worker',23],['worker',33]],"published jobs reach the worker at the measured time");
    assert.ok(browser.result.trace.some(event => event.kind==='route' && event.station_id==='queue' && event.route_to==='worker'));
  }
  if (request.run?.workloads?.some(workload => workload.id === "read" && workload.traffic_windows?.length)) assert.equal(browser.result.workloads.find(workload => workload.id === "read").ingress_arrivals, 125, "burst schedule reaches the browser engine");
  if (request.run?.workloads?.some(workload => workload.id === "cdn-read" && workload.cache_rules?.length)) {
    assert.equal(browser.result.stations.find(station => station.station_id === "api").arrivals, 0, "cache hits bypass the origin in WASM");
    assert.equal(browser.result.network.completed, 50);
  }
  if (request.run?.workloads?.some(workload => workload.id === "remote")) assert.equal(browser.result.trace.find(event => event.kind === "route").arrival_due_ms, 20);
  if (request.run?.workloads?.some(workload => workload.id === "wire-read")) assert.deepEqual(browser.result.trace.filter(event => event.kind === "route").map(event => event.transmission_start_ms), [0,10]);
  if (request.run?.workloads?.some(workload => workload.id==='outage' && workload.outages?.length && !workload.retry && !workload.failover?.length && !workload.circuit_breakers?.length)) assert.equal(browser.result.trace.filter(event => event.rejection_reason === "unavailable").length, 3);
  if (request.run?.workloads?.some(workload => workload.id === "mix-read")) {
    const read = request.run.workloads[0];
    const expected = Math.ceil(250/read.arrival_interval_ms) + Math.ceil(250/read.traffic_windows[0].arrival_interval_ms) + Math.ceil(500/read.arrival_interval_ms);
    assert.equal(browser.result.workloads.find(workload => workload.id === "mix-read").ingress_arrivals,expected,"mixed sweep burst schedule");
    assert.equal(browser.result.workloads.find(workload => workload.id === "mix-write").ingress_arrivals,Math.ceil(1000/request.run.workloads[1].arrival_interval_ms),"mixed sweep peer demand");
    assert.equal(browser.result.network.ingress_arrivals,browser.result.network.completed + browser.result.network.rejected + browser.result.network.in_system,"mixed sweep conservation");
  }
  if (request.run?.workloads?.some(workload => workload.id === "queue-deadline")) {
    assert.equal(browser.result.trace.filter(event => event.rejection_reason === "queue_timeout").length,2,"waiting deadlines execute in WASM");
    assert.equal(browser.result.workloads[0].rejection_counts.queue_timeout,2,"full-run timeout accounting reaches WASM");
    assert.equal(browser.result.network.ingress_arrivals,browser.result.network.completed + browser.result.network.rejected + browser.result.network.in_system,"timeout conservation");
  }
  if (request.run?.workloads?.some(workload => workload.id === "cache-return")) {
    assert.equal(browser.result.stations.find(station => station.station_id === "cdn").arrivals,0,"application cache hit bypasses origin");
    assert.equal(browser.result.stations.find(station => station.station_id === "api").arrivals,4,"cache returns to the actual caller component");
    assert.equal(browser.result.links.find(link => link.from === "cache" && link.to === "api").deliveries,2,"return wire applies real network assumptions");
    assert.equal(browser.result.network.completed,2);
  }
  if (request.run?.workloads?.some(workload => workload.id === "cache-write")) {
    assert.equal(browser.result.stations.find(station => station.station_id === "cdn").arrivals,2,"writes cannot use read cache shortcut");
    assert.ok(browser.result.trace.some(event => event.cache_outcome === "bypass"));
    assert.ok(!browser.result.trace.some(event => event.cache_outcome === "hit"));
    assert.equal(browser.result.network.completed,2);
  }
  if (request.run?.workloads?.some(workload => workload.id === "partitioned")) {
    assert.equal(browser.result.stations.find(station => station.station_id === "primary").servers,2,"configured database shards reach WASM");
    assert.equal(browser.result.shards.filter(lane => lane.station_id === "primary").length,2);
    assert.equal(browser.result.shards.filter(lane => lane.station_id === "primary").reduce((sum,lane) => sum + lane.completed,0),browser.result.stations.find(station => station.station_id === "primary").completed,"shard service totals match component");
    assert.equal(browser.result.network.ingress_arrivals,browser.result.network.completed + browser.result.network.rejected + browser.result.network.in_system,"partition conservation");
  }
  if (request.run?.id === "cache-capacity-trial") {
    const cache=browser.result.stations.find(station => station.station_id==="cdn").cache;
    const doubled=request.run.workloads[0].cache_rules[0].capacity_entries===2;
    assert.deepEqual([cache.hits,cache.misses,cache.evictions],doubled ? [38,2,0] : [19,21,20]);
    assert.equal(browser.result.network.completed,40);
    assert.ok(browser.result.workloads.every(workload => workload.ingress_arrivals===20 && workload.completed===20));
  }
  if (request.run?.id === "write-through") {
    const cache=browser.result.stations.find(station => station.station_id==="cdn").cache;
    assert.deepEqual([cache.hits,cache.misses,cache.fills,cache.writes,cache.write_through.filled],[2,1,1,1,1]);
    assert.equal(cache.writes,cache.write_through.filled+cache.write_through.pending+cache.write_through.discarded+cache.write_through.abandoned);
    assert.equal(cache.misses,cache.fills+cache.pending_fills+cache.discarded_fills+cache.abandoned_fills);
    assert.equal(browser.result.stations.find(station => station.station_id==="api").arrivals,2,"successful write warming avoids an extra origin read");
  }
  if (["cached-ttl","cached-ttl-no-db"].includes(request.run?.workloads?.[0]?.id)) {
    const cache=browser.result.stations.find(station => station.station_id==="cdn").cache;
    assert.deepEqual([cache.hits,cache.misses,cache.fills,cache.entries,cache.expired],[2,2,2,0,2]);
    assert.equal(cache.ttl_ms,10);
    assert.equal(browser.result.stations.find(station => station.station_id==="api").arrivals,2,"expired cache keys revisit the wired origin");
  }
  if (["cached-read","cached-no-db"].includes(request.run?.workloads?.[0]?.id)) {
    const cache=browser.result.stations.find(station => station.station_id==="cdn").cache;
    assert.deepEqual([cache.hits,cache.misses,cache.fills,cache.entries],[3,1,1,1]);
    assert.equal(browser.result.stations.find(station => station.station_id==="api").arrivals,1,"warm cache hits do not reach the origin");
    assert.equal(cache.misses,cache.fills+cache.pending_fills+cache.discarded_fills+cache.abandoned_fills);
  }
  if (request.run?.workloads?.[0]?.id === "hot-key") {
    const share=request.run.workloads[0].partition_hot_key_permille;
    const keys=browser.result.trace.filter(event => event.station_id==="primary" && event.kind==="arrival").map(event => event.storage_key);
    assert.equal(keys.length,200,"hot-key traffic retains declared ingress demand");
    const hot=keys.filter(key => key==="key-0").length;
    if (share===0) assert.equal(hot,0);
    else if (share===1000) assert.equal(hot,200);
    else assert.ok(hot>100 && hot<200,"declared skew is represented without treating finite proportions as exact");
  }
  if (request.run?.workloads?.some(workload => workload.id === "distributed")) {
    assert.ok(browser.result.shards.filter(lane => lane.station_id === "primary").every(lane => lane.busy_ms>0),"seeded key space uses both shards");
  }
  if (request.run?.workloads?.some(workload => workload.consumer_ack_delay_ms!=null)) {
    const jobs=browser.result.workloads[0].async_handoff;
    assert.equal(jobs.accepted,browser.result.trace.filter(event => event.kind==='async_handoff').length);
    assert.ok(jobs.consumer_ack);
    if (request.run.workloads[0].consumer_redelivery) {
      assert.equal(jobs.consumer_ack.redeliveries,browser.result.trace.filter(event => event.kind==='consumer_redelivery').length);
      if (request.run.workloads.length===1) assert.ok(browser.result.stations.find(station => station.station_id==='queue').arrivals<=browser.result.workloads[0].ingress_arrivals+(browser.result.stations.find(station => station.station_id==='queue').retries_scheduled ?? 0));
      assert.ok(!browser.result.trace.some(event => event.kind==='route' && event.station_id==='worker'));
    }
    assert.equal(jobs.consumer_ack.acknowledged,browser.result.trace.filter(event => event.kind==='consumer_ack').length);
    assert.equal(jobs.consumer_ack.pending+jobs.consumer_ack.acknowledged+jobs.consumer_ack.expired+(jobs.consumer_ack.lost ?? 0)+(jobs.consumer_ack.timed_out ?? 0)+(browser.result.workloads[0].consumer_visibility?.ack_waits_expired ?? 0),browser.result.trace.filter(event => event.kind==='consumer_ack_wait').length);
  }
  if (request.run?.workloads?.some(workload => workload.id==='blocked')) {
    assert.equal(browser.result.network.completed,3);
    assert.equal(browser.result.network.rejected,0);
    assert.ok(browser.result.trace.some(event => event.kind==='admission_wait' && event.time_ms===7));
    assert.ok(browser.result.trace.every(event => event.queue_depth<=1));
    assert.equal(browser.result.stations.find(station => station.station_id==='api').busy_ms,7);
  }
  if (operation==='capacity' && request.run?.id==='hop-limited-capacity') {
    assert.equal(browser.result.summary.complete_points,0);
    assert.equal(browser.result.guidance.status,'not_applicable');
  }
  if (operation==='simulate' && request.run?.max_hops===4 && request.run?.ingress?.[0]==='a') {
    assert.equal(browser.result.network.truncated_journeys,1);
    assert.equal(browser.result.stations.reduce((sum,station) => sum+station.hop_limited,0),1);
    assert.ok(browser.result.stations.every(station => station.arrivals===station.completed+station.rejected+station.hop_limited+station.in_system));
    assert.ok(browser.result.stations.every(station => station.in_system===0));
    assert.equal(browser.result.trace.filter(event => event.hop_limited===true).length,1);
  }
  if (request.run?.workloads?.some(workload => workload.id==='guarded-read')) {
    const start=browser.result.trace.find(event => event.kind==='service_start' && event.station_id==='primary' && event.workload_id==='guarded-read');
    assert.equal(start.time_ms,6);
    assert.equal(start.required_replica_version,1);
    assert.equal(start.visible_read_copies,2);
    assert.equal(browser.result.workloads.find(workload => workload.id==='guarded-read').failovers,1);
  }
  if (request.run?.workloads?.some(workload => workload.id === "quorum-read")) {
    const starts=browser.result.trace.filter(event => event.kind==='service_start' && event.required_read_copies!=null);
    assert.ok(starts.length>0);
    assert.ok(starts.every(event => event.required_read_copies===2 && event.visible_read_copies>=2));
    assert.ok(browser.result.trace.some(event => event.kind==='enqueue' && event.required_read_copies===2 && event.visible_read_copies===1));
  }
  if (request.run?.workloads?.some(workload => workload.id === "async-jobs" && workload.consumer_ack_delay_ms==null)) {
    assert.deepEqual([browser.result.workloads[0].async_handoff.accepted,browser.result.workloads[0].async_handoff.completed,browser.result.workloads[0].async_handoff.rejected],[2,2,0]);
    assert.equal(browser.result.trace.filter(event => event.kind==='async_handoff').length,2);
  }
  if (request.run?.workloads?.some(workload => workload.id === "replica-write")) {
    assert.equal(browser.result.replication[0].reads,4);
    assert.equal(browser.result.replication[0].stale_reads,2);
    assert.equal(browser.result.replication[0].replica_version,1);
  }
  if (request.run?.workloads?.some(workload => workload.id === "barrier-write")) {
    assert.equal(browser.result.replication[0].stale_reads,1);
    assert.ok(browser.result.trace.some(event => event.kind === "enqueue" && event.required_replica_version === 1));
  }
  if (request.run?.workloads?.some(workload => workload.id === "pooled")) {
    assert.equal(browser.result.stations.find(station => station.station_id === "primary").servers,2);
    assert.ok(browser.result.shards.filter(lane => lane.station_id === "primary").every(lane => lane.busy_ms>0),"unkeyed shard study keeps pooled demand");
  }
  // These single-journey fixtures deliberately expire before their terminal boundary.
  // A deadline on one stream does not imply that other journeys or workloads failed.
  if (request.run?.workloads?.length===1 && request.run.workloads.some(workload => workload.deadline_ms && (['transit-deadline','service-deadline','read-retry','write-copy'].includes(workload.id) || request.run.id==='physical-read'))) {
    assert.equal(browser.result.network.completed,0,"expired journey never completes in WASM");
    assert.equal(browser.result.network.rejected,1);
    assert.equal(browser.result.workloads[0].rejection_counts.deadline,1);
  }
  if (request.run?.workloads?.some(workload => workload.retry)) {
    assert.equal(browser.result.network.ingress_arrivals,1);
    assert.equal(browser.result.workloads[0].retries_scheduled,2);
    assert.equal(browser.result.network.completed,request.run.workloads[0].deadline_ms ? 0 : 1);
  }
  if (request.run?.workloads?.some(workload => workload.id==='failover' && workload.failover?.length)) {
    assert.equal(browser.result.workloads[0].failovers,2);
    assert.ok(browser.result.trace.some(event => event.failover_from==='api' && event.route_to==='backup'));
  }
  if (request.run?.workloads?.some(workload => workload.circuit_breakers?.length)) {
    assert.equal(browser.result.circuits[0].blocked_calls,4);
    assert.equal(browser.result.circuits[0].probe_calls,1);
    assert.equal(browser.result.circuits[0].phase,"closed");
  }
  if (Object.hasOwn(request, "graph")) assert.equal(browser.outcome, "completed", `${operation} successful example`);
}
assert.equal(JSON.parse(execute("validate", JSON.stringify(graph))).outcome, "valid");
assert.throws(() => execute("unknown", "{}"));
assert.throws(() => execute("simulate", " ".repeat(10_000_000)));
console.log("Native/WASM simulation and capacity responses match; validation and bounds passed.");
