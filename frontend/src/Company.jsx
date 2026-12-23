import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { mad, waLink } from './utils.js';

/**
 * Phase 2 UI — delivery company operations.
 * Company: dashboard, shipments inbox/dispatch board, staff, zones/fees,
 * finance (balances, handovers, settlements, disputes).
 * Seller: partners, dispatch orders, shipment tracking, settlement confirm.
 * Company livreur: assigned shipments, scan/manual code, attempts, cash,
 * handover report. Money is recorded/reconciled only — never transferred.
 */

export const SHIPMENT_STATUS = {
  dispatched: 'Envoyé à la société', accepted: 'Accepté', rejected: 'Refusé par la société',
  assigned: 'Assigné', out_for_delivery: 'En livraison', delivered: 'Livré',
  refused: 'Refusé par le client', returned: 'Retour au hub',
  returned_to_seller: 'Retour reçu par le vendeur',
};

function useLoad(fn, deps = []) {
  const [state, setState] = useState({ loading: true, data: null, error: '' });
  const reload = useCallback(async () => {
    try {
      const data = await fn();
      setState({ loading: false, data, error: '' });
    } catch (err) {
      setState({ loading: false, data: null, error: err.message });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

async function act(ctx, reload, fn, okMsg) {
  try {
    await fn();
    if (okMsg) ctx.setNotice(okMsg);
    ctx.setError('');
    await reload();
    if (ctx.reload) ctx.reload();
  } catch (err) {
    ctx.setError(err.message);
  }
}

export function ShipmentCard({ ctx, shipment, role, staff, reload }) {
  const [cash, setCash] = useState(shipment.codAmount);
  const [courierId, setCourierId] = useState('');
  const [reason, setReason] = useState('prix');
  const s = shipment;
  const couriers = (staff || []).filter((m) => m.role === 'livreur' && m.status === 'active');
  const post = (path, body, msg) => act(ctx, reload, () => api(path, { method: 'POST', body }), msg);
  return (
    <div className="card">
      <div className="spread">
        <strong>{s.code}</strong>
        <span className="badge">{SHIPMENT_STATUS[s.status] || s.status}</span>
      </div>
      <div>{s.client.name} · {s.client.city} · {s.client.phone}</div>
      <div className="muted">
        {s.items.map((i) => `${i.name} x${i.qty}`).join(', ')} · COD <strong>{mad(s.codAmount)}</strong>
        {' '}· frais société {mad(s.feeSnapshot.totalFee)}
        {s.cashCollected != null && <> · cash collecté {mad(s.cashCollected)}</>}
        {s.attempts.length > 0 && <> · {s.attempts.length} tentative(s)</>}
      </div>
      {s.client.address && s.client.address !== '•••' && (
        <div className="muted">{s.client.address}{s.client.landmark ? ` (${s.client.landmark})` : ''}</div>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        {role === 'company' && s.status === 'dispatched' && (<>
          <button className="btn primary" onClick={() => post(`/shipments/${s.id}/accept`, {}, 'Expédition acceptée')}>Accepter</button>
          <button className="btn danger" onClick={() => post(`/shipments/${s.id}/reject`, { reason: 'Refusé par la société' }, 'Expédition refusée')}>Refuser</button>
        </>)}
        {role === 'company' && ['accepted', 'assigned'].includes(s.status) && (<>
          <select value={courierId} onChange={(e) => setCourierId(e.target.value)} style={{ width: 'auto' }}>
            <option value="">Choisir un livreur…</option>
            {couriers.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
          </select>
          <button className="btn primary" disabled={!courierId}
            onClick={() => post(`/shipments/${s.id}/assign`, { courierId }, 'Livreur assigné')}>
            {s.status === 'assigned' ? 'Réassigner' : 'Assigner'}
          </button>
        </>)}
        {role === 'company' && s.status === 'refused' && (
          <button className="btn" onClick={() => post(`/shipments/${s.id}/status`, { status: 'returned' }, 'Retour au hub enregistré')}>Retour reçu au hub</button>
        )}
        {role === 'courier' && s.status === 'assigned' && (
          <button className="btn primary big" onClick={() => post(`/shipments/${s.id}/status`, { status: 'out_for_delivery' }, 'En livraison')}>🚚 Prendre le colis</button>
        )}
        {role === 'courier' && s.status === 'out_for_delivery' && (<>
          <a className="btn" href={`tel:${s.client.phone}`}>📞 Appeler</a>
          <a className="btn" target="_blank" rel="noreferrer" href={waLink(s.client.phone, `Salam, votre colis ${s.code} arrive. Préparez ${s.codAmount} MAD.`)}>WhatsApp</a>
          <input type="number" value={cash} onChange={(e) => setCash(e.target.value)} style={{ width: 110 }} aria-label="Cash collecté" />
          <button className="btn primary" onClick={() => post(`/shipments/${s.id}/status`, { status: 'delivered', cashCollected: Number(cash) }, 'Livré, cash enregistré')}>✅ Livré</button>
          <select value={reason} onChange={(e) => setReason(e.target.value)} style={{ width: 'auto' }}>
            <option value="prix">Prix</option><option value="pas_interesse">Pas intéressé</option>
            <option value="fausse_commande">Fausse commande</option><option value="client_absent">Client absent</option>
            <option value="autre">Autre</option>
          </select>
          <button className="btn danger" onClick={() => post(`/shipments/${s.id}/status`, { status: 'refused', refusalReason: reason }, 'Refus enregistré')}>Refusé</button>
          <button className="btn warn" onClick={() => post(`/shipments/${s.id}/attempt`, { reason: 'absent' }, 'Tentative enregistrée (client absent)')}>Client absent</button>
        </>)}
        {role === 'seller' && s.status === 'returned' && (
          <button className="btn primary" onClick={() => post(`/shipments/${s.id}/status`, { status: 'returned_to_seller' }, 'Retour reçu, stock restauré')}>📥 Confirmer réception du retour</button>
        )}
      </div>
      {s.history.length > 0 && (
        <div className="events">
          {s.history.slice(-4).map((h, i) => (
            <div key={i}>{new Date(h.at).toLocaleString('fr-MA')} — {h.label || SHIPMENT_STATUS[h.to]}</div>
          ))}
        </div>
      )}
    </div>
  );
}

export function CompanyDashboard({ ctx }) {
  const { loading, data, error } = useLoad(() => api('/company/dashboard'));
  if (loading) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const d = data.dashboard;
  return (
    <div>
      <h1>🏢 Société de livraison</h1>
      <div className="stats-grid">
        <div className="stat"><div className="v">{d.shipmentsToday}</div><div className="l">Expéditions aujourd'hui</div></div>
        <div className="stat"><div className="v">{d.byStatus.dispatched || 0}</div><div className="l">À accepter</div></div>
        <div className="stat"><div className="v">{d.inTransit}</div><div className="l">En transit</div></div>
        <div className="stat"><div className="v">{d.delivered}</div><div className="l">Livrées</div></div>
        <div className="stat"><div className="v">{d.refused}</div><div className="l">Refusées</div></div>
        <div className="stat"><div className="v">{d.activePartners}</div><div className="l">Vendeurs partenaires</div></div>
        <div className="stat"><div className="v">{mad(d.collected)}</div><div className="l">Cash collecté (registre)</div></div>
        <div className="stat"><div className="v">{mad(d.companyFees)}</div><div className="l">Frais société</div></div>
        <div className="stat"><div className="v">{mad(d.outstandingToSellers)}</div><div className="l">Reste dû aux vendeurs</div></div>
      </div>
      <h2>Cash chez les livreurs</h2>
      {d.courierOutstanding.length === 0 && <p className="hint">Aucun cash en attente.</p>}
      {d.courierOutstanding.map((c) => (
        <div key={c.courierId} className="card spread">
          <span>Collecté {mad(c.collected)} · remis confirmé {mad(c.handedOver)}</span>
          <strong>{mad(c.outstanding)} à remettre</strong>
        </div>
      ))}
    </div>
  );
}

export function CompanyShipments({ ctx }) {
  const [filter, setFilter] = useState('');
  const [selected, setSelected] = useState({});
  const [bulkCourier, setBulkCourier] = useState('');
  const { loading, data, error, reload } = useLoad(async () => {
    const [shipments, staff] = await Promise.all([api('/shipments'), api('/company/staff')]);
    return { shipments: shipments.shipments, staff: staff.staff };
  });
  if (loading) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const list = data.shipments.filter((s) => !filter || s.status === filter);
  const selectedIds = Object.keys(selected).filter((id) => selected[id]);
  const couriers = data.staff.filter((m) => m.role === 'livreur' && m.status === 'active');
  return (
    <div>
      <h1>📦 Expéditions reçues</h1>
      <div className="row">
        <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Tous les statuts</option>
          {Object.entries(SHIPMENT_STATUS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <button className="btn" disabled={!selectedIds.length}
          onClick={() => act(ctx, reload, () => api('/shipments/bulk-accept', { method: 'POST', body: { shipmentIds: selectedIds } }), 'Acceptation en masse faite')}>
          Accepter la sélection ({selectedIds.length})
        </button>
        <select value={bulkCourier} onChange={(e) => setBulkCourier(e.target.value)} style={{ width: 'auto' }}>
          <option value="">Livreur (masse)…</option>
          {couriers.map((m) => <option key={m.user.id} value={m.user.id}>{m.user.name}</option>)}
        </select>
        <button className="btn primary" disabled={!selectedIds.length || !bulkCourier}
          onClick={() => act(ctx, reload, () => api('/shipments/bulk-assign', { method: 'POST', body: { shipmentIds: selectedIds, courierId: bulkCourier } }), 'Assignation en masse faite')}>
          Assigner la sélection
        </button>
      </div>
      {list.length === 0 && <p className="hint">Aucune expédition. Les vendeurs partenaires envoient leurs colis ici.</p>}
      {list.map((s) => (
        <div key={s.id}>
          <label className="hint">
            <input type="checkbox" style={{ width: 'auto' }} checked={!!selected[s.id]}
              onChange={(e) => setSelected({ ...selected, [s.id]: e.target.checked })} /> sélectionner
          </label>
          <ShipmentCard ctx={ctx} shipment={s} role="company" staff={data.staff} reload={reload} />
        </div>
      ))}
    </div>
  );
}

export function CompanyStaff({ ctx }) {
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', role: 'livreur' });
  const { loading, data, error, reload } = useLoad(() => api('/company/staff'));
  if (loading) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div>
      <h1>👥 Équipe société</h1>
      {data.staff.map((m) => (
        <div key={m.user.id} className="card spread">
          <span><strong>{m.user.name}</strong> · {m.user.email} · <span className="badge">{m.role}</span>
            {m.status !== 'active' && <span className="badge refusee">désactivé</span>}</span>
          {m.role !== 'owner' && (
            <button className="btn" onClick={() => act(ctx, reload,
              () => api(`/company/staff/${m.user.id}`, { method: 'PATCH', body: { active: m.status !== 'active' } }),
              m.status === 'active' ? 'Compte désactivé' : 'Compte réactivé')}>
              {m.status === 'active' ? 'Désactiver' : 'Réactiver'}
            </button>
          )}
        </div>
      ))}
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        act(ctx, reload, () => api('/company/staff', { method: 'POST', body: form }), 'Compte créé');
      }}>
        <h2>Ajouter un dispatcher / livreur</h2>
        <div className="form-grid">
          <div><label>Nom</label><input value={form.name} onChange={set('name')} required /></div>
          <div><label>Email</label><input type="email" value={form.email} onChange={set('email')} required /></div>
          <div><label>Téléphone</label><input value={form.phone} onChange={set('phone')} /></div>
          <div><label>Mot de passe (8+)</label><input type="password" value={form.password} onChange={set('password')} required /></div>
          <div><label>Rôle</label>
            <select value={form.role} onChange={set('role')}>
              <option value="livreur">Livreur</option>
              <option value="dispatcher">Dispatcher</option>
            </select>
          </div>
        </div>
        <button className="btn primary">Créer le compte</button>
      </form>
    </div>
  );
}

export function CompanySettings({ ctx }) {
  const { loading, data, error, reload } = useLoad(() => api('/company/profile'));
  const [form, setForm] = useState(null);
  useEffect(() => {
    if (data && !form) {
      const c = data.company;
      setForm({
        name: c.name, phone: c.phone, city: c.city, zones: (c.zones || []).join(', '),
        deliveryFeeDefault: c.fees?.deliveryFeeDefault ?? 20,
        returnFee: c.fees?.returnFee ?? 0, codFeePercent: c.fees?.codFeePercent ?? 0,
        cityFees: (c.fees?.cityFees || []).map((f) => `${f.city}:${f.fee}`).join(', '),
      });
    }
  }, [data, form]);
  if (loading || !form) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  return (
    <div>
      <h1>⚙️ Société, zones et frais</h1>
      <p className="hint">Ton code société (à donner aux vendeurs): <strong>{data.company.code}</strong></p>
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        const cityFees = form.cityFees.split(',').map((p) => p.trim()).filter(Boolean).map((p) => {
          const [city, fee] = p.split(':');
          return { city: city.trim(), fee: Number(fee) };
        });
        act(ctx, reload, () => api('/company/profile', {
          method: 'PATCH',
          body: {
            name: form.name, phone: form.phone, city: form.city,
            zones: form.zones.split(',').map((z) => z.trim()).filter(Boolean),
            fees: {
              deliveryFeeDefault: Number(form.deliveryFeeDefault),
              returnFee: Number(form.returnFee), codFeePercent: Number(form.codFeePercent),
              cityFees,
            },
          },
        }), 'Profil société enregistré');
      }}>
        <div className="form-grid">
          <div><label>Nom société</label><input value={form.name} onChange={set('name')} required /></div>
          <div><label>Téléphone</label><input value={form.phone} onChange={set('phone')} /></div>
          <div><label>Ville / hub</label><input value={form.city} onChange={set('city')} /></div>
          <div><label>Zones (séparées par virgule)</label><input value={form.zones} onChange={set('zones')} /></div>
          <div><label>Frais livraison par défaut (MAD)</label><input type="number" value={form.deliveryFeeDefault} onChange={set('deliveryFeeDefault')} /></div>
          <div><label>Frais de retour (MAD)</label><input type="number" value={form.returnFee} onChange={set('returnFee')} /></div>
          <div><label>Commission COD %</label><input type="number" step="0.1" value={form.codFeePercent} onChange={set('codFeePercent')} /></div>
          <div><label>Frais par ville (Ville:montant, …)</label><input value={form.cityFees} onChange={set('cityFees')} placeholder="Casablanca:35, Rabat:30" /></div>
        </div>
        <p className="hint">Changer les frais ne modifie jamais les expéditions déjà envoyées (snapshot).</p>
        <button className="btn primary">Enregistrer</button>
      </form>
    </div>
  );
}

export function PartnershipsPage({ ctx, side }) {
  const [code, setCode] = useState('');
  const { loading, data, error, reload } = useLoad(() => api('/partnerships'));
  if (loading) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const myCode = ctx.user.memberships?.find((m) => m.type === side)?.code;
  return (
    <div>
      <h1>🤝 Partenaires</h1>
      {myCode && <p className="hint">Ton code: <strong>{myCode}</strong> — donne-le à {side === 'seller' ? 'la société' : 'tes vendeurs'}.</p>}
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        act(ctx, reload, () => api('/partnerships/invite', { method: 'POST', body: { code } }), 'Invitation envoyée');
      }}>
        <label>{side === 'seller' ? 'Code de la société (CMP-…)' : 'Code du vendeur (SLR-…)'}</label>
        <div className="row">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="CMP-XXXXXX" style={{ width: 200 }} required />
          <button className="btn primary">Inviter</button>
        </div>
      </form>
      {data.partnerships.length === 0 && <p className="hint">Aucun partenariat pour le moment.</p>}
      {data.partnerships.map((p) => {
        const other = side === 'seller' ? p.companyOrg : p.sellerOrg;
        const iInvited = ctx.user.memberships?.some((m) => m.orgId === p.invitedByOrgId);
        return (
          <div key={p.id} className="card">
            <div className="spread">
              <strong>{other?.name} ({other?.code})</strong>
              <span className="badge">{p.status}</span>
            </div>
            <div className="muted">
              Frais convenus: livraison {mad(p.feeAgreement?.deliveryFeeDefault)} · retour {mad(p.feeAgreement?.returnFee)}
              {' '}· COD {p.feeAgreement?.codFeePercent || 0}%
            </div>
            <div className="row" style={{ marginTop: 8 }}>
              {p.status === 'invited' && !iInvited && (<>
                <button className="btn primary" onClick={() => act(ctx, reload,
                  () => api(`/partnerships/${p.id}/respond`, { method: 'POST', body: { accept: true } }), 'Partenariat actif')}>Accepter</button>
                <button className="btn danger" onClick={() => act(ctx, reload,
                  () => api(`/partnerships/${p.id}/respond`, { method: 'POST', body: { accept: false } }), 'Invitation refusée')}>Refuser</button>
              </>)}
              {p.status === 'invited' && iInvited && <span className="hint">En attente de réponse…</span>}
              {p.status === 'active' && (
                <button className="btn warn" onClick={() => act(ctx, reload,
                  () => api(`/partnerships/${p.id}/suspend`, { method: 'POST', body: { suspend: true } }), 'Partenariat suspendu')}>Suspendre</button>
              )}
              {p.status === 'suspended' && (
                <button className="btn primary" onClick={() => act(ctx, reload,
                  () => api(`/partnerships/${p.id}/suspend`, { method: 'POST', body: { suspend: false } }), 'Partenariat réactivé')}>Réactiver</button>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SellerShipments({ ctx }) {
  const [partnershipId, setPartnershipId] = useState('');
  const { loading, data, error, reload } = useLoad(async () => {
    const [shipments, partnerships, settlements, disputes] = await Promise.all([
      api('/shipments'), api('/partnerships'),
      api('/finance/company-settlements'), api('/disputes'),
    ]);
    return {
      shipments: shipments.shipments,
      partnerships: partnerships.partnerships.filter((p) => p.status === 'active'),
      settlements: settlements.settlements, disputes: disputes.disputes,
    };
  });
  if (loading) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const dispatchable = ctx.data.orders.filter((o) => ['confirmee', 'preparee'].includes(o.status));
  const activeShipmentOrderIds = new Set(data.shipments
    .filter((s) => !['delivered', 'rejected', 'returned_to_seller'].includes(s.status))
    .map((s) => s.orderId));
  return (
    <div>
      <h1>🚚 Expéditions via société</h1>
      {data.partnerships.length === 0 && (
        <div className="alert">Aucun partenariat actif. Va dans « Partenaires » et invite une société avec son code CMP-…</div>
      )}
      {data.partnerships.length > 0 && (
        <div className="card">
          <label>Société partenaire</label>
          <select value={partnershipId} onChange={(e) => setPartnershipId(e.target.value)}>
            <option value="">Choisir…</option>
            {data.partnerships.map((p) => (
              <option key={p.id} value={p.id}>{p.companyOrg?.name} — frais {mad(p.feeAgreement?.deliveryFeeDefault)}</option>
            ))}
          </select>
          <h2>Commandes prêtes à expédier</h2>
          {dispatchable.filter((o) => !activeShipmentOrderIds.has(o._id)).map((o) => (
            <div key={o._id} className="spread" style={{ padding: '6px 0' }}>
              <span>{o.number} · {o.client.name} · {o.client.city} · {mad(o.total)}</span>
              <button className="btn primary" disabled={!partnershipId}
                onClick={() => act(ctx, reload,
                  () => api('/shipments/dispatch', { method: 'POST', body: { partnershipId, orderId: o._id } }),
                  'Colis envoyé à la société')}>
                Expédier
              </button>
            </div>
          ))}
          {dispatchable.length === 0 && <p className="hint">Aucune commande confirmée/préparée.</p>}
        </div>
      )}
      <h2>Suivi des expéditions</h2>
      {data.shipments.map((s) => (
        <ShipmentCard key={s.id} ctx={ctx} shipment={s} role="seller" reload={reload} />
      ))}
      <h2>Règlements société à confirmer</h2>
      {data.settlements.filter((s) => s.status === 'reported').map((s) => (
        <div key={s._id} className="card spread">
          <span>La société déclare t'avoir remis <strong>{mad(s.amountReported)}</strong> (hors Wassel)</span>
          <button className="btn primary" onClick={() => act(ctx, reload,
            () => api(`/finance/company-settlements/${s._id}/confirm`, { method: 'POST', body: { amount: s.amountReported } }),
            'Règlement confirmé')}>Confirmer reçu</button>
        </div>
      ))}
      {data.settlements.length === 0 && <p className="hint">Aucun règlement pour le moment.</p>}
      <DisputesList ctx={ctx} disputes={data.disputes} reload={reload} />
    </div>
  );
}

function DisputesList({ ctx, disputes, reload }) {
  return (
    <>
      <h2>Litiges</h2>
      {disputes.length === 0 && <p className="hint">Aucun litige.</p>}
      {disputes.map((d) => (
        <div key={d._id} className="card">
          <div className="spread"><span>{d.reason}</span><span className="badge">{d.status}</span></div>
          {d.resolutionNote && <div className="muted">Résolution: {d.resolutionNote}</div>}
          {d.status === 'open' && (
            <button className="btn" onClick={() => act(ctx, reload,
              () => api(`/disputes/${d._id}/resolve`, {
                method: 'POST',
                body: { resolutionNote: 'Résolu après vérification', correctionAmount: d.amount || 0 },
              }), 'Litige résolu')}>
              Résoudre{d.amount ? ` avec correction ${mad(d.amount)}` : ''}
            </button>
          )}
        </div>
      ))}
    </>
  );
}

export function CompanyFinance({ ctx }) {
  const [settlement, setSettlement] = useState({ partnershipId: '', amount: '' });
  const { loading, data, error, reload } = useLoad(async () => {
    const [balances, handovers, partnerships, settlements, disputes, ledgerRes] = await Promise.all([
      api('/company/finance/balances'), api('/company/finance/handovers'),
      api('/partnerships'), api('/finance/company-settlements'),
      api('/disputes'), api('/company/finance/ledger?limit=30'),
    ]);
    return {
      balances: balances.balances, handovers: handovers.handovers,
      partnerships: partnerships.partnerships.filter((p) => p.status === 'active'),
      settlements: settlements.settlements, disputes: disputes.disputes,
      ledger: ledgerRes.entries,
    };
  });
  if (loading) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const t = data.balances.totals;
  return (
    <div>
      <h1>🧾 Finance société</h1>
      <p className="hint">Wassel enregistre et réconcilie seulement — aucun argent ne transite par l'app.</p>
      <div className="stats-grid">
        <div className="stat"><div className="v">{mad(t.collected)}</div><div className="l">Collecté</div></div>
        <div className="stat"><div className="v">{mad(t.companyFees)}</div><div className="l">Frais société</div></div>
        <div className="stat"><div className="v">{mad(t.sellerDue)}</div><div className="l">Dû aux vendeurs</div></div>
        <div className="stat"><div className="v">{mad(t.companySettlements)}</div><div className="l">Réglé (confirmé)</div></div>
        <div className="stat"><div className="v">{mad(t.discrepancies)}</div><div className="l">Écarts</div></div>
      </div>
      <h2>Par vendeur partenaire</h2>
      {data.balances.bySeller.map((b) => (
        <div key={b.sellerId} className="card spread">
          <span><strong>{b.sellerName}</strong> · collecté {mad(b.collected)} · frais {mad(b.companyFees)}</span>
          <span>dû {mad(b.sellerDue)} · reste {mad(b.sellerDue - b.companySettlements)}</span>
        </div>
      ))}
      <h2>Remises livreurs à confirmer</h2>
      {data.handovers.filter((h) => h.status === 'reported').map((h) => (
        <div key={h._id} className="card spread">
          <span>Livreur déclare remettre <strong>{mad(h.amountReported)}</strong></span>
          <button className="btn primary" onClick={() => act(ctx, reload,
            () => api(`/company/finance/handovers/${h._id}/confirm`, { method: 'POST', body: { amount: h.amountReported } }),
            'Remise confirmée')}>Confirmer reçu</button>
        </div>
      ))}
      {data.handovers.length === 0 && <p className="hint">Aucune remise.</p>}
      <h2>Déclarer un règlement à un vendeur</h2>
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        act(ctx, reload, () => api('/company/finance/settlements', {
          method: 'POST',
          body: { partnershipId: settlement.partnershipId, amount: Number(settlement.amount) },
        }), 'Règlement déclaré — le vendeur doit confirmer');
      }}>
        <div className="form-grid">
          <div><label>Vendeur partenaire</label>
            <select value={settlement.partnershipId} onChange={(e) => setSettlement({ ...settlement, partnershipId: e.target.value })} required>
              <option value="">Choisir…</option>
              {data.partnerships.map((p) => <option key={p.id} value={p.id}>{p.sellerOrg?.name}</option>)}
            </select>
          </div>
          <div><label>Montant remis (MAD, hors Wassel)</label>
            <input type="number" value={settlement.amount} onChange={(e) => setSettlement({ ...settlement, amount: e.target.value })} required />
          </div>
        </div>
        <button className="btn primary">Déclarer le règlement</button>
      </form>
      <DisputesList ctx={ctx} disputes={data.disputes} reload={reload} />
      <h2>Registre (ledger)</h2>
      {data.ledger.map((e) => (
        <div key={e._id} className="card spread">
          <span>{e.type} · {e.orderNumber} · {e.note}</span><strong>{mad(e.amount)}</strong>
        </div>
      ))}
    </div>
  );
}

export function CourierShipments({ ctx }) {
  const [code, setCode] = useState('');
  const [amount, setAmount] = useState('');
  const { loading, data, error, reload } = useLoad(async () => {
    const [shipments, handovers] = await Promise.all([
      api('/shipments'), api('/company/finance/handovers'),
    ]);
    return { shipments: shipments.shipments, handovers: handovers.handovers };
  });
  if (loading) return <p>Chargement…</p>;
  if (error) return <div className="error">{error}</div>;
  const active = data.shipments.filter((s) => ['assigned', 'out_for_delivery'].includes(s.status));
  const collected = data.shipments
    .filter((s) => s.status === 'delivered')
    .reduce((sum, s) => sum + (s.cashCollected || 0), 0);
  return (
    <div>
      <h1>🚚 Mes colis (société)</h1>
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        act(ctx, reload, async () => {
          const found = await api(`/shipments/scan/${encodeURIComponent(code.trim().toUpperCase())}`);
          ctx.setNotice(`Colis ${found.shipment.code}: ${SHIPMENT_STATUS[found.shipment.status]}`);
        });
      }}>
        <label>Scanner / taper le code WSL du ticket</label>
        <div className="row">
          <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="WSL-2026-000001" style={{ width: 220 }} />
          <button className="btn primary">Chercher</button>
        </div>
      </form>
      <div className="stats-grid">
        <div className="stat"><div className="v">{active.length}</div><div className="l">Colis à livrer</div></div>
        <div className="stat"><div className="v">{mad(collected)}</div><div className="l">Cash collecté (total)</div></div>
      </div>
      {active.map((s) => (
        <ShipmentCard key={s.id} ctx={ctx} shipment={s} role="courier" reload={reload} />
      ))}
      {active.length === 0 && <p className="hint">Aucun colis assigné pour le moment.</p>}
      <h2>Remettre le cash à la société</h2>
      <form className="card" onSubmit={(e) => {
        e.preventDefault();
        act(ctx, reload, () => api('/company/finance/handovers', {
          method: 'POST', body: { amount: Number(amount) },
        }), 'Remise déclarée — la société doit confirmer');
      }}>
        <label>Montant remis (MAD)</label>
        <div className="row">
          <input type="number" value={amount} onChange={(e) => setAmount(e.target.value)} style={{ width: 160 }} required />
          <button className="btn primary">Déclarer la remise</button>
        </div>
        <p className="hint">Tu ne peux pas confirmer ta propre remise: la société confirme le montant reçu.</p>
      </form>
      {data.handovers.map((h) => (
        <div key={h._id} className="card spread">
          <span>Remise déclarée {mad(h.amountReported)}</span><span className="badge">{h.status}</span>
        </div>
      ))}
    </div>
  );
}
