import { useState } from "react";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const response = await admin.graphql(`
    {
      orders(first: 100, query: "status:open OR status:closed OR status:cancelled") {
        edges {
          node {
            id name displayFinancialStatus
            assignedDesigner: metafield(namespace: "custom", key: "assigned_designer") { value }
            startTime: metafield(namespace: "custom", key: "start_time") { value }
            endTime: metafield(namespace: "custom", key: "end_time") { value }
            pausedDuration: metafield(namespace: "custom", key: "paused_duration") { value }
            lineItems(first: 1) {
              edges { node { title } }
            }
          }
        }
      }
    }
  `);

  const data = await response.json();
  const orders = data.data.orders.edges.map(({ node: o }) => ({
    id: o.id,
    orderNumber: o.name,
    arrangementName: o.lineItems.edges[0]?.node.title ?? 'Unknown',
    assignedDesigner: o.assignedDesigner?.value ?? null,
    startTime: o.startTime?.value ?? null,
    endTime: o.endTime?.value ?? null,
    pausedDuration: Number(o.pausedDuration?.value ?? 0),
  })).filter(o => o.startTime && o.endTime);

  return { orders };
};

function calcDuration(order) {
  const start = new Date(order.startTime).getTime();
  const end = new Date(order.endTime).getTime();
  return Math.max(0, Math.floor((end - start - (order.pausedDuration ?? 0)) / 60000));
}

const css = `
  * { box-sizing: border-box; }
  .rp { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; padding: 24px 28px; max-width: 1200px; margin: 0 auto; }
  .rp-title { font-size: 22px; font-weight: 700; color: #111827; letter-spacing: -0.3px; margin-bottom: 24px; }

  .rp-filters { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px 24px; margin-bottom: 24px; display: flex; align-items: flex-end; gap: 16px; flex-wrap: wrap; }
  .rp-field { display: flex; flex-direction: column; gap: 5px; }
  .rp-label { font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.06em; }
  .rp-input { padding: 8px 12px; border: 1.5px solid #e5e7eb; border-radius: 7px; font-size: 13px; color: #111827; background: #fff; }
  .rp-input:focus { outline: none; border-color: #6366f1; }
  .rp-btn { padding: 8px 16px; border-radius: 7px; border: 1.5px solid #e5e7eb; background: #fff; font-size: 13px; color: #374151; cursor: pointer; font-weight: 500; }
  .rp-btn:hover { background: #f9fafb; }
  .rp-count { font-size: 13px; color: #6b7280; align-self: center; margin-left: auto; }

  .rp-summary { display: grid; grid-template-columns: repeat(3, 1fr); gap: 14px; margin-bottom: 28px; }
  .rp-sum-card { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 18px 20px; position: relative; overflow: hidden; }
  .rp-sum-card::before { content: ''; position: absolute; left: 0; top: 0; bottom: 0; width: 4px; border-radius: 12px 0 0 12px; }
  .rp-sum-card.sc-total::before { background: #6366f1; }
  .rp-sum-card.sc-avg::before { background: #3b82f6; }
  .rp-sum-card.sc-best::before { background: #10b981; }
  .rp-sum-num { font-size: 36px; font-weight: 800; line-height: 1; color: #4f46e5; }
  .sc-avg .rp-sum-num { color: #2563eb; }
  .sc-best .rp-sum-num { color: #059669; }
  .rp-sum-label { font-size: 12px; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; margin-top: 4px; }
  .rp-sum-sub { font-size: 12px; color: #9ca3af; margin-top: 2px; }

  .rp-section { margin-bottom: 28px; }
  .rp-section-title { font-size: 14px; font-weight: 700; color: #111827; margin-bottom: 14px; padding-bottom: 8px; border-bottom: 2px solid #f3f4f6; }

  .rp-table { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.04); }
  .rp-table th { padding: 11px 16px; text-align: left; font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.06em; background: #f9fafb; border-bottom: 1px solid #f3f4f6; }
  .rp-table td { padding: 13px 16px; font-size: 14px; border-bottom: 1px solid #f9fafb; color: #374151; }
  .rp-table tbody tr:last-child td { border-bottom: none; }
  .rp-table tbody tr:hover { background: #fafafa; }
  .rp-table .td-num { font-weight: 700; color: #111827; }
  .rp-table .td-name { font-weight: 600; color: #111827; }

  .rp-bar-wrap { display: flex; align-items: center; gap: 10px; }
  .rp-bar-bg { flex: 1; height: 8px; background: #f3f4f6; border-radius: 4px; overflow: hidden; }
  .rp-bar-fill { height: 100%; border-radius: 4px; transition: width 0.3s; }
  .rp-bar-val { font-size: 13px; font-weight: 600; color: #374151; white-space: nowrap; }

  .rp-export { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px 24px; display: flex; align-items: center; justify-content: space-between; }
  .rp-export-info { font-size: 14px; color: #374151; }
  .rp-export-sub { font-size: 12px; color: #6b7280; margin-top: 2px; }
  .rp-export-btn { padding: 10px 20px; border-radius: 8px; border: none; background: #4f46e5; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; transition: background 0.15s; }
  .rp-export-btn:hover { background: #4338ca; }
  .rp-export-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  .rp-empty { text-align: center; padding: 40px; color: #9ca3af; font-size: 14px; }
`;

export default function ReportsPage() {
  const { orders } = useLoaderData();
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const completed = orders.filter(o => {
    if (!o.endTime) return false;
    const date = o.endTime.split('T')[0];
    if (dateFrom && date < dateFrom) return false;
    if (dateTo && date > dateTo) return false;
    return true;
  });

  const totalCompleted = completed.length;
  const avgTime = totalCompleted > 0 ? Math.round(completed.reduce((sum, o) => sum + calcDuration(o), 0) / totalCompleted) : 0;

  const byDesigner = {};
  for (const o of completed) {
    const d = o.assignedDesigner ?? 'Unassigned';
    if (!byDesigner[d]) byDesigner[d] = { total: 0, count: 0 };
    byDesigner[d].total += calcDuration(o);
    byDesigner[d].count += 1;
  }
  const designerRows = Object.entries(byDesigner).sort((a, b) => a[0].localeCompare(b[0]));
  const maxDesignerAvg = Math.max(...designerRows.map(([, v]) => Math.round(v.total / v.count)), 1);

  const byArrangement = {};
  for (const o of completed) {
    const a = o.arrangementName;
    if (!byArrangement[a]) byArrangement[a] = { total: 0, count: 0 };
    byArrangement[a].total += calcDuration(o);
    byArrangement[a].count += 1;
  }
  const arrangementRows = Object.entries(byArrangement).sort((a, b) => (b[1].total / b[1].count) - (a[1].total / a[1].count));
  const maxArrAvg = Math.max(...arrangementRows.map(([, v]) => Math.round(v.total / v.count)), 1);

  const byDay = {};
  for (const o of completed) {
    const day = o.endTime.split('T')[0];
    byDay[day] = (byDay[day] ?? 0) + 1;
  }
  const dayRows = Object.entries(byDay).sort((a, b) => b[0].localeCompare(a[0]));
  const maxDay = Math.max(...dayRows.map(([, v]) => v), 1);

  const bestDesigner = designerRows.length > 0
    ? designerRows.reduce((best, cur) => {
        const curAvg = Math.round(cur[1].total / cur[1].count);
        const bestAvg = Math.round(best[1].total / best[1].count);
        return curAvg < bestAvg ? cur : best;
      })
    : null;

  function downloadCSV() {
    const headers = ['Order', 'Arrangement', 'Designer', 'Date', 'Duration (min)'];
    const rows = completed.map(o => [
      o.orderNumber, `"${o.arrangementName}"`,
      o.assignedDesigner ?? 'Unassigned',
      o.endTime.split('T')[0], calcDuration(o),
    ]);
    const csv = [headers, ...rows].map(r => r.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = `van-belle-report-${new Date().toISOString().split('T')[0]}.csv`;
    a.click(); URL.revokeObjectURL(url);
  }

  return (
    <>
      <style>{css}</style>
      <div className="rp">
        <div className="rp-title">Reports</div>

        <div className="rp-filters">
          <div className="rp-field">
            <div className="rp-label">From</div>
            <input className="rp-input" type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)} />
          </div>
          <div className="rp-field">
            <div className="rp-label">To</div>
            <input className="rp-input" type="date" value={dateTo} onChange={e => setDateTo(e.target.value)} />
          </div>
          <button className="rp-btn" onClick={() => { setDateFrom(''); setDateTo(''); }}>Clear</button>
          <div className="rp-count">{totalCompleted} completed arrangement{totalCompleted !== 1 ? 's' : ''} in range</div>
        </div>

        <div className="rp-summary">
          <div className="rp-sum-card sc-total">
            <div className="rp-sum-num">{totalCompleted}</div>
            <div className="rp-sum-label">Arrangements Completed</div>
            <div className="rp-sum-sub">In selected date range</div>
          </div>
          <div className="rp-sum-card sc-avg">
            <div className="rp-sum-num">{avgTime}</div>
            <div className="rp-sum-label">Avg Minutes per Order</div>
            <div className="rp-sum-sub">Across all designers</div>
          </div>
          <div className="rp-sum-card sc-best">
            <div className="rp-sum-num">{bestDesigner ? Math.round(bestDesigner[1].total / bestDesigner[1].count) : '—'}</div>
            <div className="rp-sum-label">Fastest Avg</div>
            <div className="rp-sum-sub">{bestDesigner ? bestDesigner[0] : 'No data yet'}</div>
          </div>
        </div>

        {totalCompleted === 0 ? (
          <div className="rp-empty">No completed orders in the selected date range.</div>
        ) : (
          <>
            <div className="rp-section">
              <div className="rp-section-title">Average Time by Designer</div>
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Designer</th>
                    <th>Orders</th>
                    <th>Avg Time</th>
                    <th style={{width:'40%'}}>Performance</th>
                  </tr>
                </thead>
                <tbody>
                  {designerRows.map(([name, { total, count }]) => {
                    const avg = Math.round(total / count);
                    const pct = Math.round((avg / maxDesignerAvg) * 100);
                    return (
                      <tr key={name}>
                        <td className="td-name">{name}</td>
                        <td>{count} order{count !== 1 ? 's' : ''}</td>
                        <td className="td-num">{avg} min</td>
                        <td>
                          <div className="rp-bar-wrap">
                            <div className="rp-bar-bg">
                              <div className="rp-bar-fill" style={{width:`${pct}%`, background: avg <= avgTime ? '#10b981' : '#f59e0b'}} />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="rp-section">
              <div className="rp-section-title">Average Time by Arrangement</div>
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Arrangement</th>
                    <th>Orders</th>
                    <th>Avg Time</th>
                    <th style={{width:'40%'}}>Complexity</th>
                  </tr>
                </thead>
                <tbody>
                  {arrangementRows.map(([name, { total, count }]) => {
                    const avg = Math.round(total / count);
                    const pct = Math.round((avg / maxArrAvg) * 100);
                    return (
                      <tr key={name}>
                        <td className="td-name">{name}</td>
                        <td>{count} order{count !== 1 ? 's' : ''}</td>
                        <td className="td-num">{avg} min</td>
                        <td>
                          <div className="rp-bar-wrap">
                            <div className="rp-bar-bg">
                              <div className="rp-bar-fill" style={{width:`${pct}%`, background: '#6366f1'}} />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="rp-section">
              <div className="rp-section-title">Daily Throughput</div>
              <table className="rp-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Arrangements Completed</th>
                    <th style={{width:'50%'}}>Volume</th>
                  </tr>
                </thead>
                <tbody>
                  {dayRows.map(([day, count]) => {
                    const pct = Math.round((count / maxDay) * 100);
                    return (
                      <tr key={day}>
                        <td className="td-name">{day}</td>
                        <td className="td-num">{count}</td>
                        <td>
                          <div className="rp-bar-wrap">
                            <div className="rp-bar-bg">
                              <div className="rp-bar-fill" style={{width:`${pct}%`, background: '#3b82f6'}} />
                            </div>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="rp-export">
          <div>
            <div className="rp-export-info">Export timing data</div>
            <div className="rp-export-sub">{totalCompleted} rows · CSV format</div>
          </div>
          <button className="rp-export-btn" disabled={totalCompleted === 0} onClick={downloadCSV}>
            ↓ Download CSV
          </button>
        </div>
      </div>
    </>
  );
}