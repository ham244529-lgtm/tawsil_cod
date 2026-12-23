import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Nav, useApp } from '../context';
import { Badge, BigButton, Card, Empty, styles, COLORS } from '../components/ui';

export default function QueueScreen({ nav }: { nav: Nav }) {
  const app = useApp();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function sync() {
    setBusy(true); setNotice('');
    await app.syncNow();
    const left = app.queue.pendingCount();
    setNotice(left === 0
      ? '✅ Tout est synchronisé.'
      : `Encore ${left} action(s) en attente (réseau ?).`);
    setBusy(false);
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Actions en attente</Text>
      <Text style={styles.subtitle}>
        {app.online ? 'En ligne' : 'Hors ligne'} — les actions partent
        automatiquement à la reconnexion, dans l'ordre, sans doublon de cash.
      </Text>
      {!!notice && <Text style={{ color: COLORS.green, fontWeight: '700', marginBottom: 10 }}>{notice}</Text>}
      <BigButton title={busy ? 'Synchronisation…' : '🔄 Synchroniser maintenant'}
        disabled={busy} onPress={sync} />

      {app.queued.length === 0 && <Empty text="Rien en attente. Tout est à jour. ✅" />}

      {app.queued.map((a) => (
        <Card key={a.key}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <Text style={[styles.big, { flex: 1 }]}>{a.label}</Text>
            <Badge
              text={a.status === 'pending' ? 'En attente'
                : a.status === 'conflict' ? 'Conflit' : 'Échec'}
              color={a.status === 'pending' ? COLORS.amber
                : a.status === 'conflict' ? COLORS.red : COLORS.red} />
          </View>
          <Text style={styles.muted}>
            {new Date(a.createdAt).toLocaleString('fr-FR')} · {a.attempts} essai(s)
          </Text>
          {!!a.error && <Text style={{ color: COLORS.red, marginTop: 6 }}>{a.error}</Text>}
          {a.status === 'conflict' && (
            <Text style={[styles.muted, { marginTop: 6 }]}>
              Le serveur dit que c'est déjà fait ou que le statut a changé.
              Vérifie le colis avant de réessayer — le cash n'a pas été doublé.
            </Text>
          )}
          {a.status !== 'pending' && (
            <View style={styles.row}>
              <View style={{ flex: 1 }}>
                <BigButton title="Réessayer" small outline disabled={busy}
                  onPress={async () => { await app.queue.requeue(a.key); sync(); }} />
              </View>
              <View style={{ flex: 1 }}>
                <BigButton title="Abandonner" small outline color={COLORS.red} disabled={busy}
                  onPress={() => Alert.alert('Abandonner cette action ?',
                    'Elle ne sera jamais envoyée au serveur.',
                    [
                      { text: 'Annuler', style: 'cancel' },
                      { text: 'Abandonner', style: 'destructive',
                        onPress: () => app.queue.remove(a.key) },
                    ])} />
              </View>
            </View>
          )}
        </Card>
      ))}
    </ScrollView>
  );
}
