import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, AppState, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';

import { Button, KINKO_RED, Row } from '@/components/ui/form';
import { decideAuthorization, getPendingAuthorization, type CardAuthorization } from '@/services/card-authorizations';
import { money } from '@/utils/money';

const POLL_MS = 3000;
/** Without a card nothing can arrive, but one may be approved while the app is open. */
const NO_CARD_POLL_MS = 60_000;

function installmentsText({ plan }: CardAuthorization) {
  const { installments, first_installment_cents: first, installment_cents: other } = plan;
  if (installments === 1 || first === other) return `${installments} x ${money(first)}`;
  return `1 x ${money(first)} + ${installments - 1} x ${money(other)}`;
}

/**
 * Asks the card's owner about a purchase, on any screen: first shows the
 * single-use code to type on Kinko's payment page, then asks yes or no.
 */
export function CardAuthorizationPrompt() {
  const [authorization, setAuthorization] = useState<CardAuthorization | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  /** Goes up around every answer: what was asked before it may show the purchase as still open. */
  const answers = useRef(0);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      let wait = POLL_MS;
      if (AppState.currentState !== 'background') {
        const before = answers.current;
        try {
          const pending = await getPendingAuthorization();
          if (stopped) return;
          if (before === answers.current) setAuthorization(pending.authorization);
          if (!pending.hasCard) wait = NO_CARD_POLL_MS;
        } catch {
          // Offline for a moment: the next round tries again.
        }
      }
      if (!stopped) timer = setTimeout(poll, wait);
    }
    poll();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, []);

  const decide = useCallback(async (id: string, decision: 'approve' | 'deny') => {
    answers.current += 1;
    setBusy(true);
    try {
      await decideAuthorization(id, decision);
      setResult(decision === 'approve' ? 'Purchase authorized. The store has been told.' : 'Purchase refused. Nothing was charged.');
    } catch (error) {
      setResult((error as Error).message);
    } finally {
      answers.current += 1;
      setBusy(false);
      setAuthorization(null);
    }
  }, []);

  if (!authorization && !result) return null;

  return (
    <Modal transparent animationType="fade" visible>
      <View style={styles.backdrop}>
        <ScrollView style={styles.sheet} contentContainerStyle={styles.content}>
          {result ? (
            <>
              <Text accessibilityRole="alert" style={styles.title}>
                {result}
              </Text>
              <Button label="Close" onPress={() => setResult(null)} />
            </>
          ) : (
            authorization && <Request authorization={authorization} busy={busy} onDecide={decide} />
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

type RequestProps = {
  authorization: CardAuthorization;
  busy: boolean;
  onDecide: (id: string, decision: 'approve' | 'deny') => void;
};

function Request({ authorization: a, busy, onDecide }: RequestProps) {
  if (a.code) {
    return (
      <>
        <Text style={styles.title}>Your purchase code</Text>
        <Text style={styles.muted}>
          {a.merchant_name} · {money(a.amount_cents)}
        </Text>
        <Text testID="purchase-code" selectable style={styles.code}>
          {a.code.slice(0, 3)} {a.code.slice(3)}
        </Text>
        <Text>Type it on Kinko&apos;s secure payment page. It works once, for 1 minute.</Text>
        <Text style={styles.small}>Don&apos;t send this code to anyone. Kinko never asks for it by phone, email or message.</Text>
        <Button label="It's not me, cancel" secondary disabled={busy} onPress={() => onDecide(a.id, 'deny')} />
      </>
    );
  }

  const { plan, terms } = a;
  return (
    <>
      <Text style={styles.title}>Payment requested by {a.merchant_name}</Text>
      <Row label="Order" value={a.description} />
      <Row label="Order amount" value={money(a.amount_cents)} />
      <Row label="Payment method" value={`Credit card, ${plan.installments}x`} />
      <Row label="Installments" value={`${installmentsText(a)}\n${plan.interest_cents > 0 ? 'with interest' : 'without interest'}`} />
      {plan.interest_cents > 0 && <Row label="Interest" value={money(plan.interest_cents)} />}
      <Row label="Total you pay" value={money(plan.total_cents)} />
      <Row label="Available card limit" value={money(a.available_cents)} />
      <Text style={styles.small}>
        If an invoice is not paid by its due date, it gets a {terms.late_fee_bps / 100}% late fee plus {terms.monthly_rate_bps / 100}% interest a
        month, charged by the day, and the card is blocked until you pay. After {terms.block_after_days} days your account is blocked too.
      </Text>
      {!a.within_limit && <Text style={styles.error}>This purchase is larger than your available card limit.</Text>}
      <Text style={styles.question}>Authorize this purchase on your credit card?</Text>
      {busy ? (
        <ActivityIndicator color={KINKO_RED} />
      ) : (
        <>
          <Button label="Yes, authorize" disabled={!a.within_limit} onPress={() => onDecide(a.id, 'approve')} />
          <Button label="No" secondary onPress={() => onDecide(a.id, 'deny')} />
        </>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'center', padding: 20, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { flexGrow: 0, borderRadius: 16, backgroundColor: '#fff' },
  content: { padding: 20, gap: 12 },
  title: { fontSize: 18, fontWeight: 'bold' },
  question: { fontSize: 15, fontWeight: '700' },
  muted: { color: '#6b7280', fontSize: 14 },
  small: { color: '#6b7280', fontSize: 12 },
  code: { fontSize: 36, fontWeight: 'bold', textAlign: 'center', letterSpacing: 4, paddingVertical: 12, backgroundColor: '#f3f4f6' },
  error: { backgroundColor: '#FFF5F5', color: KINKO_RED, padding: 10, borderRadius: 10 },
});
