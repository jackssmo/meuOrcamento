ALTER TABLE cards
  ADD COLUMN closing_day SMALLINT CHECK (closing_day BETWEEN 1 AND 31),
  ADD COLUMN due_day SMALLINT CHECK (due_day BETWEEN 1 AND 31),
  ADD CONSTRAINT cards_cycle_pair CHECK ((closing_day IS NULL) = (due_day IS NULL));

-- Keep the original purchase day when February or a last business day moves
-- a later installment across the cutoff. It survives deletion of the first row.
ALTER TABLE transactions ADD COLUMN billing_day SMALLINT CHECK (billing_day BETWEEN 1 AND 31);

UPDATE transactions t SET billing_day = EXTRACT(DAY FROM first_item.date)
FROM transactions first_item
WHERE t.user_id = first_item.user_id AND t.installment_group_id = first_item.installment_group_id
  AND t.type = 'expense' AND t.installments > 1 AND first_item.installment_number = 1
  AND first_item.type = 'expense' AND t.installment_group_id <> ''
  AND date_trunc('month', t.date::timestamp) =
      date_trunc('month', first_item.date::timestamp) + (t.installment_number - 1) * interval '1 month';

-- Inclusive closing day. Null settings leave both offsets at zero.
CREATE FUNCTION card_invoice_month(entry_date date, original_day integer, closing_day integer, due_day integer)
RETURNS date LANGUAGE sql IMMUTABLE AS $$
  SELECT (date_trunc('month', entry_date::timestamp)
    + (CASE WHEN COALESCE(original_day, EXTRACT(DAY FROM entry_date)) > closing_day THEN 1 ELSE 0 END
       + CASE WHEN closing_day >= due_day THEN 1 ELSE 0 END) * interval '1 month')::date
$$;
