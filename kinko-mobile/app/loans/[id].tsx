import { useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Check, ConfirmButton, LoadState, Message, Row } from '@/components/ui/form';
import { useAction } from '@/hooks/use-action';
import { useFocusedData } from '@/hooks/use-focused-data';
import {
  acceptLoan,
  getLoan,
  LOAN_KINDS,
  LOAN_STATUSES,
  payInstallment,
  payOffLoan,
  refuseLoan,
  setLoanAutopay,
  type Installment,
  type LoanDetails,
  type SchedulePart,
} from '@/services/loans';
import { day, dayAndTime } from '@/utils/dates';
import { money, percent } from '@/utils/money';

const AUTOPAY = 'Debit each installment from my account on its due date, when I have the balance.';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {title}
      </Text>
      {children}
    </View>
  );
}

function Costs({ loan }: { loan: LoanDetails }) {
  const first = loan.settles_first_cents ?? 0;
  return (
    <Card title="Costs">
      <Row label="Loan" value={money(loan.principal_cents)} />
      {first > 0 ? (
        <>
          <Row label="Pays first what is overdue or below zero" value={money(first)} />
          <Row label="Left for you to use" value={money(loan.principal_cents - first)} />
        </>
      ) : null}
      <Row label="Installments" value={`${loan.months} x ${money(loan.installment_cents)}`} />
      <Row label="Interest" value={`${percent(loan.monthly_rate_bps)} a month · ${money(loan.interest_cents)}`} />
      <Row label="Total to pay" value={money(loan.total_cents)} />
      <Row label="If an installment is late" value={`${percent(loan.terms.late_fee_bps)} once, plus ${percent(loan.terms.late_monthly_rate_bps)} a month by the day`} />
      {loan.status === 'active' ? <Row label="Principal left" value={money(loan.outstanding_cents)} /> : null}
      <Row label="Your balance" value={money(loan.balance_cents)} />
    </Card>
  );
}

type Actions = { busy: boolean; run: (change: () => Promise<string>) => void };

function Offer({ loan, busy, run }: { loan: LoanDetails } & Actions) {
  const [autopay, setAutopay] = useState(true);
  const [agreed, setAgreed] = useState(false);
  const amount = money(loan.principal_cents);
  return (
    <Card title="Your answer">
      <Text style={styles.muted}>This offer is valid until {dayAndTime(loan.offer_expires_at!)}.</Text>
      <Check label={AUTOPAY} checked={autopay} onChange={setAutopay} />
      <Check label="I read the installments, the total and what a late payment costs." checked={agreed} onChange={setAgreed} />
      <ConfirmButton
        label={`Accept this loan: ${amount}`}
        question={`Accept this loan of ${amount}?`}
        confirm="Yes, accept"
        disabled={!agreed}
        busy={busy}
        onConfirm={() =>
          run(async () => {
            await acceptLoan(loan.id, autopay);
            return `Loan paid out: ${amount}. Anything overdue or below zero was paid from it first.`;
          })
        }
      />
      <Refuse id={loan.id} label="Refuse this offer" busy={busy} run={run} />
    </Card>
  );
}

function Refuse({ id, label, busy, run }: { id: string; label: string } & Actions) {
  return (
    <ConfirmButton
      label={label}
      question={`${label}?`}
      confirm="Yes, I'm sure"
      secondary
      busy={busy}
      onConfirm={() =>
        run(async () => {
          await refuseLoan(id);
          return 'You said no. Nothing was charged.';
        })
      }
    />
  );
}

function Pay({ loan, unpaid, busy, run }: { loan: LoanDetails; unpaid: Installment[] } & Actions) {
  const [next] = unpaid;
  const due = next.amount_cents + next.late_charges_cents;
  const payoff = unpaid.length > 1 ? loan.payoff_cents : null;
  return (
    <Card title="Pay">
      <Text style={styles.muted}>From your account balance, never from the overdraft.</Text>
      {/* The key closes an open question when the amount or the installment changes. */}
      <ConfirmButton
        key={`${next.number}:${due}`}
        label={`Pay installment ${next.number}: ${money(due)}`}
        question={`Pay installment ${next.number}, ${money(due)}, from your account?`}
        confirm={`Yes, pay ${money(due)}`}
        busy={busy}
        onConfirm={() =>
          run(async () => {
            await payInstallment(loan.id, next.number, due);
            return `Installment ${next.number} is paid: ${money(due)}.`;
          })
        }
      />
      {payoff !== null ? (
        <ConfirmButton
          key={payoff}
          label={`Pay everything: ${money(payoff)}`}
          question={`Pay ${money(payoff)} and finish this loan?`}
          confirm={`Yes, pay ${money(payoff)}`}
          secondary
          busy={busy}
          onConfirm={() =>
            run(async () => {
              await payOffLoan(loan.id, payoff);
              return 'Your loan is paid off.';
            })
          }
        />
      ) : null}
      <Text style={styles.muted}>{loan.autopay ? 'Automatic debit is on: each installment is paid on its due date, when you have the balance.' : 'Automatic debit is off.'}</Text>
      <Button
        label={loan.autopay ? 'Turn automatic debit off' : 'Turn automatic debit on'}
        secondary
        busy={busy}
        onPress={() =>
          run(async () => {
            const { autopay } = await setLoanAutopay(loan.id, !loan.autopay);
            return `Automatic debit is ${autopay ? 'on' : 'off'}.`;
          })
        }
      />
    </Card>
  );
}

function Schedule({ title, parts }: { title: string; parts: (SchedulePart & Partial<Installment>)[] }) {
  return (
    <Card title={title}>
      {parts.map((p) => {
        const late = p.late_charges_cents ?? 0;
        return (
          <View key={p.number} style={styles.part}>
            <View>
              <Text style={styles.partDue}>
                {p.number}. {day(p.due_on)}
              </Text>
              <Text style={styles.small}>{money(p.interest_cents)} of interest</Text>
              {late > 0 ? <Text style={styles.late}>{money(late)} late charges</Text> : null}
            </View>
            <View style={styles.partRight}>
              <Text style={styles.partAmount}>{money(p.paid_cents ?? p.amount_cents + late)}</Text>
              {p.status ? <Text style={[p.status === 'overdue' ? styles.late : styles.small, styles.partStatus]}>{p.status}</Text> : null}
            </View>
          </View>
        );
      })}
    </Card>
  );
}

export default function LoanScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data: loan, error, reload } = useFocusedData(useCallback(() => getLoan(id), [id]));
  const { busy, result, run } = useAction();
  const { bottom } = useSafeAreaInsets();
  const scroll = useRef<ScrollView>(null);

  if (loan === null) {
    return (
      <View style={styles.container}>
        <LoadState error={error} onRetry={reload} />
      </View>
    );
  }

  const actions: Actions = {
    busy,
    run: async (change) => {
      await run(change);
      scroll.current?.scrollTo({ y: 0 }); // the message is at the top
      await reload(); // after a refusal too: the amount on screen may be the reason
    },
  };
  const unpaid = loan.installments.filter((i) => i.status !== 'paid');
  const parts = loan.schedule ?? loan.installments;

  return (
    <ScrollView ref={scroll} contentContainerStyle={[styles.container, { paddingBottom: bottom + 24 }]}>
      <View>
        <Text accessibilityRole="header" style={styles.heading}>
          {loan.purpose}
        </Text>
        <Text style={styles.muted}>
          {LOAN_KINDS[loan.kind]} · {LOAN_STATUSES[loan.status]}
        </Text>
      </View>
      {result ? <Message kind={result.kind}>{result.message}</Message> : null}
      {error !== null ? <Message kind="error">{error}</Message> : null}
      <Costs loan={loan} />
      {loan.reason ? (
        <Card title="Why Kinko said no">
          <Text>{loan.reason}</Text>
        </Card>
      ) : null}
      {loan.status === 'offered' ? <Offer loan={loan} {...actions} /> : null}
      {loan.status === 'requested' ? (
        <Card title="In review">
          <Text style={styles.muted}>You&apos;ll see the answer here. Nothing is charged until you accept.</Text>
          <Refuse id={loan.id} label="Cancel my request" {...actions} />
        </Card>
      ) : null}
      {loan.status === 'active' && unpaid.length > 0 ? <Pay loan={loan} unpaid={unpaid} {...actions} /> : null}
      {parts.length > 0 ? <Schedule title={loan.schedule ? 'Installments, if you accept today' : 'Installments'} parts={parts} /> : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 20, gap: 14 },
  heading: { fontSize: 20, fontWeight: 'bold' },
  card: { backgroundColor: '#fff', borderRadius: 16, padding: 18, gap: 8, shadowColor: '#000', shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  title: { fontSize: 16, fontWeight: '700' },
  muted: { color: '#6b7280', fontSize: 14 },
  small: { color: '#6b7280', fontSize: 12 },
  late: { color: '#b91c1c', fontSize: 12, fontWeight: '600' },
  part: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: '#f3f4f6' },
  partDue: { fontSize: 14, fontWeight: '600' },
  partStatus: { textTransform: 'capitalize' },
  partRight: { alignItems: 'flex-end' },
  partAmount: { fontSize: 14, fontWeight: '700' },
});
