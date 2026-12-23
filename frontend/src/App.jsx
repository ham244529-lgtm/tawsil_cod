import { useCallback, useEffect, useRef, useState } from 'react';
import { api, downloadCsv, getToken, getUser, saveSession, clearSession } from './api.js';
import { STATUS, NEXT, SOURCES, REFUSALS, mad, waLink, whatsappTemplate, darijaScript, ageLabel } from './utils.js';
import Barcode from './Barcode.jsx';
import { t, getLang, saveLang, MOROCCAN_CITIES } from './i18n.js';
import { ProductTicket, OrderTicket, PrintOverlay } from './Tickets.jsx';
import {
  CompanyDashboard, CompanyShipments, CompanyStaff, CompanySettings,
  CompanyFinance, PartnershipsPage, SellerShipments, CourierShipments,
} from './Company.jsx';

const NAV_VENDEUR = [
  ['accueil', '🏠', 'nav_accueil'], ['confirmer', '📞', 'nav_confirmer'],
  ['commandes', '📦', 'nav_commandes'], ['produits', '🏷', 'nav_produits'],
  ['scanner', '📷', 'nav_scanner'], ['cash', '💵', 'nav_cash'],
  ['partenaires', '🤝', 'nav_partenaires'], ['expeditions', '🚚', 'nav_expeditions'],
  ['finance', '🧾', 'nav_finance'], ['stats', '📊', 'nav_stats'],
  ['reglages', '⚙', 'nav_reglages'],
];
const NAV_COMPANY = [
  ['societe', '🏢', 'nav_societe'], ['societe-expeditions', '📦', 'nav_expeditions'],
  ['partenaires', '🤝', 'nav_partenaires'], ['equipe', '👥', 'nav_equipe'],
  ['societe-finance', '🧾', 'nav_finance'], ['societe-reglages', '⚙', 'nav_reglages'],
];
const NAV_COURIER = [['colis', '🚚', 'nav_colis']];
const NAV_LIVREUR = [
  ['accueil', '🏠', 'nav_accueil'], ['commandes', '🚚', 'nav_livraisons'],
  ['scanner', '📷', 'nav_scanner'], ['cash', '💵', 'nav_mon_cash'],
  ['finance', '🧾', 'nav_finance'],
];

function Auth({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', phone: '', password: '', shopName: '', accountType: 'seller', companyName: '', city: '', zones: '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setError(''); setBusy(true);
    try {
      const data = await api(mode === 'login' ? '/auth/login' : '/auth/register', { method: 'POST', body: form });
      const sessionUser = { ...data.user, memberships: data.memberships || [], organization: data.organization };
      saveSession(data.token, sessionUser);
      onLogin(sessionUser);
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }
  return (
    <div className="auth-wrap">
      <div className="logo" style={{ fontSize: '2rem' }}>Wassel <span>COD</span></div>
      <p className="muted">Paiement à la livraison au Maroc: tickets code-barres, confirmation, livraison, cash. Aucune commande perdue, aucun cash perdu.</p>
      <form className="card" onSubmit={submit}>
        <h1>{mode === 'login' ? 'Connexion' : form.accountType === 'company' ? 'Créer ma société de livraison' : 'Créer ma boutique'}</h1>
        {error && <div className="error">{error}</div>}
        {mode === 'register' && (<>
          <label>Type de compte</label>
          <select value={form.accountType} onChange={set('accountType')}>
            <option value="seller">Vendeur e-commerce</option>
            <option value="company">Société de livraison</option>
          </select>
          <label>Nom</label><input value={form.name} onChange={set('name')} required />
          {form.accountType === 'company' ? (<>
            <label>Nom de la société</label><input value={form.companyName} onChange={set('companyName')} required />
            <label>Ville / hub</label><input value={form.city} onChange={set('city')} placeholder="Nador" />
            <label>Zones desservies (virgules)</label><input value={form.zones} onChange={set('zones')} placeholder="Nador, Berkane, Oujda" />
          </>) : (
            <><label>Nom de la boutique</label><input value={form.shopName} onChange={set('shopName')} /></>
          )}
          <label>Téléphone</label><input value={form.phone} onChange={set('phone')} placeholder="06…" />
        </>)}
        <label>Email</label><input type="email" value={form.email} onChange={set('email')} required />
        <label>Mot de passe (8+ caractères)</label><input type="password" value={form.password} onChange={set('password')} required minLength={mode === 'register' ? 8 : undefined} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        <button className="btn primary big" style={{ width: '100%' }} disabled={busy}>
          {busy ? 'Un instant…' : mode === 'login' ? 'Se connecter' : form.accountType === 'company' ? 'Créer le compte société' : 'Créer le compte vendeur'}
        </button>
        <p className="hint">
          {mode === 'login'
            ? <>Pas de compte? <a href="#" onClick={(e) => { e.preventDefault(); setMode('register'); }}>Créer ma boutique</a></>
            : <>Déjà un compte? <a href="#" onClick={(e) => { e.preventDefault(); setMode('login'); }}>Se connecter</a></>}
        </p>
        <p className="hint">Démo locale (après <code>npm run seed</code>): demo@wassel.ma / demo1234 · livreur@wassel.ma / demo1234</p>
      </form>
    </div>
  );
}

export default function App() {
  const [user, setUser] = useState(getToken() ? getUser() : null);
  const [view, setView] = useState('accueil');
  const [data, setData] = useState({ products: [], orders: [], queue: [], settings: {}, stats: null, cash: null, livreurs: [], finance: null, handovers: [], ledger: [] });
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [printTicket, setPrintTicket] = useState(null);
  const [selected, setSelected] = useState(null);
  const [loading, setLoading] = useState(true);
  const [lang, setLang] = useState(getLang());
  useEffect(() => { saveLang(lang); }, [lang]);

  const memberships = user?.memberships || [];
  const companyMembership = memberships.find((m) => m.type === 'company');
  const isCompanyStaff = companyMembership && ['owner', 'dispatcher'].includes(companyMembership.role);
  const isCompanyCourier = companyMembership && companyMembership.role === 'livreur' && !user?.sellerId;
  const isSellerSide = user?.role === 'vendeur' || (user?.role === 'livreur' && !!user?.sellerId);

  useEffect(() => {
    if (user && !user.memberships) {
      api('/auth/me').then((d) => {
        const merged = { ...user, memberships: d.memberships || [], organization: d.organization };
        saveSession(getToken(), merged);
        setUser(merged);
      }).catch(() => {});
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id]);

  const reload = useCallback(async () => {
    if (!user) return;
    if (!isSellerSide) { setLoading(false); return; }
    try {
      const [products, orders, settings, stats, cash, finance, handovers, ledgerRes] = await Promise.all([
        api('/products'), api('/orders'), api('/settings'), api('/stats/summary'), api('/cash/today'),
        api('/finance/balances'), api('/finance/handovers'), api('/finance/ledger?limit=50'),
      ]);
      let queue = [], livreurs = [];
      if (user.role === 'vendeur') {
        [queue, livreurs] = await Promise.all([
          api('/orders/confirmation-queue').then((d) => d.queue),
          api('/auth/livreurs').then((d) => d.livreurs),
        ]);
      }
      setData({ products: products.products, orders: orders.orders, settings: settings.settings, stats, cash, queue, livreurs, finance, handovers: handovers.handovers, ledger: ledgerRes.entries });
      setError(''); setLoading(false);
    } catch (err) {
      if (/Connexion|Session/.test(err.message)) { clearSession(); setUser(null); }
      else { setError(err.message); setLoading(false); }
    }
  }, [user, isSellerSide]);

  useEffect(() => { reload(); }, [reload]);

  if (!user) return <Auth onLogin={setUser} />;
  const ctx = { user, data, reload, setError, setNotice, setPrintTicket, selected, setSelected, setView, lang };
  const nav = isCompanyCourier ? NAV_COURIER
    : isCompanyStaff && !isSellerSide ? NAV_COMPANY
    : isCompanyStaff ? [...NAV_VENDEUR, ...NAV_COMPANY.filter(([k]) => k !== 'partenaires')]
    : user.role === 'vendeur' ? NAV_VENDEUR : NAV_LIVREUR;
  const homeView = isCompanyCourier ? 'colis' : isCompanyStaff && !isSellerSide ? 'societe' : 'accueil';
  const currentView = nav.some(([k]) => k === view) ? view : homeView;

  return (
    <div className="app">
      <div className="topbar">
        <div className="logo">Wassel <span>COD</span></div>
        <div className="row">
          <span className="badge">{user.name} · {user.role}</span>
          <button className="btn" onClick={() => setLang(lang === 'ar' ? 'fr' : 'ar')}>
            {lang === 'ar' ? 'Français' : 'العربية'}
          </button>
          <button className="btn" onClick={() => { clearSession(); setUser(null); }}>{t(lang, 'logout')}</button>
        </div>
      </div>
      {loading && <div className="ok">{t(lang, 'loading')}</div>}
      {error && <div className="error">{error} <button className="btn" onClick={reload}>Réessayer</button></div>}
      {notice && <div className="ok">{notice}</div>}
      {currentView === 'accueil' && <Dashboard ctx={ctx} />}
      {currentView === 'confirmer' && <Confirmation ctx={ctx} />}
      {currentView === 'commandes' && (selected
        ? <OrderDetail ctx={ctx} order={data.orders.find((o) => o._id === selected) || selected} />
        : <Orders ctx={ctx} />)}
      {currentView === 'produits' && <Products ctx={ctx} />}
      {currentView === 'scanner' && <Scan ctx={ctx} />}
      {currentView === 'cash' && <Cash ctx={ctx} />}
      {currentView === 'finance' && <Finance ctx={ctx} />}
      {currentView === 'stats' && <Stats ctx={ctx} />}
      {currentView === 'reglages' && <SettingsView ctx={ctx} />}
      {currentView === 'partenaires' && <PartnershipsPage ctx={ctx} side={isSellerSide && user.role === 'vendeur' ? 'seller' : 'company'} />}
      {currentView === 'expeditions' && <SellerShipments ctx={ctx} />}
      {currentView === 'societe' && <CompanyDashboard ctx={ctx} />}
      {currentView === 'societe-expeditions' && <CompanyShipments ctx={ctx} />}
      {currentView === 'equipe' && <CompanyStaff ctx={ctx} />}
      {currentView === 'societe-finance' && <CompanyFinance ctx={ctx} />}
      {currentView === 'societe-reglages' && <CompanySettings ctx={ctx} />}
      {currentView === 'colis' && <CourierShipments ctx={ctx} />}
      <nav className="bottom-nav">
        {nav.map(([key, icon, labelKey]) => (
          <button key={key} className={currentView === key ? 'active' : ''} onClick={() => { setView(key); setSelected(null); setNotice(''); }}>
            {icon} {t(lang, labelKey)}{key === 'confirmer' && data.queue.length ? ` (${data.queue.length})` : ''}
          </button>
        ))}
      </nav>
      <PrintOverlay ticket={printTicket} onClose={() => setPrintTicket(null)} />
    </div>
  );
}

function Dashboard({ ctx }) {
  const { data, user, setView, lang } = ctx;
  const s = data.stats;
  const cash = data.cash;
  return (
    <div>
      <h1>{t(lang, 'hello')} {user.name} 👋</h1>
      {s && (s.alerts.toConfirmOver24h > 0 || s.alerts.stuckInDeliveryOver48h > 0 || s.alerts.returnsToReceive > 0) && (
        <div className="alert">
          ⚠ {s.alerts.toConfirmOver24h} à confirmer depuis +24h · {s.alerts.stuckInDeliveryOver48h} colis bloqués +48h · {s.alerts.returnsToReceive} retours à réceptionner
        </div>
      )}
      <div className="stats-grid">
        <div className="stat"><div className="v">{data.queue.length}</div><div className="l">{t(lang, 'to_confirm')}</div></div>
        <div className="stat"><div className="v">{data.orders.filter((o) => o.status === 'en_livraison').length}</div><div className="l">{t(lang, 'in_delivery')}</div></div>
        <div className="stat"><div className="v">{cash ? mad(cash.collected) : '—'}</div><div className="l">{t(lang, 'cash_today')}</div></div>
        <div className="stat"><div className="v">{cash ? mad(cash.toReturn) : '—'}</div><div className="l">{t(lang, 'to_return')}</div></div>
        {s && <div className="stat"><div className="v">{s.profit.deliveryRate}%</div><div className="l">{t(lang, 'delivery_rate')}</div></div>}
        {s && s.profit.netProfit !== undefined && <div className="stat"><div className="v">{mad(s.profit.netProfit)}</div><div className="l">{t(lang, 'net_profit')}</div></div>}
      </div>
      {data.finance && (
        <div className="stats-grid" style={{ marginTop: 10 }}>
          <div className="stat"><div className="v">{mad(data.finance.balances.sellerDue)}</div><div className="l">{t(lang, 'seller_due')}</div></div>
          <div className="stat"><div className="v">{mad(data.finance.balances.outstanding)}</div><div className="l">{t(lang, 'outstanding')}</div></div>
          <div className="stat"><div className="v">{mad(data.finance.balances.discrepancies)}</div><div className="l">{t(lang, 'discrepancies')}</div></div>
          {s && s.dashboard && <div className="stat"><div className="v">{s.dashboard.totalOrders}</div><div className="l">{t(lang, 'orders')}</div></div>}
        </div>
      )}
      {s && s.lowStock.length > 0 && (
        <div className="alert">Stock faible: {s.lowStock.map((p) => `${p.name} (${p.available})`).join(' · ')}</div>
      )}
      <h2>{t(lang, 'quick_actions')}</h2>
      <div className="row">
        {user.role === 'vendeur' && <button className="btn primary big" onClick={() => setView('confirmer')}>📞 Confirmer ({data.queue.length})</button>}
        <button className="btn big" onClick={() => setView('scanner')}>📷 {t(lang, 'scan_ticket')}</button>
        <button className="btn big" onClick={() => setView('commandes')}>📦 {user.role === 'livreur' ? 'Mes livraisons' : 'Commandes'}</button>
        <button className="btn big" onClick={() => setView('cash')}>💵 {t(lang, 'cash_day')}</button>
      </div>
      <h2>{t(lang, 'last_orders')}</h2>
      {data.orders.slice(0, 5).map((o) => <OrderCard key={o._id} ctx={ctx} order={o} />)}
      {!data.orders.length && <p className="hint">Aucune commande. Crée un produit puis une commande, ou lance le seed démo.</p>}
    </div>
  );
}

function OrderCard({ ctx, order }) {
  return (
    <div className="card order-card" onClick={() => { ctx.setSelected(order._id); ctx.setView('commandes'); }}>
      <div className="spread">
        <strong>{order.number}</strong>
        <span className={`badge ${order.status}`}>{STATUS[order.status]}</span>
      </div>
      <div>{order.client.name} · {order.client.city} · {order.client.phone}</div>
      <div className="muted">
        {order.items.map((i) => `${i.name} x${i.qty}`).join(', ')} · <strong>{mad(order.total)}</strong>
        {' '}· {SOURCES[order.source] || order.source} · il y a {ageLabel(order.createdAt)}
        {order.risk && order.risk.level !== 'faible' && <> · <span className={`risk ${order.risk.level}`}>Risque {order.risk.level}</span></>}
      </div>
    </div>
  );
}

function Confirmation({ ctx }) {
  const { data, reload, setError, setNotice } = ctx;
  const [scriptFor, setScriptFor] = useState(null);
  async function act(order, fn, msg) {
    try { await fn(); setNotice(msg); await reload(); }
    catch (e) { setError(e.message); }
  }
  return (
    <div>
      <h1>📞 File de confirmation</h1>
      <p className="hint">Appelle vite, confirme en darija, n'expédie jamais sans un OUI clair. Après 4 appels sans réponse: Injoignable.</p>
      {!data.queue.length && <div className="ok">✅ Rien à confirmer. Beau travail!</div>}
      {data.queue.map((o) => (
        <div className="card" key={o._id}>
          <div className="spread">
            <strong>{o.number}</strong>
            <span className={`badge ${o.status}`}>{STATUS[o.status]}</span>
          </div>
          <div>{o.client.name} · {o.client.city} · {o.client.phone}</div>
          <div className="muted">
            {o.items.map((i) => `${i.name} x${i.qty}`).join(', ')} · <strong>{mad(o.total)}</strong>
            {' '}· attente {ageLabel(o.createdAt)}{o.waitingAlert ? ' ⚠ +24h' : ''}
            {' '}· appels: {o.attempts}
            {o.nextRelanceAt ? ` · relance ${new Date(o.nextRelanceAt).toLocaleString('fr-MA')}` : ''}
          </div>
          {o.risk && o.risk.reasons.length > 0 && (
            <div className={`risk ${o.risk.level}`}>Risque {o.risk.level} ({o.risk.score}/100): {o.risk.reasons.join(' · ')}</div>
          )}
          <div className="row" style={{ marginTop: 8 }}>
            <a className="btn primary" href={`tel:${o.client.phone}`}>📞 Appeler</a>
            <a className="btn" target="_blank" rel="noreferrer"
               href={waLink(o.client.phone, whatsappTemplate(o, data.settings))}>WhatsApp</a>
            <button className="btn" onClick={() => setScriptFor(scriptFor === o._id ? null : o._id)}>Script darija</button>
            <button className="btn warn" onClick={() => act(o,
              () => api(`/orders/${o._id}/call-attempt`, { method: 'POST', body: {} }),
              'Appel noté, relance programmée.')}>Pas de réponse</button>
            <button className="btn primary" onClick={() => act(o,
              () => api(`/orders/${o._id}/status`, { method: 'POST', body: { status: 'confirmee' } }),
              'Commande confirmée, stock réservé ✅')}>✅ Confirmée</button>
            {o.status !== 'injoignable' && (
              <button className="btn" onClick={() => act(o,
                () => api(`/orders/${o._id}/status`, { method: 'POST', body: { status: 'injoignable' } }),
                'Marquée injoignable.')}>Injoignable</button>
            )}
            <button className="btn danger" onClick={() => act(o,
              () => api(`/orders/${o._id}/status`, { method: 'POST', body: { status: 'annulee' } }),
              'Commande annulée.')}>Annuler</button>
          </div>
          {scriptFor === o._id && (
            <div className="script">
              <strong>Script d'appel (darija)</strong>
              {darijaScript(o, data.settings).map((line, i) => <div key={i}>{line}</div>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Orders({ ctx }) {
  const { data, user, reload, setError, setNotice } = ctx;
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({
    name: '', phone: '', phone2: '', city: '', address: '', landmark: '',
    source: 'whatsapp', deliveryFee: '', carrier: '', awb: '',
    providerName: '', providerService: '', shipmentRef: '', trackingRef: '', providerFee: '',
  });
  const [lines, setLines] = useState([{ productId: '', qty: 1 }]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const orders = data.orders.filter((o) =>
    (!filter || o.status === filter) &&
    (!q || JSON.stringify(o).toLowerCase().includes(q.toLowerCase())));

  async function create(e) {
    e.preventDefault();
    try {
      const items = lines.filter((l) => l.productId).map((l) => ({ productId: l.productId, qty: Number(l.qty) || 1 }));
      const result = await api('/orders', {
        method: 'POST',
        body: {
          client: { name: form.name, phone: form.phone, phone2: form.phone2, city: form.city, address: form.address, landmark: form.landmark },
          source: form.source, carrier: form.carrier, awb: form.awb,
          providerName: form.providerName || form.carrier, providerService: form.providerService,
          shipmentRef: form.shipmentRef, trackingRef: form.trackingRef || form.awb,
          providerFee: form.providerFee === '' ? null : Number(form.providerFee),
          deliveryFee: form.deliveryFee === '' ? null : Number(form.deliveryFee),
          items,
        },
      });
      setNotice(`Commande ${result.order.number} créée (${mad(result.order.total)}).` +
        (result.warnings.length ? ` ⚠ ${result.warnings.join(' · ')}` : ''));
      setShowForm(false);
      await reload();
    } catch (err) { setError(err.message); }
  }

  return (
    <div>
      <div className="spread">
        <h1>{user.role === 'livreur' ? '🚚 Mes livraisons' : '📦 Commandes'}</h1>
        {user.role === 'vendeur' && (
          <button className="btn primary" onClick={() => setShowForm(!showForm)}>+ Nouvelle commande</button>
        )}
      </div>
      {showForm && (
        <form className="card" onSubmit={create}>
          <div className="form-grid">
            <div><label>Nom client *</label><input value={form.name} onChange={set('name')} required /></div>
            <div><label>Téléphone * (06/07)</label><input value={form.phone} onChange={set('phone')} required placeholder="0612345678" /></div>
            <div><label>2e téléphone</label><input value={form.phone2} onChange={set('phone2')} /></div>
            <div><label>Ville *</label>
              <input value={form.city} onChange={set('city')} required placeholder="Nador" list="moroccan-cities" />
              <datalist id="moroccan-cities">{MOROCCAN_CITIES.map((c) => <option key={c} value={c} />)}</datalist>
            </div>
            <div><label>Adresse</label><input value={form.address} onChange={set('address')} placeholder="Quartier, rue…" /></div>
            <div><label>Repère (landmark)</label><input value={form.landmark} onChange={set('landmark')} placeholder="Près du marché" /></div>
            <div><label>Source</label>
              <select value={form.source} onChange={set('source')}>
                {Object.entries(SOURCES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select></div>
            <div><label>Frais livraison (vide = tarif ville)</label><input type="number" value={form.deliveryFee} onChange={set('deliveryFee')} /></div>
            <div><label>Transporteur</label>
              <select value={form.carrier} onChange={set('carrier')}>
                <option value="">—</option>
                {(data.settings.carriers || []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select></div>
            <div><label>Suivi AWB</label><input value={form.awb} onChange={set('awb')} /></div>
            <div><label>Prestataire externe (optionnel)</label>
              <select value={form.providerName} onChange={set('providerName')}>
                <option value="">— Livreur propre —</option>
                {(data.settings.providers || []).map((pr) => <option key={pr.name} value={pr.name}>{pr.name}</option>)}
                {(data.settings.carriers || []).map((c) => <option key={c} value={c}>{c}</option>)}
              </select></div>
            <div><label>Service prestataire</label><input value={form.providerService} onChange={set('providerService')} placeholder="Standard / Express" /></div>
            <div><label>Référence envoi</label><input value={form.shipmentRef} onChange={set('shipmentRef')} /></div>
            <div><label>Référence suivi</label><input value={form.trackingRef} onChange={set('trackingRef')} /></div>
            <div><label>Frais prestataire MAD</label><input type="number" value={form.providerFee} onChange={set('providerFee')} /></div>
          </div>
          <p className="hint">Prestataire externe = enregistrement seulement. Aucune API transporteur n'est connectée; tu saisis ce que la société rapporte.</p>
          <label>Produits (ou scanne le code PRD dans Scanner)</label>
          {lines.map((line, i) => (
            <div className="row" key={i}>
              <select style={{ flex: 3 }} value={line.productId}
                onChange={(e) => setLines(lines.map((l, j) => j === i ? { ...l, productId: e.target.value } : l))}>
                <option value="">Choisir un produit…</option>
                {data.products.map((p) => (
                  <option key={p._id} value={p._id}>{p.barcode} · {p.name} {p.variant} · {mad(p.price)} (dispo {p.available})</option>
                ))}
              </select>
              <input style={{ flex: 1 }} type="number" min="1" value={line.qty}
                onChange={(e) => setLines(lines.map((l, j) => j === i ? { ...l, qty: e.target.value } : l))} />
            </div>
          ))}
          <div className="row">
            <button type="button" className="btn" onClick={() => setLines([...lines, { productId: '', qty: 1 }])}>+ Produit</button>
            <button className="btn primary big">Créer la commande</button>
          </div>
        </form>
      )}
      <div className="row">
        <select style={{ flex: 1 }} value={filter} onChange={(e) => setFilter(e.target.value)}>
          <option value="">Tous les statuts</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <input style={{ flex: 2 }} placeholder="Chercher: numéro, téléphone, ville, AWB…" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {orders.map((o) => <OrderCard key={o._id} ctx={ctx} order={o} />)}
      {!orders.length && <p className="hint">Aucune commande ici.</p>}
    </div>
  );
}

function OrderDetail({ ctx, order }) {
  const { data, user, reload, setError, setNotice, setSelected, setPrintTicket } = ctx;
  const [cash, setCash] = useState(order.total);
  const [reason, setReason] = useState('fausse_commande');
  const [reschedule, setReschedule] = useState('');
  const [history, setHistory] = useState(null);
  useEffect(() => { setCash(order.total); }, [order._id, order.total]);
  useEffect(() => {
    api(`/orders/client-history/${order.client.phone}`).then((d) => setHistory(d.history)).catch(() => {});
  }, [order.client.phone]);

  async function act(fn, msg) {
    try { await fn(); setNotice(msg); await reload(); }
    catch (e) { setError(e.message); }
  }
  const nexts = (NEXT[order.status] || []).filter((s) =>
    user.role === 'vendeur' || ['en_livraison', 'livree', 'refusee'].includes(s));

  return (
    <div>
      <button className="btn" onClick={() => setSelected(null)}>← Retour</button>
      <div className="card">
        <div className="spread">
          <h1 style={{ margin: 0 }}>{order.number}</h1>
          <span className={`badge ${order.status}`}>{STATUS[order.status]}</span>
        </div>
        <p>
          <strong>{order.client.name}</strong> · {order.client.phone}
          {order.client.phone2 ? ` / ${order.client.phone2}` : ''}<br />
          {order.client.city} — {order.client.address}
          {order.client.landmark ? ` (repère: ${order.client.landmark})` : ''}<br />
          Source: {SOURCES[order.source] || order.source}
          {order.carrier ? ` · Transporteur: ${order.carrier}` : ''}
          {order.awb ? ` · AWB: ${order.awb}` : ''}
          {order.providerName ? <><br />Prestataire: {order.providerName}
            {order.providerService ? ` (${order.providerService})` : ''}
            {order.shipmentRef ? ` · envoi ${order.shipmentRef}` : ''}
            {order.trackingRef ? ` · suivi ${order.trackingRef}` : ''}
            {order.providerFee != null ? ` · frais ${mad(order.providerFee)}` : ''}
            {order.providerStatus ? ` · statut rapporté: ${order.providerStatus}` : ''}
            {order.providerReportedCash != null ? ` · cash rapporté: ${mad(order.providerReportedCash)}` : ''}
          </> : ''}
        </p>
        {order.items.map((i, idx) => (
          <div className="spread" key={idx}><span>{i.name} {i.variant} x{i.qty}</span><span>{mad(i.unitPrice * i.qty)}</span></div>
        ))}
        <div className="spread"><span>Livraison</span><span>{mad(order.deliveryFee)}</span></div>
        <div className="spread"><strong>Total à collecter</strong><strong>{mad(order.total)}</strong></div>
        {order.cashReceived != null && <div className="ok">Cash reçu: {mad(order.cashReceived)} · commission {mad(order.commission)}</div>}
        {order.risk && order.risk.reasons.length > 0 && (
          <div className={`risk ${order.risk.level}`}>Risque {order.risk.level} ({order.risk.score}/100): {order.risk.reasons.join(' · ')}</div>
        )}
        {history && (
          <p className="hint">Historique privé de ce numéro chez vous: {history.delivered} livrée(s), {history.refused} refus, {history.active} active(s).</p>
        )}
        <div className="row">
          <a className="btn" href={`tel:${order.client.phone}`}>📞 Appeler</a>
          <a className="btn" target="_blank" rel="noreferrer"
             href={waLink(order.client.phone, whatsappTemplate(order, data.settings))}>WhatsApp</a>
          <button className="btn" onClick={() => setPrintTicket(<OrderTicket order={order} settings={data.settings} />)}>
            🖨 Ticket colis
          </button>
        </div>
        <div style={{ textAlign: 'center', marginTop: 10 }}><Barcode value={order.number} height={52} /></div>
      </div>

      <div className="card">
        <h2>Actions</h2>
        {nexts.includes('livree') && (
          <div className="row">
            <input style={{ flex: 1 }} type="number" value={cash} onChange={(e) => setCash(e.target.value)} aria-label="Cash reçu" />
            <button className="btn primary big" onClick={() => act(
              () => api(`/orders/${order._id}/status`, { method: 'POST', body: { status: 'livree', cashReceived: Number(cash) } }),
              'Livrée, cash enregistré ✅')}>✅ Livrée — cash reçu</button>
          </div>
        )}
        {nexts.includes('refusee') && (
          <div className="row">
            <select style={{ flex: 1 }} value={reason} onChange={(e) => setReason(e.target.value)}>
              {Object.entries(REFUSALS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className="btn danger big" onClick={() => act(
              () => api(`/orders/${order._id}/status`, { method: 'POST', body: { status: 'refusee', refusalReason: reason } }),
              'Refusée, retour à réceptionner.')}>❌ Refusée</button>
          </div>
        )}
        <div className="row">
          {nexts.filter((s) => !['livree', 'refusee'].includes(s)).map((s) => (
            <button key={s} className={`btn big ${s === 'annulee' ? 'danger' : 'primary'}`}
              onClick={() => act(
                () => api(`/orders/${order._id}/status`, { method: 'POST', body: { status: s } }),
                `Statut: ${STATUS[s]}`)}>
              → {STATUS[s]}
            </button>
          ))}
        </div>
        {order.status === 'en_livraison' && (
          <div className="row" style={{ marginTop: 8 }}>
            <input style={{ flex: 1 }} type="date" value={reschedule} onChange={(e) => setReschedule(e.target.value)} />
            <button className="btn warn" onClick={() => act(
              () => api(`/orders/${order._id}/delivery-attempt`, { method: 'POST', body: { rescheduleDate: reschedule || null } }),
              'Tentative notée, livraison reportée.')}>
              Client absent — reporter (tentatives: {order.deliveryAttempts})
            </button>
          </div>
        )}
        {user.role === 'vendeur' && (
          <AssignPanel key={order._id} ctx={ctx} order={order} />
        )}
      </div>

      <div className="card">
        <h2>Historique du ticket</h2>
        <div className="events">
          {(order.events || []).map((e, i) => (
            <div key={i}><strong>{e.label}</strong><br />
              <span className="muted">{new Date(e.at).toLocaleString('fr-MA')}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}

function AssignPanel({ ctx, order }) {
  const { data, reload, setError, setNotice } = ctx;
  const [livreurId, setLivreurId] = useState(order.livreurId || '');
  const [carrier, setCarrier] = useState(order.carrier || '');
  const [awb, setAwb] = useState(order.awb || '');
  const [providerStatus, setProviderStatus] = useState(order.providerStatus || '');
  const [providerReportedCash, setProviderReportedCash] = useState(
    order.providerReportedCash == null ? '' : order.providerReportedCash);
  const terminal = ['livree', 'retour_recue', 'annulee'].includes(order.status);
  async function save() {
    try {
      const body = terminal
        ? { providerStatus, providerReportedCash: providerReportedCash === '' ? null : Number(providerReportedCash) }
        : {
            livreurId: livreurId || null, carrier, awb,
            providerName: carrier, trackingRef: awb, providerStatus,
            providerReportedCash: providerReportedCash === '' ? null : Number(providerReportedCash),
          };
      const r = await api(`/orders/${order._id}`, { method: 'PATCH', body });
      setNotice(r.providerDiscrepancy
        ? `Enregistré. ⚠ Écart prestataire: ${r.providerDiscrepancy} MAD (dû attendu ${r.providerExpectedDue} MAD).`
        : 'Assignation / prestataire enregistré.');
      await reload();
    } catch (e) { setError(e.message); }
  }
  return (
    <div style={{ marginTop: 12 }}>
      <label>Livreur / transporteur / AWB</label>
      <div className="row">
        <select style={{ flex: 1 }} value={livreurId} onChange={(e) => setLivreurId(e.target.value)}>
          <option value="">Livreur: non assigné</option>
          {data.livreurs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
        <select style={{ flex: 1 }} value={carrier} onChange={(e) => setCarrier(e.target.value)}>
          <option value="">Transporteur…</option>
          {(data.settings.carriers || []).map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <input style={{ flex: 1 }} placeholder="AWB / suivi" value={awb} onChange={(e) => setAwb(e.target.value)} />
      </div>
      <div className="row" style={{ marginTop: 8 }}>
        <input style={{ flex: 1 }} placeholder="Statut rapporté par le prestataire" value={providerStatus}
          onChange={(e) => setProviderStatus(e.target.value)} />
        <input style={{ flex: 1 }} type="number" placeholder="Cash rapporté par le prestataire (MAD)"
          value={providerReportedCash} onChange={(e) => setProviderReportedCash(e.target.value)} />
        <button className="btn" onClick={save}>Enregistrer</button>
      </div>
      <p className="hint">Enregistrement seulement: aucune API transporteur connectée. Un écart avec le dû vendeur crée une écriture d'écart dans Finance.</p>
    </div>
  );
}

function Products({ ctx }) {
  const { data, reload, setError, setNotice, setPrintTicket } = ctx;
  const [form, setForm] = useState({ name: '', variant: '', price: '', costPrice: '', stock: '', ean: '', photoUrl: '' });
  const [editing, setEditing] = useState(null);
  const [historyFor, setHistoryFor] = useState(null);
  const [movements, setMovements] = useState([]);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  async function create(e) {
    e.preventDefault();
    try {
      const body = { ...form, price: Number(form.price), costPrice: Number(form.costPrice) || 0, stock: Number(form.stock) || 0 };
      const d = editing
        ? await api(`/products/${editing}`, { method: 'PATCH', body })
        : await api('/products', { method: 'POST', body });
      setNotice(editing ? `Produit ${d.product.barcode} modifié.` : `Produit ${d.product.barcode} créé.`);
      setEditing(null);
      setForm({ name: '', variant: '', price: '', costPrice: '', stock: '', ean: '', photoUrl: '' });
      await reload();
    } catch (err) { setError(err.message); }
  }
  function edit(p) {
    setEditing(p._id);
    setForm({ name: p.name, variant: p.variant || '', price: p.price, costPrice: p.costPrice || 0, stock: p.stock, ean: p.ean || '', photoUrl: p.photoUrl || '' });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function remove(p) {
    if (!window.confirm(`Supprimer ${p.name} (${p.barcode})?`)) return;
    try { await api(`/products/${p._id}`, { method: 'DELETE' }); setNotice('Produit supprimé.'); await reload(); }
    catch (e) { setError(e.message); }
  }
  async function showHistory(p) {
    try {
      const d = await api(`/products/${p._id}/history`);
      setMovements(d.movements); setHistoryFor(historyFor === p._id ? null : p._id);
    } catch (e) { setError(e.message); }
  }
  async function stock(p, delta) {
    try { await api(`/products/${p._id}/stock`, { method: 'POST', body: { delta } }); await reload(); }
    catch (e) { setError(e.message); }
  }
  return (
    <div>
      <h1>🏷 Produits & codes-barres</h1>
      <form className="card" onSubmit={create}>
        <div className="form-grid">
          <div><label>Nom *</label><input value={form.name} onChange={set('name')} required /></div>
          <div><label>Variante (taille/couleur)</label><input value={form.variant} onChange={set('variant')} /></div>
          <div><label>Prix MAD *</label><input type="number" value={form.price} onChange={set('price')} required /></div>
          <div><label>Coût produit MAD (profit)</label><input type="number" value={form.costPrice} onChange={set('costPrice')} /></div>
          <div><label>Stock départ</label><input type="number" value={form.stock} onChange={set('stock')} /></div>
          <div><label>EAN usine (optionnel)</label><input value={form.ean} onChange={set('ean')} /></div>
          <div><label>Photo URL (optionnel)</label><input value={form.photoUrl} onChange={set('photoUrl')} placeholder="https://…" /></div>
        </div>
        <button className="btn primary big">{editing ? 'Enregistrer les modifications' : 'Créer + générer le code-barres PRD'}</button>
        {editing && <button type="button" className="btn" onClick={() => { setEditing(null); setForm({ name: '', variant: '', price: '', costPrice: '', stock: '', ean: '', photoUrl: '' }); }}>Annuler</button>}
      </form>
      <div className="grid">
        {data.products.map((p) => (
          <div className="card" key={p._id} style={{ margin: 0 }}>
            <div className="spread"><strong>{p.name}</strong>{p.lowStock && <span className="badge refusee">Stock faible</span>}</div>
            <div className="muted">{p.variant} · {p.barcode}</div>
            {p.photoUrl && <img src={p.photoUrl} alt={p.name} style={{ width: '100%', maxHeight: 140, objectFit: 'cover', borderRadius: 10 }} /> }
            <div style={{ textAlign: 'center' }}><Barcode value={p.barcode} height={44} /></div>
            <div>Prix {mad(p.price)} · coût {mad(p.costPrice)}</div>
            <div>Stock {p.stock} · réservé {p.reserved} · <strong>disponible {p.available}</strong></div>
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn" onClick={() => stock(p, 1)}>+1</button>
              <button className="btn" onClick={() => stock(p, 10)}>+10</button>
              <button className="btn" onClick={() => stock(p, -1)}>−1</button>
              <button className="btn" onClick={() => setPrintTicket(<ProductTicket product={p} />)}>🖨 Étiquette</button>
              <button className="btn" onClick={() => showHistory(p)}>Historique stock</button>
              <button className="btn" onClick={() => edit(p)}>✏ Modifier</button>
              <button className="btn danger" onClick={() => remove(p)}>Supprimer</button>
            </div>
            {historyFor === p._id && (
              <div className="events">
                {movements.map((m) => (
                  <div key={m._id}><strong>{m.type}</strong> {m.stockDelta ? `stock ${m.stockDelta > 0 ? '+' : ''}${m.stockDelta}` : ''}
                    {m.reservedDelta ? ` · réservé ${m.reservedDelta > 0 ? '+' : ''}${m.reservedDelta}` : ''}
                    {m.orderNumber ? ` · ${m.orderNumber}` : ''}<br />
                    <span className="muted">{new Date(m.createdAt).toLocaleString('fr-MA')} · stock après: {m.stockAfter} · {m.note}</span></div>
                ))}
                {!movements.length && <p className="hint">Aucun mouvement enregistré.</p>}
              </div>
            )}
          </div>
        ))}
      </div>
      {!data.products.length && <p className="hint">Aucun produit. Crée le premier ci-dessus.</p>}
    </div>
  );
}

function Scan({ ctx }) {
  const { reload, setError, setNotice, setSelected, setView, user } = ctx;
  const [code, setCode] = useState('');
  const [result, setResult] = useState(null);
  const [cameraOn, setCameraOn] = useState(false);
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const timerRef = useRef(null);

  const lookup = useCallback(async (raw) => {
    const c = String(raw || '').trim().toUpperCase();
    if (!c) return;
    try {
      const d = await api(`/scan/${encodeURIComponent(c)}`);
      setResult(d); setError('');
    } catch (e) { setResult(null); setError(e.message); }
  }, [setError]);

  function stopCamera() {
    if (timerRef.current) clearInterval(timerRef.current);
    if (streamRef.current) streamRef.current.getTracks().forEach((t) => t.stop());
    streamRef.current = null; setCameraOn(false);
  }
  useEffect(() => stopCamera, []);

  async function startCamera() {
    try {
      if (!('BarcodeDetector' in window)) {
        setError('Caméra code-barres non supportée par ce navigateur: tape le code ou utilise un scanner USB.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      streamRef.current = stream;
      setCameraOn(true);
      requestAnimationFrame(async () => {
        if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
        let detector;
        try {
          detector = new window.BarcodeDetector({ formats: ['code_128', 'ean_13', 'qr_code'] });
        } catch {
          stopCamera();
          setError('Caméra code-barres non supportée ici: tape le code ou utilise un scanner USB.');
          return;
        }
        let detecting = false;
        timerRef.current = setInterval(async () => {
          if (detecting || !videoRef.current) return;
          detecting = true;
          try {
            const codes = await detector.detect(videoRef.current);
            if (codes.length) { stopCamera(); setCode(codes[0].rawValue); lookup(codes[0].rawValue); }
          } catch { /* keep scanning */ } finally { detecting = false; }
        }, 400);
      });
    } catch {
      setError('Caméra refusée ou indisponible: tape le code manuellement.');
    }
  }

  async function stock(delta) {
    try {
      await api(`/products/${result.product._id}/stock`, { method: 'POST', body: { delta } });
      setNotice(`Stock mis à jour (${delta > 0 ? '+' : ''}${delta}).`);
      await reload(); lookup(result.product.barcode);
    } catch (e) { setError(e.message); }
  }

  return (
    <div>
      <h1>📷 Scanner un ticket</h1>
      <p className="hint">PRD-… = produit · WSL-… = commande. Caméra si le navigateur le permet, code tapé ou scanner USB toujours possibles.</p>
      <div className="card">
        <div className="row">
          <input style={{ flex: 3 }} placeholder="PRD-000001 ou WSL-2026-000001" value={code}
            onChange={(e) => setCode(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && lookup(code)} />
          <button className="btn primary big" onClick={() => lookup(code)}>Chercher</button>
          {!cameraOn
            ? <button className="btn big" onClick={startCamera}>📷 Caméra</button>
            : <button className="btn warn big" onClick={stopCamera}>Arrêter</button>}
        </div>
        {cameraOn && <video ref={videoRef} className="scan" playsInline muted />}
      </div>
      {result && result.type === 'product' && (
        <div className="card">
          <div className="spread"><strong>{result.product.name}</strong><span className="badge">{result.product.barcode}</span></div>
          <div className="muted">{result.product.variant} · {mad(result.product.price)}</div>
          <div>Stock {result.product.stock} · réservé {result.product.reserved} · <strong>disponible {result.product.available}</strong></div>
          <div style={{ textAlign: 'center' }}><Barcode value={result.product.barcode} /></div>
          {user.role === 'vendeur' && (
            <div className="row">
              <button className="btn primary" onClick={() => stock(1)}>Stock +1</button>
              <button className="btn" onClick={() => stock(10)}>+10</button>
              <button className="btn" onClick={() => stock(-1)}>−1</button>
            </div>
          )}
        </div>
      )}
      {result && result.type === 'order' && (
        <div className="card">
          <div className="spread"><strong>{result.order.number}</strong>
            <span className={`badge ${result.order.status}`}>{STATUS[result.order.status]}</span></div>
          <div>{result.order.client.name} · {result.order.client.city} · <strong>{mad(result.order.total)}</strong></div>
          <button className="btn primary big" style={{ marginTop: 8 }}
            onClick={() => { setSelected(result.order._id); setView('commandes'); }}>
            Ouvrir la commande (actions selon le statut)
          </button>
        </div>
      )}
    </div>
  );
}

function Cash({ ctx }) {
  const { data, user, reload, setError, setNotice } = ctx;
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [report, setReport] = useState(data.cash);
  useEffect(() => { setReport(data.cash); }, [data.cash]);
  async function load(d) {
    try { setReport(await api(`/cash/today?date=${d}`)); } catch (e) { setError(e.message); }
  }
  async function confirm() {
    try {
      await api('/cash/confirm', { method: 'POST', body: { date } });
      setNotice('Cash confirmé par le vendeur ✅'); await load(date); await reload();
    } catch (e) { setError(e.message); }
  }
  if (!report) return <p>Chargement…</p>;
  const shareText = `Rapport cash Wassel COD ${report.date}\nLivrées: ${report.deliveredCount}\n` +
    `Collecté: ${report.collected} MAD\nCommission livreur: ${report.commission} MAD\n` +
    `À remettre au vendeur: ${report.toReturn} MAD\nRefusées/retours: ${report.returnsToBringBack}`;
  return (
    <div>
      <h1>💵 Cash de fin de journée</h1>
      <div className="row">
        <input style={{ flex: 1 }} type="date" value={date}
          onChange={(e) => { setDate(e.target.value); load(e.target.value); }} />
      </div>
      <div className="stats-grid">
        <div className="stat"><div className="v">{report.deliveredCount}</div><div className="l">Livrées</div></div>
        <div className="stat"><div className="v">{mad(report.collected)}</div><div className="l">Cash collecté</div></div>
        <div className="stat"><div className="v">{mad(report.commission)}</div><div className="l">Commission livreur</div></div>
        <div className="stat"><div className="v">{mad(report.toReturn)}</div><div className="l">{t(lang, 'to_return')}</div></div>
        <div className="stat"><div className="v">{report.returnsToBringBack}</div><div className="l">Retours à rapporter</div></div>
      </div>
      <p className="hint">Formule: à remettre = collecté − commission. Exemple recette: 418 − 40 = 378 MAD.</p>
      {report.confirmation
        ? <div className="ok">✅ Cash confirmé le {new Date(report.confirmation.confirmedAt).toLocaleString('fr-MA')}</div>
        : user.role === 'vendeur' && <button className="btn primary big" onClick={confirm}>Confirmer le cash reçu</button>}
      <div className="row" style={{ marginTop: 10 }}>
        <a className="btn" target="_blank" rel="noreferrer"
           href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}>Partager le rapport sur WhatsApp</a>
      </div>
      <h2>Commandes livrées ce jour</h2>
      {(report.orders || []).map((o) => (
        <div className="card" key={o._id}>
          <div className="spread"><strong>{o.number}</strong><span>{mad(o.cashReceived)}</span></div>
          <div className="muted">{o.client.name} · {o.client.city} · commission {mad(o.commission)}</div>
        </div>
      ))}
      {!(report.orders || []).length && <p className="hint">Aucune livraison ce jour.</p>}
    </div>
  );
}

function Stats({ ctx }) {
  const s = ctx.data.stats;
  if (!s) return <p>Chargement…</p>;
  const p = s.profit;
  return (
    <div>
      <h1>📊 Statistiques & profit réel</h1>
      <div className="stats-grid">
        {p.netProfit !== undefined && <div className="stat"><div className="v">{mad(p.netProfit)}</div><div className="l">{t(lang, 'net_profit')}</div></div>}
        <div className="stat"><div className="v">{mad(p.collected)}</div><div className="l">Encaissé</div></div>
        <div className="stat"><div className="v">{p.deliveryRate}%</div><div className="l">{t(lang, 'delivery_rate')}</div></div>
        <div className="stat"><div className="v">{p.refusalRate}%</div><div className="l">Taux de refus</div></div>
        <div className="stat"><div className="v">{mad(p.costPerCollectedOrder)}</div><div className="l">Coût par commande encaissée</div></div>
      </div>
      {p.netProfit !== undefined && (
      <div className="card">
        <h2>Détail du profit</h2>
        <div className="spread"><span>Encaissé</span><span>{mad(p.collected)}</span></div>
        <div className="spread"><span>− Coût produits livrés</span><span>{mad(p.productCost)}</span></div>
        <div className="spread"><span>− Publicité ({p.ordersCount} commandes)</span><span>{mad(p.adCost)}</span></div>
        <div className="spread"><span>− Frais de retour ({p.refusedCount})</span><span>{mad(p.returnFees)}</span></div>
        <div className="spread"><span>− Commission COD / transporteur</span><span>{mad(p.codFees)}</span></div>
        <div className="spread"><span>− Commission livreur</span><span>{mad(p.commission)}</span></div>
        <div className="spread"><strong>= Profit net</strong><strong>{mad(p.netProfit)}</strong></div>
      </div>
      )}
      {s.cashByDay && (
        <div className="card">
          <h2>Cash encaissé — 7 derniers jours</h2>
          {s.cashByDay.map((d) => (
            <div className="spread" key={d.date}><span>{d.date}</span><span>{d.delivered} livrée(s) · {mad(d.collected)}</span></div>
          ))}
        </div>
      )}
      <div className="card">
        <h2>Par statut</h2>
        {Object.entries(s.byStatus).map(([k, v]) => (
          <div className="spread" key={k}><span className={`badge ${k}`}>{STATUS[k] || k}</span><span>{v}</span></div>
        ))}
        <h2>Par source</h2>
        {Object.entries(s.bySource).map(([k, v]) => (
          <div className="spread" key={k}><span>{SOURCES[k] || k}</span><span>{v}</span></div>
        ))}
        <h2>Meilleurs produits (livrés)</h2>
        {s.bestProducts.map((b) => (
          <div className="spread" key={b.name}><span>{b.name}</span><span>x{b.qty}</span></div>
        ))}
        {!s.bestProducts.length && <p className="hint">Pas encore de livraison.</p>}
      </div>
    </div>
  );
}


const LEDGER_LABELS = {
  cod_expected: 'COD attendu', cash_collected: 'Cash collecté', delivery_fee: 'Frais livraison',
  commission: 'Commission', seller_due: 'Dû au vendeur', cash_handover: 'Remise rapportée',
  settlement_recorded: 'Règlement enregistré', correction: 'Correction', discrepancy: 'Écart',
};

function Finance({ ctx }) {
  const { data, user, reload, setError, setNotice } = ctx;
  const [handover, setHandover] = useState({ livreurId: '', amount: '', note: '' });
  const [confirmAmounts, setConfirmAmounts] = useState({});
  const [correction, setCorrection] = useState({ amount: '', reason: '' });
  const [settlement, setSettlement] = useState({ amount: '', providerName: '', note: '' });
  const finance = data.finance;
  if (!finance) return <p>Chargement…</p>;
  const b = finance.balances;

  async function act(fn, msg) {
    try { const r = await fn(); setNotice(typeof msg === 'function' ? msg(r) : msg); await reload(); }
    catch (e) { setError(e.message); }
  }

  return (
    <div>
      <h1>🧾 Finance — registre & réconciliation</h1>
      <p className="hint">
        Wassel <strong>enregistre et réconcilie</strong> l'argent: il ne détient aucun fonds,
        n'a pas de portefeuille et ne transfère rien. Chaque écriture est définitive;
        une erreur se corrige par une nouvelle écriture de correction.
      </p>
      <div className="stats-grid">
        <div className="stat"><div className="v">{mad(b.expected)}</div><div className="l">COD attendu</div></div>
        <div className="stat"><div className="v">{mad(b.collected)}</div><div className="l">Cash collecté</div></div>
        <div className="stat"><div className="v">{mad(b.commissions)}</div><div className="l">Commissions</div></div>
        <div className="stat"><div className="v">{mad(b.sellerDue)}</div><div className="l">Dû au vendeur</div></div>
        <div className="stat"><div className="v">{mad(b.reported)}</div><div className="l">Remises rapportées</div></div>
        <div className="stat"><div className="v">{mad(b.confirmedHandovers)}</div><div className="l">Remises confirmées</div></div>
        <div className="stat"><div className="v">{mad(b.settlements)}</div><div className="l">Règlements prestataires</div></div>
        <div className="stat"><div className="v">{mad(b.discrepancies)}</div><div className="l">Écarts</div></div>
        <div className="stat"><div className="v">{mad(b.outstanding)}</div><div className="l">En attente de remise</div></div>
      </div>

      {user.role === 'vendeur' && finance.outstandingByLivreur.length > 0 && (
        <div className="card">
          <h2>Cash en attente par livreur</h2>
          {finance.outstandingByLivreur.map((x) => (
            <div className="spread" key={x.livreurId}>
              <span>{x.livreurName || x.livreurId}</span>
              <span>dû {mad(x.sellerDue)} · confirmé {mad(x.confirmedHandovers)} · <strong>reste {mad(x.outstanding)}</strong></span>
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h2>{user.role === 'livreur' ? 'Rapporter ma remise de cash' : 'Enregistrer une remise rapportée'}</h2>
        <div className="row">
          {user.role === 'vendeur' && (
            <select style={{ flex: 1 }} value={handover.livreurId}
              onChange={(e) => setHandover({ ...handover, livreurId: e.target.value })}>
              <option value="">Choisir le livreur…</option>
              {data.livreurs.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
            </select>
          )}
          <input style={{ flex: 1 }} type="number" placeholder="Montant remis (MAD)" value={handover.amount}
            onChange={(e) => setHandover({ ...handover, amount: e.target.value })} />
          <input style={{ flex: 1 }} placeholder="Note" value={handover.note}
            onChange={(e) => setHandover({ ...handover, note: e.target.value })} />
          <button className="btn primary" onClick={() => act(
            () => api('/finance/handovers', {
              method: 'POST',
              body: { livreurId: handover.livreurId || undefined, amount: Number(handover.amount), note: handover.note },
            }),
            'Remise rapportée. Le vendeur doit confirmer le montant reçu.')}>
            Rapporter la remise
          </button>
        </div>
        {(data.handovers || []).map((h) => (
          <div className="spread" key={h._id} style={{ marginTop: 8 }}>
            <span>
              {new Date(h.createdAt).toLocaleString('fr-MA')} · rapporté {mad(h.amountReported)}
              {h.amountConfirmed != null ? ` · confirmé ${mad(h.amountConfirmed)}` : ''}
              {' '}· <span className="badge">{h.status}</span>
            </span>
            {user.role === 'vendeur' && h.status === 'reported' && (
              <span className="row">
                <input style={{ width: 140 }} type="number" placeholder="Reçu (MAD)"
                  value={confirmAmounts[h._id] ?? h.amountReported}
                  onChange={(e) => setConfirmAmounts({ ...confirmAmounts, [h._id]: e.target.value })} />
                <button className="btn primary" onClick={() => act(
                  () => api(`/finance/handovers/${h._id}/confirm`, {
                    method: 'POST',
                    body: { amount: Number(confirmAmounts[h._id] ?? h.amountReported) },
                  }),
                  (r) => r.discrepancy
                    ? `Confirmé avec écart de ${r.discrepancy} MAD (écriture d'écart créée).`
                    : 'Remise confirmée ✅')}>
                  Confirmer reçu
                </button>
              </span>
            )}
          </div>
        ))}
        {!(data.handovers || []).length && <p className="hint">Aucune remise pour le moment.</p>}
      </div>

      {user.role === 'vendeur' && (
        <div className="card">
          <h2>Règlement prestataire reçu (hors Wassel)</h2>
          <div className="row">
            <input style={{ flex: 1 }} type="number" placeholder="Montant reçu (MAD)" value={settlement.amount}
              onChange={(e) => setSettlement({ ...settlement, amount: e.target.value })} />
            <input style={{ flex: 1 }} placeholder="Prestataire (Sendit, Amana…)" value={settlement.providerName}
              onChange={(e) => setSettlement({ ...settlement, providerName: e.target.value })} />
            <input style={{ flex: 1 }} placeholder="Note" value={settlement.note}
              onChange={(e) => setSettlement({ ...settlement, note: e.target.value })} />
            <button className="btn" onClick={() => act(
              () => api('/finance/settlements', {
                method: 'POST',
                body: { amount: Number(settlement.amount), providerName: settlement.providerName, note: settlement.note },
              }),
              'Règlement enregistré (argent reçu hors Wassel).')}>
              Enregistrer
            </button>
          </div>
          <h2>Correction (nouvelle écriture, raison obligatoire)</h2>
          <div className="row">
            <input style={{ flex: 1 }} type="number" placeholder="Montant signé (ex: -20)" value={correction.amount}
              onChange={(e) => setCorrection({ ...correction, amount: e.target.value })} />
            <input style={{ flex: 2 }} placeholder="Raison de la correction" value={correction.reason}
              onChange={(e) => setCorrection({ ...correction, reason: e.target.value })} />
            <button className="btn warn" onClick={() => act(
              () => api('/finance/corrections', {
                method: 'POST',
                body: { amount: Number(correction.amount), reason: correction.reason },
              }),
              'Correction enregistrée comme nouvelle écriture.')}>
              Ajouter la correction
            </button>
          </div>
        </div>
      )}

      <div className="card">
        <h2>Registre (50 dernières écritures)</h2>
        {(data.ledger || []).map((e) => (
          <div className="spread" key={e._id} style={{ alignItems: 'flex-start' }}>
            <span>
              <strong>{LEDGER_LABELS[e.type] || e.type}</strong>
              {e.orderNumber ? ` · ${e.orderNumber}` : ''}
              {e.providerName ? ` · ${e.providerName}` : ''}<br />
              <span className="muted">{new Date(e.createdAt).toLocaleString('fr-MA')} · {e.note}</span>
            </span>
            <strong>{mad(e.amount)}</strong>
          </div>
        ))}
        {!(data.ledger || []).length && <p className="hint">Aucune écriture. Livre une commande pour voir le registre se remplir.</p>}
      </div>
    </div>
  );
}

function SettingsView({ ctx }) {
  const { data, reload, setError, setNotice } = ctx;
  const s = data.settings || {};
  const [form, setForm] = useState(null);
  const [livreur, setLivreur] = useState({ name: '', email: '', phone: '', password: '', commissionPerDelivery: 20 });
  const [importReport, setImportReport] = useState(null);
  useEffect(() => {
    setForm({
      shopName: s.shopName || '', shopPhone: s.shopPhone || '',
      commissionPerDelivery: s.commissionPerDelivery ?? 20,
      adCostPerOrder: s.adCostPerOrder ?? 0, returnFee: s.returnFee ?? 25,
      codFeePercent: s.codFeePercent ?? 0, lowStockThreshold: s.lowStockThreshold ?? 5,
      cityFeesText: (s.cityFees || []).map((c) => `${c.city}:${c.fee}`).join('\n'),
      carriersText: (s.carriers || []).join('\n'),
      providersText: (s.providers || []).map((pr) => `${pr.name}|${pr.service || ''}|${pr.defaultFee ?? ''}`).join('\n'),
    });
  }, [data.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!form) return <p>Chargement…</p>;
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function save(e) {
    e.preventDefault();
    try {
      await api('/settings', {
        method: 'PUT',
        body: {
          shopName: form.shopName, shopPhone: form.shopPhone,
          commissionPerDelivery: Number(form.commissionPerDelivery),
          adCostPerOrder: Number(form.adCostPerOrder), returnFee: Number(form.returnFee),
          codFeePercent: Number(form.codFeePercent), lowStockThreshold: Number(form.lowStockThreshold),
          cityFees: form.cityFeesText.split('\n').filter(Boolean).map((line) => {
            const [city, fee] = line.split(':');
            return { city: (city || '').trim(), fee: Number(fee) || 0 };
          }),
          carriers: form.carriersText.split('\n').map((c) => c.trim()).filter(Boolean),
          providers: form.providersText.split('\n').filter(Boolean).map((line) => {
            const [name, service, fee] = line.split('|');
            return { name: (name || '').trim(), service: (service || '').trim(), defaultFee: fee ? Number(fee) : null };
          }),
        },
      });
      setNotice('Réglages enregistrés ✅'); await reload();
    } catch (err) { setError(err.message); }
  }

  async function createLivreur(e) {
    e.preventDefault();
    try {
      await api('/auth/livreurs', { method: 'POST', body: { ...livreur, commissionPerDelivery: Number(livreur.commissionPerDelivery) } });
      setNotice(`Livreur ${livreur.name} créé.`); setLivreur({ name: '', email: '', phone: '', password: '', commissionPerDelivery: 20 });
      await reload();
    } catch (err) { setError(err.message); }
  }

  async function importCsv(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const csv = await file.text();
      const report = await api('/orders/import-csv', { method: 'POST', body: { csv } });
      setImportReport(report);
      setNotice(`Import CSV: ${report.added} ajoutées, ${report.skipped.length} doublons ignorés, ${report.errors.length} erreurs.`);
      await reload();
    } catch (err) { setError(err.message); }
  }

  return (
    <div>
      <h1>⚙ Réglages</h1>
      <form className="card" onSubmit={save}>
        <div className="form-grid">
          <div><label>Nom de la boutique (ticket)</label><input value={form.shopName} onChange={set('shopName')} /></div>
          <div><label>Téléphone boutique (ticket)</label><input value={form.shopPhone} onChange={set('shopPhone')} /></div>
          <div><label>Commission livreur / livraison MAD</label><input type="number" value={form.commissionPerDelivery} onChange={set('commissionPerDelivery')} /></div>
          <div><label>Coût pub / commande MAD</label><input type="number" value={form.adCostPerOrder} onChange={set('adCostPerOrder')} /></div>
          <div><label>Frais de retour MAD</label><input type="number" value={form.returnFee} onChange={set('returnFee')} /></div>
          <div><label>Commission COD transporteur %</label><input type="number" step="0.1" value={form.codFeePercent} onChange={set('codFeePercent')} /></div>
          <div><label>Alerte stock faible ≤</label><input type="number" value={form.lowStockThreshold} onChange={set('lowStockThreshold')} /></div>
        </div>
        <label>Frais de livraison par ville (une par ligne, Ville:prix)</label>
        <textarea rows="4" value={form.cityFeesText} onChange={set('cityFeesText')} placeholder={'Nador:20\nCasablanca:29'} />
        <label>Transporteurs (un par ligne)</label>
        <textarea rows="4" value={form.carriersText} onChange={set('carriersText')} />
        <label>Prestataires externes (Nom|Service|Frais par défaut, un par ligne) — enregistrement seulement, aucune API connectée</label>
        <textarea rows="3" value={form.providersText} onChange={set('providersText')} placeholder={'Sendit|Standard|29\nAmana|Express|35'} />
        <button className="btn primary big">Enregistrer</button>
      </form>

      <div className="card">
        <h2>Mes livreurs</h2>
        {data.livreurs.map((l) => (
          <div className="spread" key={l.id}><span>{l.name} · {l.email}</span><span>{mad(l.commissionPerDelivery)}/livraison</span></div>
        ))}
        {!data.livreurs.length && <p className="hint">Aucun livreur. Crée son compte:</p>}
        <form onSubmit={createLivreur}>
          <div className="form-grid">
            <div><label>Nom</label><input value={livreur.name} onChange={(e) => setLivreur({ ...livreur, name: e.target.value })} required /></div>
            <div><label>Email</label><input type="email" value={livreur.email} onChange={(e) => setLivreur({ ...livreur, email: e.target.value })} required /></div>
            <div><label>Téléphone</label><input value={livreur.phone} onChange={(e) => setLivreur({ ...livreur, phone: e.target.value })} /></div>
            <div><label>Mot de passe</label><input value={livreur.password} onChange={(e) => setLivreur({ ...livreur, password: e.target.value })} required /></div>
            <div><label>Commission MAD</label><input type="number" value={livreur.commissionPerDelivery} onChange={(e) => setLivreur({ ...livreur, commissionPerDelivery: e.target.value })} /></div>
          </div>
          <button className="btn primary">Créer le livreur</button>
        </form>
      </div>

      <div className="card">
        <h2>Données CSV</h2>
        <p className="hint">
          Import commandes, colonnes: <code>clientName,phone,phone2,city,address,landmark,source,productCode,qty,deliveryFee,carrier,awb</code>.
          Les doublons actifs (même téléphone) sont ignorés et rapportés.
        </p>
        <div className="row">
          <input style={{ flex: 2 }} type="file" accept=".csv,text/csv" onChange={importCsv} />
          <button className="btn" onClick={() => downloadCsv('/orders/export.csv', 'wassel-commandes.csv').catch((e) => setError(e.message))}>⬇ Exporter les commandes CSV</button>
        </div>
        {importReport && (
          <div>
            <div className="ok">Ajoutées: {importReport.added}</div>
            {importReport.skipped.map((x, i) => <div className="alert" key={i}>Ligne {x.line}: {x.reason}</div>)}
            {importReport.errors.map((x, i) => <div className="error" key={i}>Ligne {x.line}: {x.error}</div>)}
          </div>
        )}
      </div>
    </div>
  );
}
