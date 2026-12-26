import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useCallback, useState, type ComponentProps } from 'react';
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LoadState, Message } from '@/components/ui/form';
import { useFocusedData } from '@/hooks/use-focused-data';
import { useOnReturn } from '@/hooks/use-on-return';
import { getTransactions, type Transaction } from '@/services/get-transactions';
import { addMonths, currentMonth, dayHeading, monthLabel, time } from '@/utils/dates';
import { money } from '@/utils/money';
import { getIconForTransaction, getTransactionTitle } from '@/utils/transactions';

const FILTERS = [
  { key: 'all', label: 'All' },
  { key: 'credit', label: 'Income' },
  { key: 'debit', label: 'Expenses' },
] as const;

type Filter = (typeof FILTERS)[number]['key'];

function groupByDay(transactions: Transaction[]) {
  const days = new Map<string, Transaction[]>();
  for (const transaction of transactions) {
    const heading = dayHeading(transaction.created_at);
    const day = days.get(heading);
    if (day) day.push(transaction);
    else days.set(heading, [transaction]);
  }
  return [...days];
}

function Item({ transaction }: { transaction: Transaction }) {
  const isCredit = transaction.entry_type === 'credit';
  const color = isCredit ? '#16a34a' : '#dc2626';
  return (
    <View style={styles.transactionItem}>
      <View style={styles.transactionLeft}>
        <View style={[styles.iconCircle, { backgroundColor: `${color}20` }]}>
          <MaterialIcons name={getIconForTransaction(transaction) as ComponentProps<typeof MaterialIcons>['name']} size={22} color={color} />
        </View>
        <View style={styles.transactionText}>
          <Text style={styles.transactionName} numberOfLines={2}>
            {getTransactionTitle(transaction)}
          </Text>
          <Text style={styles.transactionDate}>{time(transaction.created_at)} UTC</Text>
        </View>
      </View>
      <Text style={[styles.transactionAmount, { color }]}>
        {isCredit ? '+' : '-'}
        {money(transaction.amount_cents, transaction.currency)}
      </Text>
    </View>
  );
}

function List({ transactions, filter }: { transactions: Transaction[]; filter: Filter }) {
  const shown = filter === 'all' ? transactions : transactions.filter((t) => t.entry_type === filter);
  if (shown.length === 0) {
    return (
      <View style={styles.centerContainer}>
        <MaterialIcons name="receipt-long" size={48} color="#ccc" />
        <Text style={styles.emptyText}>No transactions this month</Text>
      </View>
    );
  }
  return groupByDay(shown).map(([heading, items]) => (
    <View key={heading}>
      <Text style={styles.dateLabel}>{heading}</Text>
      {items.map((t) => (
        <Item key={t.id} transaction={t} />
      ))}
    </View>
  ));
}

export default function TransactionsScreen() {
  const { top } = useSafeAreaInsets();
  // The app can stay open across the end of a month, so today is read again on every return.
  const [current, setCurrent] = useState(currentMonth);
  const [chosen, setChosen] = useState<string | null>(null);
  useOnReturn(useCallback(() => setCurrent(currentMonth()), []));
  const [filter, setFilter] = useState<Filter>('all');
  const month = chosen ?? current;
  const { data, error, reload } = useFocusedData(useCallback(() => getTransactions(month), [month]));
  const isCurrent = month === current;

  return (
    <View style={styles.container}>
      <View style={[styles.header, { paddingTop: top + 16 }]}>
        <Text accessibilityRole="header" style={styles.headerTitle}>
          Statement
        </Text>
      </View>

      <View style={styles.filterTabs}>
        {FILTERS.map(({ key, label }) => (
          <TouchableOpacity
            key={key}
            accessibilityRole="tab"
            accessibilityState={{ selected: filter === key }}
            style={[styles.filterTab, filter === key && styles.filterTabActive]}
            onPress={() => setFilter(key)}>
            <Text style={[styles.filterTabText, filter === key && styles.filterTabTextActive]}>{label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.monthNavigation}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous month" onPress={() => setChosen(addMonths(month, -1))} style={styles.navButton}>
          <MaterialIcons name="chevron-left" size={24} color="#666" />
        </TouchableOpacity>
        <Text style={styles.monthLabel}>{monthLabel(month)}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Next month"
          accessibilityState={{ disabled: isCurrent }}
          onPress={() => setChosen(addMonths(month, 1) === current ? null : addMonths(month, 1))}
          disabled={isCurrent}
          style={[styles.navButton, isCurrent && styles.navButtonDisabled]}>
          <MaterialIcons name="chevron-right" size={24} color={isCurrent ? '#ccc' : '#666'} />
        </TouchableOpacity>
      </View>

      <ScrollView style={styles.transactionsList} contentContainerStyle={styles.bottomPadding} showsVerticalScrollIndicator={false}>
        {data === null ? (
          <LoadState error={error} onRetry={reload} />
        ) : (
          <>
            {error !== null ? <Message kind="error">{error}</Message> : null}
            <List transactions={data} filter={filter} />
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  header: {
    paddingHorizontal: 20,
    paddingVertical: 16,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#000',
  },
  filterTabs: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  filterTab: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
    alignItems: 'center',
  },
  filterTabActive: {
    borderBottomColor: '#d01c1c',
  },
  filterTabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#999',
  },
  filterTabTextActive: {
    color: '#d01c1c',
  },
  monthNavigation: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    marginBottom: 8,
  },
  navButton: {
    padding: 8,
  },
  navButtonDisabled: {
    opacity: 0.5,
  },
  monthLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000',
  },
  transactionsList: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  dateLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#999',
    marginTop: 16,
    marginBottom: 12,
    textTransform: 'uppercase',
  },
  transactionItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 8,
    borderRadius: 12,
  },
  transactionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    gap: 12,
  },
  transactionText: {
    flex: 1,
    paddingRight: 8,
  },
  iconCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  transactionName: {
    fontSize: 14,
    fontWeight: '600',
    color: '#000',
  },
  transactionDate: {
    fontSize: 12,
    color: '#999',
    marginTop: 2,
  },
  transactionAmount: {
    fontSize: 14,
    fontWeight: '700',
  },
  centerContainer: {
    paddingVertical: 80,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 14,
    color: '#999',
    marginTop: 8,
  },
  bottomPadding: {
    paddingBottom: 20,
  },
});
