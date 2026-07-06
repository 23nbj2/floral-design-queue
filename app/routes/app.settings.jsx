import { useState } from "react";
import { useLoaderData } from "react-router";
import { authenticate } from "../shopify.server";

export const loader = async ({ request }) => {
  const { admin } = await authenticate.admin(request);
  const response = await admin.graphql(`
    {
      shop {
        id
        designerNames: metafield(namespace: "custom", key: "designer_names") { value }
        queueTag: metafield(namespace: "custom", key: "queue_tag") { value }
      }
    }
  `);
  const data = await response.json();
  const shop = data.data.shop;
  const designers = shop.designerNames?.value ? JSON.parse(shop.designerNames.value) : ['Kelly', 'Brooklyn', 'Sal', 'Deb', 'Peg', 'Julia'];
  const queueTag = shop.queueTag?.value ?? '';
  const shopId = shop.id;
  return { designers, queueTag, shopId };
};

const css = `
  * { box-sizing: border-box; }
  .st { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; color: #111827; padding: 24px 28px; max-width: 800px; margin: 0 auto; }
  .st-title { font-size: 22px; font-weight: 700; color: #111827; letter-spacing: -0.3px; margin-bottom: 24px; }

  .st-card { background: #fff; border: 1px solid #e5e7eb; border-radius: 12px; padding: 24px; margin-bottom: 20px; }
  .st-card-title { font-size: 16px; font-weight: 700; color: #111827; margin-bottom: 4px; }
  .st-card-desc { font-size: 13px; color: #6b7280; margin-bottom: 20px; line-height: 1.5; }

  .st-designer-list { display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px; }
  .st-designer-row { display: flex; align-items: center; gap: 12px; padding: 12px 16px; background: #f9fafb; border: 1px solid #f3f4f6; border-radius: 8px; }
  .st-designer-num { font-size: 12px; font-weight: 700; color: #9ca3af; width: 20px; text-align: center; }
  .st-designer-name { font-size: 14px; font-weight: 600; color: #111827; flex: 1; }
  .st-remove-btn { padding: 5px 12px; border-radius: 6px; border: 1px solid #fecaca; background: #fff; color: #dc2626; font-size: 12px; font-weight: 600; cursor: pointer; transition: all 0.15s; }
  .st-remove-btn:hover { background: #fef2f2; }

  .st-add-row { display: flex; gap: 10px; }
  .st-input { flex: 1; padding: 9px 12px; border: 1.5px solid #e5e7eb; border-radius: 8px; font-size: 14px; color: #111827; }
  .st-input:focus { outline: none; border-color: #6366f1; box-shadow: 0 0 0 3px rgba(99,102,241,0.1); }
  .st-add-btn { padding: 9px 18px; border-radius: 8px; border: none; background: #4f46e5; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; white-space: nowrap; }
  .st-add-btn:hover { background: #4338ca; }
  .st-add-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  .st-save-btn { padding: 10px 24px; border-radius: 8px; border: none; background: #059669; color: #fff; font-size: 14px; font-weight: 600; cursor: pointer; margin-top: 16px; }
  .st-save-btn:hover { background: #047857; }
  .st-save-btn:disabled { opacity: 0.4; cursor: not-allowed; }

  .st-tag-row { display: flex; gap: 10px; align-items: flex-end; }
  .st-field { flex: 1; }
  .st-field-label { font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.06em; margin-bottom: 6px; }

  .st-toast { position: fixed; bottom: 24px; right: 24px; background: #111827; color: #fff; padding: 12px 20px; border-radius: 10px; font-size: 14px; font-weight: 500; z-index: 1000; animation: fadeIn 0.2s ease; }
  @keyframes fadeIn { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: translateY(0); } }

  .st-about { background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 12px; padding: 20px 24px; }
  .st-about-title { font-size: 14px; font-weight: 700; color: #374151; margin-bottom: 12px; }
  .st-about-row { display: flex; justify-content: space-between; padding: 8px 0; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
  .st-about-row:last-child { border-bottom: none; }
  .st-about-key { color: #6b7280; font-weight: 500; }
  .st-about-val { color: #111827; font-weight: 600; }
`;

export default function SettingsPage() {
  const { designers: initialDesigners, queueTag: initialTag, shopId } = useLoaderData();
  const [designers, setDesigners] = useState(initialDesigners);
  const [newDesigner, setNewDesigner] = useState('');
  const [queueTag, setQueueTag] = useState(initialTag);
  const [saving, setSaving] = useState(false);
  const [toast, setToast] = useState(null);

  function showToast(msg) {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  }

  async function saveMetafield(key, value, type = 'single_line_text_field') {
    await fetch('/app/api/shop-metafield', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ shopId, key, value, type }),
    });
  }

  function addDesigner() {
    const name = newDesigner.trim();
    if (!name || designers.includes(name)) return;
    setDesigners([...designers, name]);
    setNewDesigner('');
  }

  function removeDesigner(name) {
    setDesigners(designers.filter(d => d !== name));
  }

  async function saveDesigners() {
    setSaving(true);
    try {
      await saveMetafield('designer_names', JSON.stringify(designers), 'multi_line_text_field');
      showToast('✓ Designer list saved');
    } catch { showToast('Error saving'); } finally { setSaving(false); }
  }

  async function saveTag() {
    setSaving(true);
    try {
      await saveMetafield('queue_tag', queueTag);
      showToast('✓ Queue tag saved');
    } catch { showToast('Error saving'); } finally { setSaving(false); }
  }

  return (
    <>
      <style>{css}</style>
      <div className="st">
        <div className="st-title">Settings</div>

        <div className="st-card">
          <div className="st-card-title">Design Team</div>
          <div className="st-card-desc">Manage the designers shown in the Order Queue and My Work pages. Changes take effect immediately after saving.</div>

          <div className="st-designer-list">
            {designers.map((d, i) => (
              <div key={d} className="st-designer-row">
                <div className="st-designer-num">{i + 1}</div>
                <div className="st-designer-name">{d}</div>
                <button className="st-remove-btn" onClick={() => removeDesigner(d)}>Remove</button>
              </div>
            ))}
          </div>

          <div className="st-add-row">
            <input
              className="st-input"
              placeholder="New designer name (e.g. Jordan)"
              value={newDesigner}
              onChange={e => setNewDesigner(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && addDesigner()}
            />
            <button className="st-add-btn" disabled={!newDesigner.trim()} onClick={addDesigner}>Add designer</button>
          </div>

          <button className="st-save-btn" disabled={saving} onClick={saveDesigners}>
            {saving ? 'Saving...' : 'Save designer list'}
          </button>
        </div>

        <div className="st-card">
          <div className="st-card-title">Product Tag Filter</div>
          <div className="st-card-desc">Only orders containing products with this tag will appear in the queue. Leave blank to show all unfulfilled orders.</div>

          <div className="st-tag-row">
            <div className="st-field">
              <div className="st-field-label">Tag name</div>
              <input className="st-input" placeholder="e.g. floral-arrangement" value={queueTag} onChange={e => setQueueTag(e.target.value)} />
            </div>
            <button className="st-add-btn" disabled={saving} onClick={saveTag}>Save tag</button>
          </div>
        </div>

        <div className="st-about">
          <div className="st-about-title">About</div>
          <div className="st-about-row"><span className="st-about-key">App</span><span className="st-about-val">Floral Design Queue</span></div>
          <div className="st-about-row"><span className="st-about-key">Store</span><span className="st-about-val">Van Belle Flowers</span></div>
          <div className="st-about-row"><span className="st-about-key">Locations</span><span className="st-about-val">Courtice & Whitby</span></div>
          <div className="st-about-row"><span className="st-about-key">API version</span><span className="st-about-val">2026-04</span></div>
        </div>
      </div>
      {toast && <div className="st-toast">{toast}</div>}
    </>
  );
}