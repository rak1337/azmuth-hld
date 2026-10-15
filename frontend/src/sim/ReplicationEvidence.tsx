import { memo } from 'react';
import type { SimulationReport } from './types';
export const ReplicationEvidence=memo(function ReplicationEvidence({ report }: { report:SimulationReport }) {
  if (!report.replication?.length) return null;
  return <details><summary>Replica visibility evidence</summary><table aria-label="Replica visibility evidence"><thead><tr><th>Primary → replica</th><th>Versions</th><th>Applied updates</th><th>Replica reads</th><th>Stale reads</th></tr></thead><tbody>{report.replication.slice(0,20).map(item => <tr key={`${item.primary}:${item.replica}`}><th>{item.primary} → {item.replica}</th><td>{item.primary_version} → {item.replica_version}</td><td>{item.applied_updates}</td><td>{item.reads}</td><td>{item.stale_reads}</td></tr>)}</tbody></table><small>Up to 20 logical replicas. Versions are sampled at the observation boundary; staleness is checked against the primary at each completed replica read. This is eventual visibility of one register, not quorum consistency or physical replication traffic.</small></details>;
});
