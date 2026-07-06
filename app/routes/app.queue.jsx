import React, { useState, useEffect } from "react";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";

// ─── CLIENT-ONLY RENDER ───────────────────────────────────────────────────────
export const clientLoader = async ({ serverLoader }) => {
  return serverLoader();
};
clientLoader.hydrate = true;

export function HydrateFallback() {
  return null;
}

// ─── ACTION ───────────────────────────────────────────────────────────────────
export const action = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const { orderId, key, value } = await request.json();

  if (value === '' || value === null || value === undefined) {
    await admin.graphql(`
      mutation metafieldsDelete($metafields: [MetafieldIdentifierInput!]!) {
        metafieldsDelete(metafields: $metafields) {
          userErrors { field message }
        }
      }
    `, {
      variables: {
        metafields: [{ ownerId: `gid://shopify/Order/${orderId}`, namespace: "custom", key }],
      },
    });
    return Response.json({ ok: true });
  }

  const type = key === 'paused_duration' ? 'number_integer' : 'single_line_text_field';

  const response = await admin.graphql(`
    mutation metafieldsSet($metafields: [MetafieldsSetInput!]!) {
      metafieldsSet(metafields: $metafields) {
        metafields { key value }
        userErrors { field message }
      }
    }
  `, {
    variables: {
      metafields: [{ ownerId: `gid://shopify/Order/${orderId}`, namespace: "custom", key, value, type }],
    },
  });

  const data = await response.json();
  const errors = data?.data?.metafieldsSet?.userErrors;
  if (errors?.length) {
    console.error('metafieldsSet userErrors:', JSON.stringify(errors));
    return Response.json({ error: errors[0].message }, { status: 400 });
  }
  return Response.json({ ok: true });
};

// ─── LOADER ───────────────────────────────────────────────────────────────────
export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const response = await admin.graphql(`
    {
      orders(first: 50, query: "fulfillment_status:unfulfilled status:open") {
        edges {
          node {
            id name processedAt note tags displayFinancialStatus
            shippingAddress { firstName lastName city zip address1 address2 province }
            customAttributes { key value }
            assignedDesigner: metafield(namespace: "custom", key: "assigned_designer") { value }
            startTime: metafield(namespace: "custom", key: "start_time") { value }
            endTime: metafield(namespace: "custom", key: "end_time") { value }
            pauseTime: metafield(namespace: "custom", key: "pause_time") { value }
            pausedDuration: metafield(namespace: "custom", key: "paused_duration") { value }
            arrangementNameOverride: metafield(namespace: "custom", key: "arrangement_name_override") { value }
            sizeOverride: metafield(namespace: "custom", key: "size_override") { value }
            staffNote: metafield(namespace: "custom", key: "staff_note") { value }
            lineItems(first: 5) {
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
    const recipientAddress = [o.shippingAddress?.address1, o.shippingAddress?.address2, o.shippingAddress?.city, o.shippingAddress?.province].filter(Boolean).join(', ') || null;
    let status = 'Unassigned';
    if (endTime) status = 'Complete';
    else if (startTime) status = 'In Progress';
    else if (assignedDesigner) status = 'In Progress';
    return {
      id: o.id, orderNumber: o.name, orderId: numericId,
      arrangementName: o.arrangementNameOverride?.value ?? lineItem?.title ?? 'Unknown',
      imageUrl: product?.featuredImage?.url ?? null,
      size: o.sizeOverride?.value ?? product?.size?.value ?? null,
      addOns,
      estimatedTime: product?.estimatedTime?.value ? Number(product.estimatedTime.value) : null,
      floralRecipe: parseRecipe(product?.floralRecipe?.value ?? null),
      recipientName, recipientAddress,
      fulfillmentLocation: attrs['fulfillment_location'] ?? null,
      postalCode: attrs['postal_code'] ?? o.shippingAddress?.zip ?? null,
      processedAt: o.processedAt ?? new Date().toISOString(),
      deliveryDate: attrs['delivery_date'] ?? null,
      deliverySlot: attrs['delivery_slot'] ?? null,
      assignedDesigner, startTime, endTime, pauseTime, pausedDuration, status,
      senderNote: o.note ?? null,
      staffNote: o.staffNote?.value ?? null,
      financialStatus: o.displayFinancialStatus ?? null,
      tags: o.tags ?? [],
    };
  });

  const designersRaw = data.data.shop?.designerNames?.value;
  const designers = designersRaw ? JSON.parse(designersRaw) : ['Kelly', 'Brooklyn', 'Sal', 'Deb', 'Peg', 'Julia'];
  return { orders, designers };
};

// ─── CONSTANTS ────────────────────────────────────────────────────────────────
const SLOT_ORDER = ['9AM-12PM', '12PM-3PM', '3PM-5PM', 'Pickup'];
const DELIVERY_SLOTS = ['9AM-12PM', '12PM-3PM', '3PM-5PM', 'Pickup'];
const STATUSES = ['All', 'Unassigned', 'In Progress', 'Complete'];
const LOCATIONS = ['Courtice', 'Whitby'];

function isUrgent(order, today) {
  return order.deliveryDate === today && order.deliverySlot !== 'Pickup' && order.status !== 'Complete';
}
function dayLabel(order, today, tomorrow) {
  if (!order.deliveryDate) return '—';
  if (order.deliveryDate === today) return 'Today';
  if (order.deliveryDate === tomorrow) return 'Tomorrow';
  return order.deliveryDate;
}
function sortOrders(orders, today, tomorrow) {
  return [...orders].sort((a, b) => {
    const dp = o => o.deliveryDate === today ? 0 : o.deliveryDate === tomorrow ? 1 : o.deliveryDate ? 2 : 3;
    const sp = o => { const i = SLOT_ORDER.indexOf(o.deliverySlot); return i === -1 ? SLOT_ORDER.length : i; };
    return (dp(a) - dp(b)) || (sp(a) - sp(b)) || new Date(b.processedAt) - new Date(a.processedAt);
  });
}
function calcElapsed(order) {
  if (!order.startTime) return null;
  const start = new Date(order.startTime).getTime();
  const end = order.endTime ? new Date(order.endTime).getTime() : Date.now();
  const paused = order.pausedDuration ?? 0;
  const currentPause = order.pauseTime && !order.endTime ? Date.now() - new Date(order.pauseTime).getTime() : 0;
  return Math.floor((end - start - paused - currentPause) / 60000);
}

function ElapsedTimer({ order }) {
  const [mounted, setMounted] = useState(false);
  const [, setTick] = useState(0);
  useEffect(() => {
    setMounted(true);
    if (!order.startTime || order.endTime || order.pauseTime) return;
    const id = setInterval(() => setTick(t => t + 1), 30000);
    return () => clearInterval(id);
  }, [order.startTime, order.endTime, order.pauseTime]);
  if (!mounted || !order.startTime) return null;
  const mins = calcElapsed(order);
  if (mins === null) return null;
  return <span className="elapsed">{mins}m</span>;
}

// ─── CSS ──────────────────────────────────────────────────────────────────────
const css = `
  .q { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f9fafb; min-height: 100vh; padding: 24px; }
  .q-header { display: flex; justify-content: space-between; align-items: flex-start; margin-bottom: 20px; }
  .q-title { font-size: 22px; font-weight: 700; color: #111827; }
  .q-subtitle { font-size: 12px; color: #9ca3af; margin-top: 2px; }
  .q-refresh { background: #fff; border: 1px solid #d1d5db; border-radius: 6px; padding: 6px 14px; font-size: 13px; cursor: pointer; color: #374151; }
  .q-refresh:hover { background: #f3f4f6; }
  .q-stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 20px; }
  .q-stat { background: #fff; border-radius: 10px; padding: 16px 20px; border: 1px solid #e5e7eb; }
  .q-stat-num { font-size: 28px; font-weight: 700; }
  .q-stat-label { font-size: 12px; color: #6b7280; margin-top: 2px; }
  .s-total .q-stat-num { color: #111827; }
  .s-unassigned .q-stat-num { color: #d97706; }
  .s-inprogress .q-stat-num { color: #2563eb; }
  .s-complete .q-stat-num { color: #16a34a; }
  .q-toolbar { display: flex; align-items: center; gap: 8px; margin-bottom: 16px; flex-wrap: wrap; }
  .q-filter-group { display: flex; gap: 6px; align-items: center; }
  .q-divider { width: 1px; height: 24px; background: #e5e7eb; margin: 0 4px; }
  .q-loc-label { font-size: 12px; color: #6b7280; font-weight: 500; }
  .q-pill { border: 1px solid #d1d5db; background: #fff; border-radius: 20px; padding: 4px 14px; font-size: 13px; cursor: pointer; color: #374151; }
  .q-pill:hover { background: #f3f4f6; }
  .q-pill.active.p-status { background: #1d4ed8; color: #fff; border-color: #1d4ed8; }
  .q-pill.active.p-location { background: #7c3aed; color: #fff; border-color: #7c3aed; }
  .q-error { background: #fef2f2; border: 1px solid #fca5a5; border-radius: 8px; padding: 10px 14px; color: #dc2626; font-size: 13px; margin-bottom: 12px; }
  .q-empty { text-align: center; padding: 60px; color: #9ca3af; font-size: 15px; }
  .q-table-wrap { background: #fff; border-radius: 10px; border: 1px solid #e5e7eb; overflow: hidden; }
  .q-table { width: 100%; border-collapse: collapse; font-size: 13px; }
  .q-table thead tr { background: #f9fafb; border-bottom: 1px solid #e5e7eb; }
  .q-table th { padding: 10px 14px; text-align: left; font-size: 11px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; }
  .q-table td { padding: 12px 14px; border-bottom: 1px solid #f3f4f6; vertical-align: middle; }
  .q-table tbody tr:hover { background: #f9fafb; cursor: pointer; }
  .q-table tbody tr:last-child td { border-bottom: none; }
  .r-urgent { border-left: 4px solid #dc2626 !important; background: #fff7f7 !important; }
  .r-paused { border-left: 4px solid #f59e0b !important; background: #fffbeb !important; }
  .r-inprogress { border-left: 4px solid #3b82f6 !important; background: #eff6ff !important; }
  .r-complete { border-left: 4px solid #22c55e !important; background: #f0fdf4 !important; }
  .q-order-num { font-weight: 700; color: #1d4ed8; font-size: 14px; }
  .q-arr { display: flex; align-items: center; gap: 10px; }
  .q-arr img { width: 40px; height: 40px; border-radius: 6px; object-fit: cover; }
  .q-arr-name { font-weight: 600; color: #111827; }
  .q-arr-size { font-size: 11px; color: #9ca3af; margin-top: 2px; }
  .q-del-day { font-weight: 600; color: #111827; }
  .q-del-slot { font-size: 11px; color: #6b7280; margin-top: 2px; }
  .q-designer { font-weight: 600; color: #374151; }
  .q-no-designer { color: #9ca3af; font-style: italic; }
  .badge { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 12px; font-size: 11px; font-weight: 600; }
  .badge-urgent { background: #fef2f2; color: #dc2626; }
  .badge-unassigned { background: #fef9c3; color: #854d0e; }
  .badge-inprogress { background: #eff6ff; color: #1d4ed8; }
  .badge-paused { background: #fffbeb; color: #92400e; }
  .badge-complete { background: #f0fdf4; color: #15803d; }
  .badge-location { background: #f3e8ff; color: #7c3aed; }
  .badge-paid { background: #f0fdf4; color: #15803d; }
  .badge-unpaid { background: #fef2f2; color: #dc2626; }
  .elapsed { font-size: 11px; color: #6b7280; margin-left: 6px; }
  .q-actions { display: flex; gap: 6px; flex-wrap: wrap; }
  .btn { border: none; border-radius: 6px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
  .btn:disabled { opacity: 0.45; cursor: not-allowed; }
  .btn-start { background: #dcfce7; color: #15803d; }
  .btn-start:hover:not(:disabled) { background: #bbf7d0; }
  .btn-pause { background: #fef9c3; color: #854d0e; }
  .btn-pause:hover:not(:disabled) { background: #fef08a; }
  .btn-resume { background: #dbeafe; color: #1d4ed8; }
  .btn-resume:hover:not(:disabled) { background: #bfdbfe; }
  .btn-done { background: #e0e7ff; color: #3730a3; }
  .btn-done:hover:not(:disabled) { background: #c7d2fe; }
  .btn-reset { background: #fee2e2; color: #991b1b; }
  .btn-reset:hover:not(:disabled) { background: #fecaca; }
  .btn-details { background: #f3f4f6; color: #374151; }
  .btn-details:hover:not(:disabled) { background: #e5e7eb; }
  .btn-assign { background: #f3f4f6; color: #374151; }
  .btn-assign:hover:not(:disabled) { background: #e5e7eb; }
  .btn-assign.active { background: #dbeafe; color: #1d4ed8; }
  .btn-edit { background: #f3f4f6; color: #374151; }
  .btn-save { background: #1d4ed8; color: #fff; }
  .btn-cancel { background: #f3f4f6; color: #374151; }
  .detail-panel { background: #f9fafb; border-top: 1px solid #e5e7eb; padding: 20px; }
  .detail-cols { display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; margin-bottom: 16px; }
  .detail-col-title { font-size: 11px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 8px; }
  .detail-col-body { font-size: 13px; color: #374151; line-height: 1.7; }
  .detail-assign { margin-bottom: 16px; }
  .detail-assign-label { font-size: 11px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 8px; }
  .detail-assign-btns { display: flex; gap: 6px; flex-wrap: wrap; }
  .detail-footer { display: flex; align-items: center; gap: 16px; flex-wrap: wrap; }
  .detail-shopify-link { font-size: 13px; color: #1d4ed8; text-decoration: none; }
  .detail-shopify-link:hover { text-decoration: underline; }
  .detail-note { margin-top: 16px; border-top: 1px solid #e5e7eb; padding-top: 16px; }
  .detail-note-label { font-size: 11px; font-weight: 600; color: #6b7280; text-transform: uppercase; letter-spacing: .05em; margin-bottom: 8px; }
  .detail-note-row { display: flex; gap: 8px; align-items: flex-start; }
  .detail-note-input { flex: 1; padding: 7px 10px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 13px; font-family: inherit; resize: vertical; min-height: 60px; }
  .edit-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px; }
  .edit-label { font-size: 11px; font-weight: 600; color: #6b7280; margin-bottom: 4px; }
  .edit-input, .edit-select { width: 100%; padding: 7px 10px; border: 1px solid #d1d5db; border-radius: 6px; font-size: 13px; background: #fff; box-sizing: border-box; }
`;

// ─── PAGE COMPONENT ───────────────────────────────────────────────────────────
export default function QueuePage() {
  const { orders: initialOrders, designers } = useLoaderData();
  const [orders, setOrders] = useState(initialOrders);
  const [statusFilter, setStatusFilter] = useState('All');
  const [locationFilter, setLocationFilter] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editFields, setEditFields] = useState({});
  const [saving, setSaving] = useState(null);
  const [error, setError] = useState(null);
  const [noteInputs, setNoteInputs] = useState({});
  const [lastRefresh, setLastRefresh] = useState('');
  const [today, setToday] = useState('');
  const [tomorrow, setTomorrow] = useState('');

  useEffect(() => {
    const now = new Date();
    const t = now.toISOString().split('T')[0];
    const tom = new Date(now); tom.setDate(tom.getDate() + 1);
    setToday(t);
    setTomorrow(tom.toISOString().split('T')[0]);
    setLastRefresh(now.toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit', hour12: true }));
  }, []);

  // Update a single order in local state immediately — no reload needed
  function updateOrder(orderId, patch) {
    setOrders(prev => prev.map(o => {
      if (o.id !== orderId) return o;
      const updated = { ...o, ...patch };
      // Recompute status
      if (updated.endTime) updated.status = 'Complete';
      else if (updated.startTime) updated.status = 'In Progress';
      else if (updated.assignedDesigner) updated.status = 'In Progress';
      else updated.status = 'Unassigned';
      return updated;
    }));
    setLastRefresh(new Date().toLocaleTimeString('en-CA', { hour: '2-digit', minute: '2-digit', hour12: true }));
  }

  const filtered = sortOrders(orders.filter(o => {
    if (statusFilter !== 'All' && o.status !== statusFilter) return false;
    if (locationFilter && o.fulfillmentLocation !== locationFilter) return false;
    return true;
  }), today, tomorrow);

  const summary = {
    total: filtered.length,
    unassigned: filtered.filter(o => o.status === 'Unassigned').length,
    inProgress: filtered.filter(o => o.status === 'In Progress').length,
    complete: filtered.filter(o => o.status === 'Complete').length,
  };

  async function setMeta(orderId, key, value) {
    const res = await fetch(window.location.href, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ orderId, key, value }),
    });
    const ct = res.headers.get('Content-Type') ?? '';
    if (ct.includes('application/json')) {
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    }
    // Non-JSON = Shopify redirect/HTML — write still went through, ignore
  }

  async function handleAssign(order, designer) {
    setSaving(order.id);
    try {
      await setMeta(order.orderId, 'assigned_designer', designer);
      updateOrder(order.id, { assignedDesigner: designer });
    } catch (e) { console.error('handleAssign failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  async function handleStart(order) {
    setSaving(order.id);
    const startTime = new Date().toISOString();
    try {
      await setMeta(order.orderId, 'start_time', startTime);
      await setMeta(order.orderId, 'paused_duration', '0');
      updateOrder(order.id, { startTime, pausedDuration: 0, pauseTime: null, endTime: null });
    } catch (e) { console.error('handleStart failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  async function handlePause(order) {
    setSaving(order.id);
    const pauseTime = new Date().toISOString();
    try {
      await setMeta(order.orderId, 'pause_time', pauseTime);
      updateOrder(order.id, { pauseTime });
    } catch (e) { console.error('handlePause failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  async function handleResume(order) {
    setSaving(order.id);
    const extra = Date.now() - new Date(order.pauseTime).getTime();
    const newPausedDuration = (order.pausedDuration ?? 0) + extra;
    try {
      await setMeta(order.orderId, 'paused_duration', String(newPausedDuration));
      await setMeta(order.orderId, 'pause_time', '');
      updateOrder(order.id, { pausedDuration: newPausedDuration, pauseTime: null });
    } catch (e) { console.error('handleResume failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  async function handleComplete(order) {
    setSaving(order.id);
    const endTime = new Date().toISOString();
    try {
      await setMeta(order.orderId, 'end_time', endTime);
      await setMeta(order.orderId, 'pause_time', '');
      updateOrder(order.id, { endTime, pauseTime: null });
    } catch (e) { console.error('handleComplete failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  async function handleReset(order) {
    if (!confirm('Reset this order back to Unassigned? This will clear all timer data.')) return;
    setSaving(order.id);
    try {
      await setMeta(order.orderId, 'start_time', '');
      await setMeta(order.orderId, 'end_time', '');
      await setMeta(order.orderId, 'pause_time', '');
      await setMeta(order.orderId, 'paused_duration', '');
      await setMeta(order.orderId, 'assigned_designer', '');
      updateOrder(order.id, {
        startTime: null, endTime: null, pauseTime: null,
        pausedDuration: 0, assignedDesigner: null,
      });
    } catch (e) { console.error('handleReset failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  async function handleSaveNote(order) {
    const note = noteInputs[order.id] ?? order.staffNote ?? '';
    setSaving(order.id + '-note');
    try {
      await setMeta(order.orderId, 'staff_note', note);
      updateOrder(order.id, { staffNote: note });
    } catch (e) { console.error('handleSaveNote failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  function startEdit(order) {
    setEditingId(order.id);
    setEditFields({
      arrangementName: order.arrangementName ?? '', size: order.size ?? '',
      deliveryDate: order.deliveryDate ?? '', deliverySlot: order.deliverySlot ?? '',
      recipientName: order.recipientName ?? '', recipientAddress: order.recipientAddress ?? '',
      senderNote: order.senderNote ?? '', fulfillmentLocation: order.fulfillmentLocation ?? '',
    });
  }

  async function saveEdit(order) {
    setSaving(order.id);
    try {
      const saves = [];
      if (editFields.arrangementName) saves.push(setMeta(order.orderId, 'arrangement_name_override', editFields.arrangementName));
      if (editFields.size) saves.push(setMeta(order.orderId, 'size_override', editFields.size));
      if (editFields.fulfillmentLocation) saves.push(setMeta(order.orderId, 'fulfillment_location', editFields.fulfillmentLocation));
      if (editFields.deliverySlot) saves.push(setMeta(order.orderId, 'delivery_slot_override', editFields.deliverySlot));
      await Promise.all(saves);
      updateOrder(order.id, {
        arrangementName: editFields.arrangementName || order.arrangementName,
        size: editFields.size || order.size,
        fulfillmentLocation: editFields.fulfillmentLocation || order.fulfillmentLocation,
        deliverySlot: editFields.deliverySlot || order.deliverySlot,
      });
      setEditingId(null);
    } catch (e) { console.error('saveEdit failed:', e); setError(e.message); }
    finally { setSaving(null); }
  }

  return (
    <>
      <style>{css}</style>
      <div className="q">
        <div className="q-header">
          <div>
            <div className="q-title">Order Queue</div>
            {lastRefresh && <div className="q-subtitle">Last updated {lastRefresh}</div>}
          </div>
          <button className="q-refresh" onClick={() => window.location.reload()}>↻ Refresh</button>
        </div>

        <div className="q-stats">
          <div className="q-stat s-total"><div className="q-stat-num">{summary.total}</div><div className="q-stat-label">Total Orders</div></div>
          <div className="q-stat s-unassigned"><div className="q-stat-num">{summary.unassigned}</div><div className="q-stat-label">Unassigned</div></div>
          <div className="q-stat s-inprogress"><div className="q-stat-num">{summary.inProgress}</div><div className="q-stat-label">In Progress</div></div>
          <div className="q-stat s-complete"><div className="q-stat-num">{summary.complete}</div><div className="q-stat-label">Complete</div></div>
        </div>

        <div className="q-toolbar">
          <div className="q-filter-group">
            {STATUSES.map(f => (
              <button key={f} className={`q-pill p-status ${statusFilter === f ? 'active' : ''}`} onClick={() => setStatusFilter(f)}>{f}</button>
            ))}
          </div>
          <div className="q-divider" />
          <div className="q-filter-group">
            <span className="q-loc-label">Location</span>
            {LOCATIONS.map(l => (
              <button key={l} className={`q-pill p-location ${locationFilter === l ? 'active' : ''}`} onClick={() => setLocationFilter(locationFilter === l ? null : l)}>{l}</button>
            ))}
          </div>
        </div>

        {error && (
          <div className="q-error">
            ⚠️ {error}
            <button onClick={() => setError(null)} style={{marginLeft:8,background:'none',border:'none',cursor:'pointer'}}>✕</button>
          </div>
        )}

        {filtered.length === 0 ? (
          <div className="q-empty">No orders match the current filters.</div>
        ) : (
          <div className="q-table-wrap">
            <table className="q-table">
              <thead>
                <tr>
                  <th>Order</th><th>Arrangement</th><th>Delivery</th>
                  <th>Location</th><th>Designer</th><th>Status</th><th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(order => {
                  const isPaused = !!order.pauseTime && !order.endTime;
                  const isRunning = !!order.startTime && !order.endTime && !isPaused;
                  const isSelected = selectedId === order.id;
                  const isEditing = editingId === order.id;
                  const urgent = isUrgent(order, today);
                  const rowClass = urgent ? 'r-urgent' : isPaused ? 'r-paused' : isRunning ? 'r-inprogress' : order.status === 'Complete' ? 'r-complete' : '';
                  const noteVal = noteInputs[order.id] ?? order.staffNote ?? '';

                  return (
                    <React.Fragment key={order.id}>
                      <tr className={rowClass} onClick={() => { setSelectedId(isSelected ? null : order.id); if (isSelected) setEditingId(null); }}>
                        <td>
                          <div className="q-order-num">{order.orderNumber}</div>
                          {urgent && <span className="badge badge-urgent" style={{marginTop:'5px',display:'inline-flex'}}>🔴 Urgent</span>}
                          {order.financialStatus && order.financialStatus !== 'PAID' && (
                            <span className="badge badge-unpaid" style={{marginTop:'5px',display:'inline-flex'}}>Unpaid</span>
                          )}
                        </td>
                        <td>
                          <div className="q-arr">
                            {order.imageUrl && <img src={order.imageUrl} alt={order.arrangementName} />}
                            <div>
                              <div className="q-arr-name">{order.arrangementName}</div>
                              {order.size && <div className="q-arr-size">{order.size}</div>}
                            </div>
                          </div>
                        </td>
                        <td>
                          <div className="q-del-day">{dayLabel(order, today, tomorrow)}</div>
                          {order.deliverySlot && <div className="q-del-slot">{order.deliverySlot}</div>}
                        </td>
                        <td>{order.fulfillmentLocation ? <span className="badge badge-location">{order.fulfillmentLocation}</span> : <span style={{color:'#9ca3af'}}>—</span>}</td>
                        <td>{order.assignedDesigner ? <span className="q-designer">{order.assignedDesigner}</span> : <span className="q-no-designer">Unassigned</span>}</td>
                        <td>
                          {order.status === 'Complete' && <span className="badge badge-complete">✅ Complete</span>}
                          {isPaused && <span className="badge badge-paused">⏸ Paused</span>}
                          {isRunning && <span className="badge badge-inprogress">🔵 In Progress</span>}
                          {order.status === 'Unassigned' && !urgent && <span className="badge badge-unassigned">🟡 Unassigned</span>}
                          <ElapsedTimer order={order} />
                        </td>
                        <td onClick={e => e.stopPropagation()}>
                          <div className="q-actions">
                            {!order.startTime && <button className="btn btn-start" disabled={saving === order.id || undefined} onClick={() => handleStart(order)}>▶ Start</button>}
                            {isRunning && <button className="btn btn-pause" disabled={saving === order.id || undefined} onClick={() => handlePause(order)}>⏸ Pause</button>}
                            {isPaused && <button className="btn btn-resume" disabled={saving === order.id || undefined} onClick={() => handleResume(order)}>▶ Resume</button>}
                            {order.startTime && !order.endTime && <button className="btn btn-done" disabled={saving === order.id || undefined} onClick={() => handleComplete(order)}>✓ Done</button>}
                            <button className="btn btn-reset" disabled={saving === order.id || undefined} onClick={() => handleReset(order)} title="Reset to Unassigned">↺</button>
                            <button className="btn btn-details" onClick={() => { setSelectedId(isSelected ? null : order.id); if (isSelected) setEditingId(null); }}>{isSelected ? 'Close' : 'Details'}</button>
                          </div>
                        </td>
                      </tr>

                      {isSelected && (
                        <tr>
                          <td colSpan="7" style={{padding:0}}>
                            <div className="detail-panel">
                              {!isEditing ? (
                                <>
                                  <div className="detail-cols">
                                    <div>
                                      <div className="detail-col-title">Arrangement</div>
                                      <div className="detail-col-body">
                                        <div>Size: {order.size ?? '—'}</div>
                                        <div>Est. time: {order.estimatedTime ? order.estimatedTime + ' min' : '—'}</div>
                                        <div>Add-ons: {order.addOns?.length > 0 ? order.addOns.join(', ') : 'None'}</div>
                                        <div>Recipe: {order.floralRecipe ?? '—'}</div>
                                      </div>
                                    </div>
                                    <div>
                                      <div className="detail-col-title">Recipient</div>
                                      <div className="detail-col-body">
                                        <div>{order.recipientName ?? '—'}</div>
                                        <div>{order.recipientAddress ?? '—'}</div>
                                        <div>{order.deliverySlot ?? '—'} · {dayLabel(order, today, tomorrow)}</div>
                                      </div>
                                    </div>
                                    <div>
                                      <div className="detail-col-title">Sender note</div>
                                      <div className="detail-col-body">
                                        <div>{order.senderNote ?? 'None'}</div>
                                        <div style={{marginTop:'8px'}}><span className={'badge ' + (order.financialStatus === 'PAID' ? 'badge-paid' : 'badge-unpaid')}>{order.financialStatus ?? '—'}</span></div>
                                      </div>
                                    </div>
                                  </div>

                                  <div className="detail-note">
                                    <div className="detail-note-label">Staff note</div>
                                    <div className="detail-note-row">
                                      <textarea
                                        className="detail-note-input"
                                        placeholder="Add an internal note visible to all staff…"
                                        value={noteVal}
                                        onChange={e => setNoteInputs(n => ({ ...n, [order.id]: e.target.value }))}
                                      />
                                      <button
                                        className="btn btn-save"
                                        disabled={saving === order.id + '-note' || undefined}
                                        onClick={() => handleSaveNote(order)}
                                      >
                                        {saving === order.id + '-note' ? 'Saving…' : 'Save note'}
                                      </button>
                                    </div>
                                  </div>

                                  <div className="detail-assign" style={{marginTop:'16px'}}>
                                    <div className="detail-assign-label">Assign to designer</div>
                                    <div className="detail-assign-btns">
                                      {designers.map(d => (
                                        <button key={d} className={'btn btn-assign ' + (order.assignedDesigner === d ? 'active' : '')} disabled={saving === order.id || undefined} onClick={() => handleAssign(order, d)}>{d}</button>
                                      ))}
                                    </div>
                                  </div>
                                  <div className="detail-footer">
                                    <button className="btn btn-edit" onClick={() => startEdit(order)}>✏️ Edit order</button>
                                    <button className="btn btn-reset" disabled={saving === order.id || undefined} onClick={() => handleReset(order)}>↺ Reset to Unassigned</button>
                                    <a className="detail-shopify-link" href={'shopify:admin/orders/' + order.orderId}>Open in Shopify admin →</a>
                                  </div>
                                </>
                              ) : (
                                <>
                                  <div className="edit-grid">
                                    {[
                                      { label: 'Arrangement name', key: 'arrangementName' },
                                      { label: 'Size', key: 'size' },
                                      { label: 'Recipient name', key: 'recipientName' },
                                      { label: 'Recipient address', key: 'recipientAddress' },
                                      { label: 'Delivery date (YYYY-MM-DD)', key: 'deliveryDate' },
                                      { label: 'Sender note', key: 'senderNote' },
                                    ].map(({ label, key }) => (
                                      <div key={key}>
                                        <div className="edit-label">{label}</div>
                                        <input className="edit-input" value={editFields[key] ?? ''} onChange={e => setEditFields(f => ({ ...f, [key]: e.target.value }))} />
                                      </div>
                                    ))}
                                    <div>
                                      <div className="edit-label">Delivery slot</div>
                                      <select className="edit-select" value={editFields.deliverySlot ?? ''} onChange={e => setEditFields(f => ({ ...f, deliverySlot: e.target.value }))}>
                                        <option value="">— Select —</option>
                                        {DELIVERY_SLOTS.map(s => <option key={s} value={s}>{s}</option>)}
                                      </select>
                                    </div>
                                    <div>
                                      <div className="edit-label">Location</div>
                                      <select className="edit-select" value={editFields.fulfillmentLocation ?? ''} onChange={e => setEditFields(f => ({ ...f, fulfillmentLocation: e.target.value }))}>
                                        <option value="">— Select —</option>
                                        <option value="Courtice">Courtice</option>
                                        <option value="Whitby">Whitby</option>
                                      </select>
                                    </div>
                                  </div>
                                  <div className="q-actions">
                                    <button className="btn btn-save" disabled={saving === order.id || undefined} onClick={() => saveEdit(order)}>{saving === order.id ? 'Saving...' : 'Save changes'}</button>
                                    <button className="btn btn-cancel" onClick={() => setEditingId(null)}>Cancel</button>
                                  </div>
                                </>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}