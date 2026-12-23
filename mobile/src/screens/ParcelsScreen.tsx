import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, RefreshControl, Text, View } from 'react-native';
import { Nav, useApp } from '../context';
import { Badge, Card, Empty, styles, COLORS } from '../components/ui';
import { formatMAD } from '../money';
import { cacheGet, cacheSet } from '../storage';
import {
  ACTIVE_ORDER, ACTIVE_SHIPMENT, Parcel, orderToParcel, shipmentToParcel,
} from '../parcels';

type Filter = 'active' | 'all' | 'done';

export async function loadParcels(app: ReturnType<typeof useApp>): Promise<Parcel[]> {
  const parcels: Parcel[] = [];
  const jobs: Array<Promise<void>> = [];
  if (app.isSeller || app.isSellerLivreur) {
    jobs.push(app.api.get('/orders').then((d) => {
      (d.orders || []).forEach((o: any) => parcels.push(orderToParcel(o)));
    }));
  }
  if (app.isCompanyStaff || app.isCompanyCourier || app.isSeller) {
    jobs.push(app.api.get('/shipments').then((d) => {
      (d.shipments || []).forEach((s: any) => parcels.push(shipmentToParcel(s)));
    }).catch(() => {}));
  }
  await Promise.all(jobs);
  // Seller sees his order AND its shipment: keep the shipment (richer),
  // drop the duplicate order row for dispatched parcels.
  const shipmentCodes = new Set(parcels.filter((p) => p.kind === 'shipment').map((p) => p.code));
  return parcels
    .filter((p) => p.kind === 'shipment' || !shipmentCodes.has(p.code))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function isActive(p: Parcel): boolean {
  return p.kind === 'order'
    ? ACTIVE_ORDER.includes(p.status) || ['nouvelle', 'confirmee'].includes(p.status)
    : ACTIVE_SHIPMENT.includes(p.status) || ['dispatched', 'accepted', 'refused', 'returned'].includes(p.status);
}

export default function ParcelsScreen({ nav }: { nav: Nav }) {
  const app = useApp();
  const [parcels, setParcels] = useState<Parcel[]>([]);
  const [filter, setFilter] = useState<Filter>('active');
  const [refreshing, setRefreshing] = useState(false);
  const [offlineNote, setOfflineNote] = useState(false);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const list = await loadParcels(app);
      setParcels(list); setOfflineNote(false);
      cacheSet('parcels', list);
    } catch {
      const cached = await cacheGet<Parcel[]>('parcels');
      if (cached) { setParcels(cached.value); setOfflineNote(true); }
    } finally { setRefreshing(false); }
  }, [app]);

  useEffect(() => { load(); }, [load]);

  const shown = parcels.filter((p) =>
    filter === 'all' ? true : filter === 'active' ? isActive(p) : !isActive(p));

  return (
    <View style={styles.screen}>
      <View style={[styles.row, { padding: 16, paddingBottom: 4 }]}>
        {(['active', 'all', 'done'] as Filter[]).map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)}
            style={{
              flex: 1, minHeight: 48, borderRadius: 12, alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: filter === f ? COLORS.green : '#fff',
              borderWidth: 1.5, borderColor: COLORS.green,
            }}>
            <Text style={{ fontWeight: '700', color: filter === f ? '#fff' : COLORS.green }}>
              {f === 'active' ? 'À faire' : f === 'all' ? 'Tous' : 'Terminés'}
            </Text>
          </Pressable>
        ))}
      </View>
      {offlineNote && (
        <Text style={[styles.muted, { paddingHorizontal: 16 }]}>
          Hors ligne — dernière liste connue.
        </Text>
      )}
      <FlatList
        data={shown}
        keyExtractor={(p) => `${p.kind}-${p.id}`}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListEmptyComponent={<Empty text="Aucun colis ici." />}
        renderItem={({ item: p }) => (
          <Pressable onPress={() => nav.go('parcel', { parcel: p })}>
            <Card>
              <View style={[styles.row, { justifyContent: 'space-between' }]}>
                <Text style={[styles.big, styles.mono]}>{p.code}</Text>
                <Badge text={p.statusLabel}
                  color={p.status === 'delivered' || p.status === 'livree' ? COLORS.green
                    : p.status.includes('refus') ? COLORS.red
                    : p.kind === 'shipment' ? COLORS.orange : COLORS.blue} />
              </View>
              <Text style={{ fontSize: 17, marginTop: 6 }}>
                {p.clientName} · {p.city}
              </Text>
              {!!p.itemsLabel && <Text style={styles.muted}>{p.itemsLabel}</Text>}
              <View style={[styles.row, { justifyContent: 'space-between', marginTop: 6 }]}>
                <Text style={styles.muted}>{p.kind === 'shipment' ? 'Société' : 'Boutique'}</Text>
                <Text style={{ fontSize: 19, fontWeight: '800', color: COLORS.orange }}>
                  {formatMAD(p.amount)}
                </Text>
              </View>
            </Card>
          </Pressable>
        )}
      />
    </View>
  );
}
