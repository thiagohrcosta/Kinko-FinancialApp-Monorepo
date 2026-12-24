/** max_installments → what the store reads. 0 turns the card off. */
export const CARD_CHOICES: [number, string][] = [
  [0, "Don't accept it"],
  [1, "Accept it, one payment only"],
  ...Array.from({ length: 11 }, (_, i): [number, string] => [i + 2, `Accept it, up to ${i + 2} installments`]),
];
