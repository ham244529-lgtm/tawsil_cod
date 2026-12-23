import React, { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { Nav, useApp } from '../context';
import { BigButton, Card, ErrorText, Field, styles, COLORS } from '../components/ui';
import { t } from '../labels';

export default function SettingsScreen({ nav }: { nav: Nav }) {
  const app = useApp();
  const [server, setServer] = useState(app.serverUrl);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  async function saveAndTest() {
    setBusy(true); setError(''); setNotice('');
    try {
      await app.setServerUrl(server);
      const health = await app.api.get('/health'); // -> GET {server}/api/health
      setNotice(health && health.ok !== false
        ? '✅ Serveur joignable.'
        : 'Serveur joint mais base de données non connectée.');
    } catch (e: any) {
      setError(`Serveur injoignable : ${e.message}`);
    } finally { setBusy(false); }
  }

  const pending = app.queue.pendingCount();
  const attention = app.queue.attentionCount();

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Text style={styles.title}>{t(app.lang, 'settings')}</Text>
      <Text style={styles.subtitle}>
        {app.session?.user.name} · {app.session?.user.email}
      </Text>

      <Card>
        <Text style={styles.big}>Serveur Wassel</Text>
        <Field label="Adresse (sans /api)" value={server} onChangeText={setServer}
          placeholder="http://192.168.1.20:4000" keyboardType="url" />
        <Text style={[styles.muted, { marginBottom: 8 }]}>
          Test local : IP de l'ordinateur, même Wi-Fi, port 4000.
          Émulateur Android : http://10.0.2.2:4000.
          Production plus tard : adresse HTTPS.
        </Text>
        <ErrorText text={error} />
        {!!notice && <Text style={{ color: COLORS.green, fontWeight: '700' }}>{notice}</Text>}
        <BigButton title={busy ? 'Test…' : 'Enregistrer et tester'} disabled={busy}
          onPress={saveAndTest} />
      </Card>

      <Card>
        <Text style={styles.big}>Langue / اللغة</Text>
        <BigButton title="Français" outline={app.lang !== 'fr'}
          onPress={() => app.setLang('fr')} />
        <BigButton title="العربية (libellés principaux)" outline={app.lang !== 'ar'}
          onPress={() => app.setLang('ar')} />
      </Card>

      <Card>
        <Text style={styles.big}>Synchronisation</Text>
        <Text style={[styles.muted, { marginVertical: 8 }]}>
          {pending} action(s) en attente
          {attention ? ` · ${attention} à vérifier (conflit/échec)` : ''}
          {' '}· {app.online ? 'En ligne' : 'Hors ligne'}
        </Text>
        <BigButton title="Voir la file d'attente" outline onPress={() => nav.go('queue')} />
      </Card>

      <BigButton title={t(app.lang, 'logout')} outline color={COLORS.red}
        onPress={() => Alert.alert('Se déconnecter ?',
          pending > 0
            ? `Attention : ${pending} action(s) pas encore synchronisée(s). Elles resteront sur le téléphone et partiront à la prochaine connexion.`
            : undefined,
          [
            { text: 'Annuler', style: 'cancel' },
            { text: 'Se déconnecter', style: 'destructive', onPress: () => app.logout() },
          ])} />
    </ScrollView>
  );
}
