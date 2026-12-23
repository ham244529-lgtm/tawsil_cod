import React, { useCallback, useEffect, useState } from 'react';
import { FlatList, RefreshControl, Text, View } from 'react-native';
import { Nav, useApp } from '../context';
import { Badge, BigButton, Card, Empty, ErrorText, styles, COLORS } from '../components/ui';
import { formatMAD } from '../money';
import { cacheGet, cacheSet } from '../storage';
import { callClient, whatsappClient } from '../parcels';
import { statusKey } from '../queue';
import { Order } from '../types';

/** Seller confirmation queue: oldest first, quick call/WhatsApp/confirm. */
export default function ConfirmScreen({ nav }: { nav: Nav }) {
  const app = useApp();
  const [queue, setQueue] = useState<Order[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const d = await app.api.get('/orders/confirmation-queue');
      setQueue(d.queue || []);
      cacheSet('confirm-queue', d.queue || []);
    } catch {
      const cached = await cacheGet<Order[]>('confirm-queue');
      if (cached) setQueue(cached.value);
    } finally { setRefreshing(false); }
  }, [app]);

  useEffect(() => { load(); }, [load]);

  async function act(o: Order, status: string, label: string) {
    setError('');
    try {
      await app.perform({
        key: statusKey('order-status', o._id, status),
        kind: 'order-status', label: `${label} ${o.number}`,
        path: `/orders/${o._id}/status`, body: { status },
      });
      setQueue((q) => q.filter((x) => x._id !== o._id));
    } catch (e: any) { setError(e.message); }
  }

  async function noAnswer(o: Order) {
    setError('');
    try {
      await app.api.post(`/orders/${o._id}/call-attempt`, {});
      load();
    } catch (e: any) { setError(e.message); }
  }

  return (
    <View style={styles.screen}>
      <ErrorText text={error} />
      <FlatList
        data={queue}
        keyExtractor={(o) => o._id}
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
        ListEmptyComponent={<Empty text="Rien à confirmer. ✅" />}
        renderItem={({ item: o }) => (
          <Card>
            <View style={[styles.row, { justifyContent: 'space-between' }]}>
              <Text style={[styles.big, styles.mono]}>{o.number}</Text>
              {o.waitingAlert
                ? <Badge text={`⏰ ${o.ageHours} h d'attente`} color={COLORS.red} />
                : <Badge text={`${o.ageHours ?? 0} h`} color={COLORS.amber} />}
            </View>
            <Text style={{ fontSize: 17, marginTop: 6 }}>
              {o.client.name} · {o.client.city} · {formatMAD(o.total)}
            </Text>
            <Text style={styles.muted}>
              {o.client.phone} · {o.attempts ?? 0} appel(s) sans réponse
              {o.risk ? ` · Risque ${o.risk.level}` : ''}
            </Text>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <BigButton title="📞 Appeler" small color={COLORS.blue}
                  onPress={() => callClient(o.client.phone)} />
              </View>
              <View style={{ flex: 1 }}>
                <BigButton title="WhatsApp" small color="#25D366"
                  onPress={() => whatsappClient(o.client.phone,
                    `Salam ${o.client.name}, c'est pour confirmer votre commande ${o.number} (${formatMAD(o.total)} à la livraison, ${o.client.city}). C'est toujours bon pour vous ?`)} />
              </View>
            </View>
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <BigButton title="✅ Confirmée" small onPress={() => act(o, 'confirmee', 'Confirmation')} />
              </View>
              <View style={{ flex: 1 }}>
                <BigButton title="Pas de réponse" small outline color={COLORS.amber}
                  onPress={() => noAnswer(o)} />
              </View>
              <View style={{ flex: 1 }}>
                <BigButton title="Annuler" small outline color={COLORS.red}
                  onPress={() => act(o, 'annulee', 'Annulation')} />
              </View>
            </View>
          </Card>
        )}
      />
    </View>
  );
}
