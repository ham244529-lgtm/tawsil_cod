import Barcode from './Barcode.jsx';
import { mad } from './utils.js';

/** Product label (40×30mm thermal / A4 sheet). Barcode = PRD id only. */
export function ProductTicket({ product }) {
  return (
    <div className="ticket ticket-product">
      <div className="ticket-name">{product.name}</div>
      {product.variant && <div>{product.variant}</div>}
      <Barcode value={product.barcode} height={44} />
      <div className="ticket-row"><span>{mad(product.price)}</span><span>Stock: {product.stock}</span></div>
    </div>
  );
}

/** Parcel ticket (100×150mm thermal / A4). Barcode = WSL number only. */
export function OrderTicket({ order, settings = {} }) {
  return (
    <div className="ticket ticket-order">
      <div className="ticket-head">
        <strong>{settings.shopName || 'WASSEL COD'}</strong>
        <span>{new Date(order.createdAt).toLocaleDateString('fr-MA')}</span>
      </div>
      {settings.shopPhone && <div className="ticket-small">Boutique: {settings.shopPhone}</div>}
      <div className="ticket-number">Commande: {order.number}</div>
      <div><strong>Client:</strong> {order.client.name}</div>
      <div><strong>Tél:</strong> {order.client.phone}{order.client.phone2 ? ` / ${order.client.phone2}` : ''}</div>
      <div><strong>Ville:</strong> {order.client.city}</div>
      <div><strong>Adresse:</strong> {order.client.address}</div>
      {order.client.landmark && <div><strong>Repère:</strong> {order.client.landmark}</div>}
      <div className="ticket-items">
        {order.items.map((i, idx) => (
          <div key={idx} className="ticket-row">
            <span>{i.name}{i.variant ? ` (${i.variant})` : ''} x{i.qty}</span>
            <span>{mad(i.unitPrice * i.qty)}</span>
          </div>
        ))}
        <div className="ticket-row"><span>Livraison</span><span>{mad(order.deliveryFee)}</span></div>
      </div>
      {(order.carrier || order.awb) && (
        <div className="ticket-small">
          Transporteur: {order.carrier || '—'}{order.awb ? ` · Suivi AWB: ${order.awb}` : ''}
        </div>
      )}
      <Barcode value={order.number} height={64} fontSize={16} />
      <div className="ticket-total">À PAYER À LA LIVRAISON: {mad(order.total)}</div>
      <div className="ticket-legal">
        Paiement en espèces à la réception. Droit de rétractation: 7 jours
        (loi 31-08) — contactez la boutique pour tout retour.
      </div>
    </div>
  );
}

/** Full-screen print preview: only the ticket prints (see styles.css @media print). */
export function PrintOverlay({ ticket, onClose }) {
  if (!ticket) return null;
  return (
    <div className="overlay">
      <div className="print-area">{ticket}</div>
      <div className="overlay-actions no-print">
        <button className="btn primary big" onClick={() => window.print()}>🖨 Imprimer</button>
        <button className="btn big" onClick={onClose}>Fermer</button>
      </div>
      <p className="hint no-print">Thermique 100×150 (colis) / 40×30 (produit) ou A4. Le ticket peut aussi être scanné depuis l'écran.</p>
    </div>
  );
}
