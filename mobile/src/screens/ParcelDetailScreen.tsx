import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Nav, useApp } from '../context';
import { Badge, BigButton, Card, ErrorText, Field, styles, COLORS } from '../components/ui';
import { formatMAD, parseMAD } from '../money';
import { Parcel, callClient, mapLink, whatsappClient } from '../parcels';
import { ATTEMPT_REASONS, REFUSAL_REASONS } from '../labels';
import { newKey, statusKey } from '../queue';
import { StaffMember } from '../types';

type Panel = 'none' | 'cash' | 'refuse' | 'attempt' | 'assign';

export default function ParcelDetailScreen({ nav, params }: { nav: Nav; params: any }) {
  const app = useApp();
  const [parcel, setParcel] = useState<Parcel>(params.parcel);
  const [panel, setPanel] = useState<Panel>('none');
  const [cash, setCash] = useState(String(params.parcel.amount));
  const [reason, setReason] = useState('');
  const [reschedule, setReschedule] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [staff, setStaff] = useState<StaffMember[]>([]);

  const p = parcel;
  const isOrder = p.kind === 'order';
  const canDeliver = isOrder
    ? p.status === 'en_livraison'
    : p.status === 'out_for_delivery';

  useEffect(() => {
    if (app.isCompanyStaff && p.kind === 'shipment'
      && ['accepted', 'assigned'].includes(p.status)) {
      app.api.get('/company/staff')
        .then((d) => setStaff((d.staff || []).filter(
          (s: StaffMember) => s.role === 'livreur' && s.status === 'active')))
        .catch(() => {});
    }
  }, [app, p.kind, p.status]);

  async function act(label: string, key: string, path: string, body: any,
    optimisticStatus?: string) {
    setBusy(true); setError(''); setNotice('');
    try {
      const r = await app.perform({ key, kind: label, label, path, body });
      if (r.duplicate) setNotice('Déjà enregistré (scan en double bloqué).');
      else if (r.queuedOffline) setNotice('Hors ligne : action mise en attente, elle partira à la reconnexion.');
      else setNotice('✅ Enregistré.');
      if (optimisticStatus) {
        setParcel({ ...p, status: optimisticStatus });
      }
      setPanel('none');
    } catch (e: any) {
      setError(e.message || 'Action impossible.');
    } finally { setBusy(false); }
  }

  const orderStatus = (status: string, body: any = {}, label?: string) => act(
    label || `Commande ${p.code}`,
    statusKey('order-status', p.id, status),
    `/orders/${p.id}/status`, { status, ...body }, status);

  const shipmentStatus = (status: string, body: any = {}, label?: string) => act(
    label || `Expédition ${p.code}`,
    statusKey('shipment-status', p.id, status),
    `/shipments/${p.id}/status`, { status, ...body }, status);

  function confirmCash() {
    const amount = parseMAD(cash);
    if (Number.isNaN(amount)) { setError('Montant invalide.'); return; }
    Alert.alert('Confirmer la livraison',
      `Cash reçu du client : ${formatMAD(amount)}\nColis ${p.code}`,
      [
        { text: 'Annuler', style: 'cancel' },
        {
          text: 'Oui, livrée',
          onPress: () => isOrder
            ? orderStatus('livree', { cashReceived: amount }, `Livrée ${p.code}`)
            : shipmentStatus('delivered', { cashCollected: amount }, `Livré ${p.code}`),
        },
      ]);
  }

  function tomorrow(): string {
    const d = new Date(Date.now() + 24 * 3600 * 1000);
    return d.toISOString().slice(0, 10);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Text style={[styles.title, styles.mono]}>{p.code}</Text>
        <Badge text={p.statusLabel} color={p.kind === 'shipment' ? COLORS.orange : COLORS.blue} />
      </View>
      <Card>
        <Text style={styles.big}>{p.clientName}</Text>
        <Text style={{ fontSize: 16, marginTop: 4 }}>
          {p.city}{p.address ? ` — ${p.address}` : ''}
        </Text>
        {!!p.landmark && <Text style={styles.muted}>Repère : {p.landmark}</Text>}
        {!!p.itemsLabel && <Text style={[styles.muted, { marginTop: 6 }]}>{p.itemsLabel}</Text>}
        <Text style={{ fontSize: 26, fontWeight: '800', color: COLORS.orange, marginTop: 10 }}>
          À encaisser : {formatMAD(p.amount)}
        </Text>
      </Card>

      <View style={styles.row}>
        <View style={{ flex: 1 }}>
          <BigButton title="📞 Appeler" color={COLORS.blue} onPress={() => callClient(p.phone)} />
        </View>
        <View style={{ flex: 1 }}>
          <BigButton title="WhatsApp" color="#25D366" onPress={() => whatsappClient(p.phone,
            `Salam ${p.clientName}, je suis le livreur Wassel COD pour votre commande ${p.code} (${formatMAD(p.amount)} à la livraison). Vous êtes disponible ?`)} />
        </View>
        <View style={{ flex: 1 }}>
          <BigButton title="🧭 Carte" outline color={COLORS.ink} onPress={() => mapLink(p)} />
        </View>
      </View>
      {!!p.phone2 && (
        <BigButton title={`📞 2e numéro : ${p.phone2}`} outline color={COLORS.blue}
          onPress={() => callClient(p.phone2!)} />
      )}

      <ErrorText text={error} />
      {!!notice && <Text style={{ color: COLORS.green, fontWeight: '700', marginVertical: 8 }}>{notice}</Text>}

      {/* Seller-order flow */}
      {isOrder && p.status === 'preparee' && (
        <BigButton title="📦 Prendre le colis (en livraison)" disabled={busy}
          onPress={() => orderStatus('en_livraison', {}, `Prise ${p.code}`)} />
      )}
      {isOrder && app.isSeller && p.status === 'refusee' && (
        <BigButton title="↩️ Retour reçu (stock restauré)" disabled={busy}
          onPress={() => orderStatus('retour_recue', {}, `Retour ${p.code}`)} />
      )}

      {/* Company shipment flow */}
      {!isOrder && app.isCompanyStaff && p.status === 'dispatched' && (
        <>
          <BigButton title="✅ Accepter l'expédition" disabled={busy}
            onPress={() => act(`Acceptation ${p.code}`,
              statusKey('shipment-accept', p.id, 'accepted'),
              `/shipments/${p.id}/accept`, {}, 'accepted')} />
          <BigButton title="Refuser l'expédition" outline color={COLORS.red} disabled={busy}
            onPress={() => act(`Refus société ${p.code}`,
              statusKey('shipment-reject', p.id, 'rejected'),
              `/shipments/${p.id}/reject`, { reason: 'Refusé depuis mobile' }, 'rejected')} />
        </>
      )}
      {!isOrder && app.isCompanyStaff && ['accepted', 'assigned'].includes(p.status) && (
        <BigButton title={p.status === 'assigned' ? '🔄 Réassigner le livreur' : '🛵 Assigner un livreur'}
          outline disabled={busy} onPress={() => setPanel(panel === 'assign' ? 'none' : 'assign')} />
      )}
      {panel === 'assign' && (
        <Card>
          <Text style={styles.label}>Choisir le livreur</Text>
          {staff.length === 0 && <Text style={styles.muted}>Aucun livreur actif (ou hors ligne).</Text>}
          {staff.map((s) => (
            <BigButton key={s.user.id} title={s.user.name} outline disabled={busy}
              onPress={() => act(`Assignation ${p.code}`,
                newKey('shipment-assign'),
                `/shipments/${p.id}/assign`, { courierId: s.user.id }, 'assigned')} />
          ))}
        </Card>
      )}
      {!isOrder && p.status === 'assigned' && (app.isCompanyCourier || app.isCompanyStaff) && (
        <BigButton title="📦 Sortir en livraison" disabled={busy}
          onPress={() => shipmentStatus('out_for_delivery', {}, `Sortie ${p.code}`)} />
      )}
      {!isOrder && p.status === 'refused' && (app.isCompanyCourier || app.isCompanyStaff) && (
        <BigButton title="↩️ Retour au hub" disabled={busy}
          onPress={() => shipmentStatus('returned', {}, `Retour hub ${p.code}`)} />
      )}
      {!isOrder && app.isSeller && p.status === 'returned' && (
        <BigButton title="↩️ Retour reçu par le vendeur" disabled={busy}
          onPress={() => shipmentStatus('returned_to_seller', {}, `Retour vendeur ${p.code}`)} />
      )}

      {/* Delivery actions (both flows) */}
      {canDeliver && panel === 'none' && (
        <>
          <BigButton title="✅ Livrée — encaisser le cash" disabled={busy}
            onPress={() => setPanel('cash')} />
          <BigButton title="🕐 Client absent — reporter" outline color={COLORS.amber} disabled={busy}
            onPress={() => setPanel('attempt')} />
          <BigButton title="❌ Refusée par le client" outline color={COLORS.red} disabled={busy}
            onPress={() => setPanel('refuse')} />
        </>
      )}

      {panel === 'cash' && (
        <Card>
          <Field label="Cash reçu du client (MAD)" value={cash} onChangeText={setCash}
            keyboardType="decimal-pad" placeholder={String(p.amount)} />
          <BigButton title={`Confirmer : ${formatMAD(parseMAD(cash) || 0)}`} disabled={busy}
            onPress={confirmCash} />
          <BigButton title="Annuler" outline color={COLORS.muted} onPress={() => setPanel('none')} />
        </Card>
      )}

      {panel === 'refuse' && (
        <Card>
          <Text style={styles.label}>Raison du refus</Text>
          {REFUSAL_REASONS.map((r) => (
            <BigButton key={r.value} title={r.fr}
              outline={reason !== r.value} color={COLORS.red} disabled={busy}
              onPress={() => setReason(r.value)} />
          ))}
          <BigButton title="Confirmer le refus" color={COLORS.red} disabled={busy || !reason}
            onPress={() => isOrder
              ? orderStatus('refusee', { refusalReason: reason }, `Refusée ${p.code}`)
              : shipmentStatus('refused', { refusalReason: reason }, `Refusé ${p.code}`)} />
          <BigButton title="Annuler" outline color={COLORS.muted} onPress={() => setPanel('none')} />
        </Card>
      )}

      {panel === 'attempt' && (
        <Card>
          <Text style={styles.label}>Tentative de livraison</Text>
          {ATTEMPT_REASONS.map((r) => (
            <BigButton key={r.value} title={r.fr}
              outline={reason !== r.value} color={COLORS.amber} disabled={busy}
              onPress={() => setReason(r.value)} />
          ))}
          <Field label="Reporter au (AAAA-MM-JJ, vide = demain)" value={reschedule}
            onChangeText={setReschedule} placeholder={tomorrow()} />
          <BigButton title="Enregistrer la tentative" color={COLORS.amber}
            disabled={busy || !reason}
            onPress={() => {
              const date = reschedule.trim() || tomorrow();
              if (isOrder) {
                act(`Tentative ${p.code}`, newKey('order-attempt'),
                  `/orders/${p.id}/delivery-attempt`, { rescheduleDate: date });
              } else {
                act(`Tentative ${p.code}`, newKey('shipment-attempt'),
                  `/shipments/${p.id}/attempt`, { reason, rescheduleDate: date });
              }
            }} />
          <BigButton title="Annuler" outline color={COLORS.muted} onPress={() => setPanel('none')} />
        </Card>
      )}

      <BigButton title="← Retour à la liste" outline color={COLORS.muted}
        onPress={() => nav.back()} />
    </ScrollView>
  );
}
