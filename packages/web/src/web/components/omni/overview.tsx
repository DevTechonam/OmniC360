import { useQuery } from '@tanstack/react-query';
import { Activity, ArrowRight, RefreshCw } from 'lucide-react';
import { omni } from '../../queries/omni';
import { ErrorBanner, labels, statuses, type Environment, type Scope } from './common';

const number = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 1 });
const updatedAt = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });

export function Overview({ scope, environment, manage }: { scope: Scope; environment: Environment; manage: () => void }) {
 const summary = useQuery(omni.list({ input: scope, select: ({ total, counts }) => ({ total, counts }) }));
 const snapshot = summary.data;
 return <section className="overview" aria-label="Ticket overview">
  <div className="overview-toolbar">
   <span className="overview-freshness" role="status">
    {summary.isPending ? 'Loading ticket counts…' : summary.isFetching ? 'Refreshing ticket counts…' : snapshot
     ? <>Last {summary.isError ? 'successful ' : ''}refresh <time dateTime={new Date(summary.dataUpdatedAt).toISOString()}>{updatedAt.format(summary.dataUpdatedAt)}</time></>
     : 'Ticket counts unavailable'}
   </span>
   <div className="actions">
    <button className="secondary icon" type="button" aria-label="Refresh dashboard" title="Refresh dashboard" disabled={summary.isFetching} onClick={() => void summary.refetch()}><RefreshCw size={15} aria-hidden="true"/></button>
    <button className="secondary" type="button" onClick={manage}>View tickets <ArrowRight size={15} aria-hidden="true"/></button>
   </div>
  </div>
  <ErrorBanner error={summary.error}/>
  {snapshot ? <div className="overview-grid">
   <section className="overview-total" aria-labelledby="total-tickets">
    <Activity className="overview-signal" size={20} aria-hidden="true"/>
    <div className="overview-scope">{environment.name}{!environment.enabled ? ' · Disabled · Read-only' : ''}</div>
    <h2 id="total-tickets">Total tickets</h2>
    <strong className="overview-number" data-metric="total">{number.format(snapshot.total)}</strong>
    <p>{snapshot.total === 0 ? 'No tickets yet in this environment.' : 'Across all statuses in this environment.'}</p>
   </section>
   <section className="panel overview-breakdown" aria-labelledby="status-breakdown">
    <h2 id="status-breakdown">Tickets by status</h2>
    <p>Current counts and share of total tickets.</p>
    <ul className="overview-statuses">
     {statuses.map(key => {
      const count = snapshot.counts[key];
      const share = snapshot.total ? count / snapshot.total : 0;
      return <li className={`overview-status ${key}`} key={key}>
       <div className="overview-status-label"><span aria-hidden="true"/>{labels[key]}</div>
       <div className="overview-track" aria-hidden="true"><span style={{ width: `${share * 100}%` }}/></div>
       <strong data-metric={key}>{number.format(count)}</strong>
       <span className="overview-share">{snapshot.total ? (share > 0 && share < 0.001 ? '<0.1%' : percent.format(share)) : '—'}</span>
      </li>;
     })}
    </ul>
   </section>
  </div> : summary.isPending ? <div className="empty panel" aria-busy="true">Loading ticket overview…</div> : null}
 </section>;
}
