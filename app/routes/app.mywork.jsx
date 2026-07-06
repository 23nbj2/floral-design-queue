import { useState, useEffect } from "react";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const response = await admin.graphql(`
    {
      orders(first: 50, query: "fulfillment_status:unfulfilled status:open") {
        edges {
          node {
            id name processedAt note displayFinancialStatus
            shippingAddress { firstName lastName city address1 address2 province zip }
            customAttributes { key value }
            assignedDesigner: metafield(namespace: "custom", key: "assigned_designer") { value }
            startTime: metafield(namespace: "custom", key: "start_time") { value }
            endTime: metafield(namespace: "custom", key: "end_time") { value }
            pauseTime: metafield(namespace: "custom", key: "pause_time") { value }
            pausedDuration: metafield(namespace: "custom", key: "paused_duration") { value }
            arrangementNameOverride: metafield(namespace: "custom", key: "arrangement_name_override") { value }
            sizeOverride: metafield(namespace: "custom", key: "size_override") { value }
            lineItems(first: 3) {
              edges {
                node {
                  title
                  product {
                    featuredImage { url }
                    size: metafield(namespace: "custom", key: "size") { value }
                    estimatedTime: metafield(namespace: "custom", key: "estimated_time_to_complete") { value }
                    floralRecipe: metafield(namespace: "custom", key: "floral_recipe") { value }
                    addOns: metafield(namespace: "custom", key: "add_ons") { value }
                  }
                }
              }
            }
          }
        }
      }
      shop {
        designerNames: metafield(namespace: "custom", key: "designer_names") { value }
      }
    }
  `);

  const data = await response.json();

  function parseRecipe(raw) {
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      function extractText(node) {
        if (!node) return '';
        if (typeof node === 'string') return node;
        if (node.value) return node.value;
        if (node.children) return node.children.map(extractText).join(' ').trim();
        return '';
      }
      return extractText(parsed).replace(/\s+/g, ' ').trim() || null;
    } catch { return raw; }
  }

  const orders = data.data.orders.edges.map(({ node: o }) => {
    const lineItem = o.lineItems.edges[0]?.node;
    const product = lineItem?.product;
    const attrs = {};
    for (const a of o.customAttributes ?? []) attrs[a.key] = a.value;
    const rawAddOns = product?.addOns?.value ?? null;
    let addOns = [];
    if (rawAddOns) { try { addOns = JSON.parse(rawAddOns); } catch { addOns = [rawAddOns]; } }
    const numericId = o.id.replace('gid://shopify/Order/', '');
    const assignedDesigner = o.assignedDesigner?.value ?? null;
    const startTime = o.startTime?.value ?? null;
    const endTime = o.endTime?.value ?? null;
    const pauseTime = o.pauseTime?.value || null;
    const pausedDuration = Number(o.pausedDuration?.value ?? 0);
    const recipientName = [o.shippingAddress?.firstName, o.shippingAddress?.lastName].filter(Boolean).join(' ') || null;
    const recipientAddress = [o.shippingAddress?.address1, o.shippingAddress?.city].filter(Boolean).join(', ') || null;
    let status = 'Unassigned';
    if (endTime) status = 'Complete';
    else if (startTime) status = 'In Progress';
    else if (assignedDesigner) status = 'In Progress';
    return {
      id: o.id, orderNumber: o.name, orderId: numericId,
      arrangementName: o.arrangementNameOverride?.value ?? lineItem?.title ?? 'Unknown',
      imageUrl: product?.featuredImage?.url ?? null,
      size: o.sizeOverride?.value ?? product?.size?.value ?? null,
      addOns, estimatedTime: product?.estimatedTime?.value ? Number(product.estimatedTime.value) : null,
      floralRecipe: parseRecipe(product?.floralRecipe?.value ?? null),
      recipientName, recipientAddress,
      deliveryDate: attrs['delivery_date'] ?? null,
      deliverySlot: attrs['delivery_slot'] ?? null,
      assignedDesigner, startTime, endTime, pauseTime, pausedDuration, status,
      senderNote: o.note ?? null,
    };
  });

  const designersRaw = data.data.shop?.designerNames?.value;
  const designers = designersRaw ? JSON.parse(designersRaw) : ['Kelly', 'Brooklyn', 'Sal', 'Deb', 'Peg', 'Julia'];
  return { orders, designers };
};

function getToday() { return new Date().toISOString().split('T')[0]; }

function calcElapsed(order) {
  if (!order.startTime) return null;
  const start = new Date(order.startTime).getTime();
  const end = order.endTime ? new Date(order.endTime).getTime() : Date.now();
  const paused = order.pausedDuration ?? 0;
  const currentPause = order.pauseTime && !order.endTime ? Date.now() - new Date(order.pauseTime).getTime() : 0;
  return Math.floor((end - start - paused - currentPause) / 60000);
}

const css = `
  * { box-sizing: border-box; }
  .mw { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; padding: 24px 28px; max-width: 900px; margin: 0 auto; }
  .mw-header { margin-bottom: 24px; }
  .mw-title { font-size: 22px; font-weight: 700; color: #111827; letter-spacing: -0.3px; }

  .mw-who { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px 24px; margin-bottom: 20px; }
  .mw-who-label { font-size: 11px; font-weight: 700; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.07em; margin-bottom: 12px; }
  .mw-who-btns { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; }
  .mw-who-btn { padding: 9px 20px; border-radius: 8px; border: 1.5px solid #e5e7eb; background: #fff; font-size: 14px; cursor: pointer; color: #374151; font-weight: 500; transition: all 0.15s; }
  .mw-who-btn:hover { border-color: #d1d5db; }
  .mw-who-btn.active { background: #4f46e5; color: #fff; border-color: #4f46e5; font-weight: 600; }
  .mw-date { font-size: 13px; color: #6b7280; }

  .mw-stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 24px; }
  .mw-stat { background: #fff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 16px 18px; text-align: center; }
  .mw-stat-num { font-size: 32px; font-weight: 800; line-height: 1; }
  .mw-stat-label { font-size: 11px; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; margin-top: 4px; }
  .mw-stat.s-ip .mw-stat-num { color: #2563eb; }
  .mw-stat.s-next .mw-stat-num { color: #111827; }
  .mw-stat.s-done .mw-stat-num { color: #059669; }

  .mw-section-title { font-size: 12px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.07em; margin-bottom: 12px; display: flex; align-items: center; gap: 8px; }
  .mw-section-dot { width: 8px; height: 8px; border-radius: 50%; }
  .dot-blue { background: #3b82f6; }
  .dot-grey { background: #d1d5db; }
  .dot-green { background: #10b981; }
  .mw-section { margin-bottom: 24px; }
  .mw-cards { display: flex; flex-direction: column; gap: 14px; }

  .mw-card { background: #fff; border-radius: 12px; overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.06); border: 1px solid #e5e7eb; }
  .mw-card.c-running { border-top: 3px solid #3b82f6; }
  .mw-card.c-paused { border-top: 3px solid #f59e0b; }
  .mw-card.c-ready { border-top: 3px solid #e5e7eb; }

  .mw-card-header { padding: 18px 20px; display: flex; gap: 14px; align-items: flex-start; }
  .mw-card-img { width: 56px; height: 56px; border-radius: 10px; object-fit: cover; border: 1px solid #f3f4f6; flex-shrink: 0; }
  .mw-card-info { flex: 1; }
  .mw-card-name { font-size: 18px; font-weight: 700; color: #111827; margin-bottom: 3px; letter-spacing: -0.2px; }
  .mw-card-meta { font-size: 13px; color: #6b7280; margin-bottom: 8px; }
  .mw-card-badges { display: flex; gap: 6px; flex-wrap: wrap; }
  .mw-card-recipient { font-size: 13px; color: #374151; margin-top: 6px; }

  .mw-card-status-bar { padding: 10px 20px; font-size: 14px; font-weight: 600; display: flex; align-items: center; gap: 8px; }
  .mw-card-status-bar.sb-running { background: #eff6ff; color: #1d4ed8; border-top: 1px solid #dbeafe; }
  .mw-card-status-bar.sb-paused { background: #fffbeb; color: #d97706; border-top: 1px solid #fef3c7; }

  .mw-card-actions { padding: 16px 20px; display: flex; flex-direction: column; gap: 10px; border-top: 1px solid #f9fafb; }
  .mw-btn { padding: 14px 20px; border-radius: 9px; font-size: 16px; font-weight: 700; cursor: pointer; border: none; width: 100%; transition: all 0.15s; letter-spacing: -0.1px; }
  .mw-btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .mw-btn-start { background: #059669; color: #fff; }
  .mw-btn-start:hover:not(:disabled) { background: #047857; }
  .mw-btn-pause { background: #fff; color: #d97706; border: 2px solid #fcd34d; }
  .mw-btn-pause:hover:not(:disabled) { background: #fffbeb; }
  .mw-btn-resume { background: #059669; color: #fff; }
  .mw-btn-resume:hover:not(:disabled) { background: #047857; }
  .mw-btn-complete { background: #fff; color: #374151; border: 2px solid #e5e7eb; }
  .mw-btn-complete:hover:not(:disabled) { background: #f9fafb; }
  .mw-btn-toggle { background: transparent; color: #6b7280; border: 1px solid #e5e7eb; padding: 10px; font-size: 13px; font-weight: 500; border-radius: 8px; cursor: pointer; }
  .mw-btn-toggle:hover { background: #f9fafb; }

  .mw-card-detail { padding: 16px 20px; border-top: 1px solid #f3f4f6; background: #fafafa; display: flex; flex-direction: column; gap: 12px; }
  .mw-detail-section { }
  .mw-detail-title { font-size: 11px; font-weight: 700; color: #9ca3af; text-transform: uppercase; letter-spacing: 0.07em; margin-bottom: 5px; }
  .mw-detail-body { font-size: 13px; color: #374151; line-height: 1.7; }
  .mw-shopify-link { color: #4f46e5; font-size: 13px; text-decoration: none; font-weight: 500; }

  .mw-done-list { display: flex; flex-direction: column; gap: 8px; }
  .mw-done-item { display: flex; align-items: center; gap: 12px; padding: 14px 18px; background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 10px; }
  .mw-done-check { font-size: 20px; }
  .mw-done-name { font-weight: 600; font-size: 14px; color: #14532d; flex: 1; }
  .mw-done-num { font-size: 12px; color: #16a34a; }
  .mw-done-time { font-size: 13px; font-weight: 700; color: #15803d; margin-left: auto; }

  .mw-empty { text-align: center; padding: 48px 20px; color: #9ca3af; font-size: 14px; background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; }

  .badge { display: inline-flex; align-items: center; gap: 4px; padding: 4px 10px; border-radius: 6px; font-size: 12px; font-weight: 600; }
  .badge-running { background: #dbeafe; color: #1d4ed8; }
  .badge-paused { background: #fff7ed; color: #c2410c; border: 1px solid #fed7aa; }
  .badge-ready { background: #f3f4f6; color: #374151; }
  .badge-est { background: #f3f4f6; color: #6b7280; }
`;

function OrderCard({ order, isExpanded, onToggle, onStart, onPause, onResume, onComplete, saving }) {
  const isPaused = !!order.pauseTime && !order.endTime;
  const isRunning = !!order.startTime && !order.endTime && !isPaused;
  const elapsed = calcElapsed(order);
  const cardClass = `mw-card ${isRunning ? 'c-running' : isPaused ? 'c-paused' : 'c-ready'}`;

  return (
    <div className={cardClass}>
      <div className="mw-card-header">
        {order.imageUrl && <img className="mw-card-img" src={order.imageUrl} alt={order.arrangementName} />}
        <div className="mw-card-info">
          <div className="mw-card-name">{order.arrangementName}</div>
          <div className="mw-card-meta">
            {order.orderNumber}{order.size ? ` · ${order.size}` : ''}{order.deliverySlot ? ` · ${order.deliverySlot}` : ''}
          </div>
          <div className="mw-card-badges">
            {isRunning && <span className="badge badge-running">🔵 Running</span>}
            {isPaused && <span className="badge badge-paused">⏸ Paused</span>}
            {!order.startTime && <span className="badge badge-ready">Ready</span>}
            {order.estimatedTime && <span className="badge badge-est">Est. {order.estimatedTime} min</span>}
          </div>
          {order.recipientName && <div className="mw-card-recipient">For: <strong>{order.recipientName}</strong></div>}
        </div>
      </div>

      {order.startTime && !order.endTime && (
        <div className={`mw-card-status-bar ${isPaused ? 'sb-paused' : 'sb-running'}`}>
          {isPaused ? '⏸ Paused' : '⏱ Running'} — {elapsed} min elapsed
          {order.estimatedTime && <span style={{fontWeight:'400',color:'#6b7280',marginLeft:'4px'}}>/ {order.estimatedTime} min est.</span>}
        </div>
      )}

      <div className="mw-card-actions">
        {!order.startTime && <button className="mw-btn mw-btn-start" disabled={saving} onClick={onStart}>▶ Start Arrangement</button>}
        {isRunning && <button className="mw-btn mw-btn-pause" disabled={saving} onClick={onPause}>⏸ Pause</button>}
        {isPaused && <button className="mw-btn mw-btn-resume" disabled={saving} onClick={onResume}>▶ Resume</button>}
        {order.startTime && !order.endTime && <button className="mw-btn mw-btn-complete" disabled={saving} onClick={onComplete}>✓ Mark Complete</button>}
        <button className="mw-btn-toggle" onClick={onToggle}>{isExpanded ? '▲ Hide details' : '▼ View details'}</button>
      </div>

      {isExpanded && (
        <div className="mw-card-detail">
          <div className="mw-detail-section">
            <div className="mw-detail-title">Arrangement</div>
            <div className="mw-detail-body">
              <div>Size: {order.size ?? 'Not set'}</div>
              <div>Estimated time: {order.estimatedTime ? `${order.estimatedTime} min` : 'Not set'}</div>
              <div>Add-ons: {order.addOns?.length > 0 ? order.addOns.join(', ') : 'None'}</div>
              <div>Recipe: {order.floralRecipe ?? 'Not set'}</div>
            </div>
          </div>
          <div className="mw-detail-section">
            <div className="mw-detail-title">Recipient</div>
            <div className="mw-detail-body">
              <div>{order.recipientName ?? 'Not provided'}</div>
              <div>{order.recipientAddress ?? ''}</div>
              <div>{order.deliverySlot ?? 'No slot'}</div>
            </div>
          </div>
          {order.senderNote && (
            <div className="mw-detail-section">
              <div className="mw-detail-title">Sender note</div>
              <div className="mw-detail-body">{order.senderNote}</div>
            </div>
          )}
          <a className="mw-shopify-link" href={`shopify:admin/orders/${order.orderId}`}>Open in Shopify admin →</a>
        </div>
      )}
    </div>
  );
}

export default function MyWorkPage() {
  const { orders: initialOrders, designers } = useLoaderData();
  const [orders, setOrders] = useState(initialOrders);
  const [selectedDesigner, setSelectedDesigner] = useState(designers[0] ?? null);
  const [saving, setSaving] = useState(null);
  const [expandedIds, setExpandedIds] = useState(new Set());

  const today = getToday();
  const todayLabel = new Date().toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' });

  async function setMeta(orderId, key, value) {
    await fetch('/app/api/metafield', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, key, value }),
    });
  }

  async function reload() {
    try {
      const res = await fetch(window.location.href, { headers: { 'Accept': 'application/json' } });
      if (res.ok) { const d = await res.json(); if (d.orders) setOrders(d.orders); }
    } catch {}
  }

  async function handleStart(order) {
    setSaving(order.id);
    try {
      await setMeta(order.orderId, 'start_time', new Date().toISOString());
      await setMeta(order.orderId, 'paused_duration', '0');
      await reload();
    } catch {} finally { setSaving(null); }
  }

  async function handlePause(order) {
    setSaving(order.id);
    try { await setMeta(order.orderId, 'pause_time', new Date().toISOString()); await reload(); }
    catch {} finally { setSaving(null); }
  }

  async function handleResume(order) {
    setSaving(order.id);
    try {
      const extra = Date.now() - new Date(order.pauseTime).getTime();
      await setMeta(order.orderId, 'paused_duration', String((order.pausedDuration ?? 0) + extra));
      await setMeta(order.orderId, 'pause_time', '');
      await reload();
    } catch {} finally { setSaving(null); }
  }

  async function handleComplete(order) {
    setSaving(order.id);
    try {
      await setMeta(order.orderId, 'end_time', new Date().toISOString());
      await setMeta(order.orderId, 'pause_time', '');
      await reload();
    } catch {} finally { setSaving(null); }
  }

  function toggleExpand(id) {
    setExpandedIds(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  const myOrders = orders.filter(o => o.assignedDesigner === selectedDesigner && o.status !== 'Complete' && (o.deliveryDate === today || !o.deliveryDate));
  const completedToday = orders.filter(o => o.assignedDesigner === selectedDesigner && o.status === 'Complete' && o.endTime?.startsWith(today));
  const inProgress = myOrders.filter(o => o.status === 'In Progress');
  const upcoming = myOrders.filter(o => o.status === 'Unassigned');

  return (
    <>
      <style>{css}</style>
      <div className="mw">
        <div className="mw-header">
          <div className="mw-title">My Work</div>
        </div>

        <div className="mw-who">
          <div className="mw-who-label">Who are you?</div>
          <div className="mw-who-btns">
            {designers.map(d => (
              <button key={d} className={`mw-who-btn ${selectedDesigner === d ? 'active' : ''}`} onClick={() => setSelectedDesigner(d)}>{d}</button>
            ))}
          </div>
          <div className="mw-date">{todayLabel}</div>
        </div>

        <div className="mw-stats">
          <div className="mw-stat s-ip">
            <div className="mw-stat-num">{inProgress.length}</div>
            <div className="mw-stat-label">In Progress</div>
          </div>
          <div className="mw-stat s-next">
            <div className="mw-stat-num">{upcoming.length}</div>
            <div className="mw-stat-label">Up Next</div>
          </div>
          <div className="mw-stat s-done">
            <div className="mw-stat-num">{completedToday.length}</div>
            <div className="mw-stat-label">Done Today</div>
          </div>
        </div>

        {inProgress.length > 0 && (
          <div className="mw-section">
            <div className="mw-section-title"><span className="mw-section-dot dot-blue" />In Progress</div>
            <div className="mw-cards">
              {inProgress.map(order => (
                <OrderCard key={order.id} order={order} isExpanded={expandedIds.has(order.id)}
                  onToggle={() => toggleExpand(order.id)} onStart={() => handleStart(order)}
                  onPause={() => handlePause(order)} onResume={() => handleResume(order)}
                  onComplete={() => handleComplete(order)} saving={saving === order.id} />
              ))}
            </div>
          </div>
        )}

        {upcoming.length > 0 && (
          <div className="mw-section">
            <div className="mw-section-title"><span className="mw-section-dot dot-grey" />Up Next</div>
            <div className="mw-cards">
              {upcoming.map(order => (
                <OrderCard key={order.id} order={order} isExpanded={expandedIds.has(order.id)}
                  onToggle={() => toggleExpand(order.id)} onStart={() => handleStart(order)}
                  onPause={() => handlePause(order)} onResume={() => handleResume(order)}
                  onComplete={() => handleComplete(order)} saving={saving === order.id} />
              ))}
            </div>
          </div>
        )}

        {myOrders.length === 0 && (
          <div className="mw-empty">No orders assigned to {selectedDesigner} for today.</div>
        )}

        {completedToday.length > 0 && (
          <div className="mw-section">
            <div className="mw-section-title"><span className="mw-section-dot dot-green" />Completed Today</div>
            <div className="mw-done-list">
              {completedToday.map(order => (
                <div key={order.id} className="mw-done-item">
                  <span className="mw-done-check">✅</span>
                  <div>
                    <div className="mw-done-name">{order.arrangementName}</div>
                    <div className="mw-done-num">{order.orderNumber}</div>
                  </div>
                  <div className="mw-done-time">{calcElapsed(order)} min</div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </>
  );
}