import { Transaction } from '../models/Transaction';
import type { Schedule } from '../repositories/RecurrenceRepository';
import { TransactionRepository } from '../repositories/TransactionRepository';
import { transactionSchema, transactionUpdateSchema } from '../validators/transaction.schema';
import { getMonthlyOccurrenceDate } from '../utils/recurrenceDate';
import { splitAmountInCents, toCents } from '../utils/money';
import { randomUUID } from 'node:crypto';

function belongsToUser(transactionUserId: unknown, userId: number): boolean {
    return transactionUserId === userId
        || (typeof transactionUserId === 'string' && transactionUserId === String(userId));
}

function requireSeriesId(transaction: Transaction): void {
    if (!transaction.installment_group_id?.trim()) {
        throw new Error('Série sem identificador. Altere ou exclua apenas este lançamento.');
    }
}

export class TransactionService {
    constructor(private transactionRepository: TransactionRepository) { }

    private async validateAccount(userId: number, id?: number | null) {
        if (id != null && !await this.transactionRepository.accountBelongsToUser(userId, id)) {
            throw new Error('Selecione uma conta financeira sua.');
        }
    }

    async createTransaction(userId: number, data: Omit<Transaction, 'id' | 'user_id' | 'created_at'> & Omit<Schedule, 'recurrence_end_date'>): Promise<Transaction> {
        const parsed = transactionSchema.safeParse(data);
        if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Dados da transação inválidos.');
        const { description, amount, type, category, date, installments, is_fixed, account_id, card, is_paid } = parsed.data;
        await this.validateAccount(userId, account_id);
        if (card && !(await this.transactionRepository.cardBelongsToUser(userId, card))) {
            throw new Error('O cartão selecionado não pertence à sua conta.');
        }
        // Old clients send is_fixed without a frequency for 12 monthly salaries.
        const occurrenceCount = parsed.data.frequency ? 1 : is_fixed ? 12
            : type === 'expense' ? installments : 1;
        const isInstallment = !is_fixed && occurrenceCount > 1;
        const installmentAmountsInCents = isInstallment
            ? splitAmountInCents(amount, occurrenceCount)
            : Array.from({ length: occurrenceCount }, () => toCents(amount));
        const firstDate = new Date(date);
        firstDate.setUTCHours(0, 0, 0, 0);
        if (Number.isNaN(firstDate.getTime())) {
            throw new Error("A data da transação é inválida.");
        }
        const newTransactions: Transaction[] = [];
        const installmentGroupId = is_fixed || occurrenceCount > 1 ? randomUUID() : null;

        for (let occurrence = 0; occurrence < occurrenceCount; occurrence += 1) {
            // Rent and subscriptions keep their calendar day, even on weekends.
            const transactionDate = getMonthlyOccurrenceDate(firstDate, occurrence, !is_fixed || type === 'income');
            const descriptionWithOccurrence = occurrenceCount > 1
                ? `${description} (${occurrence + 1}/${occurrenceCount})`
                : description;
            newTransactions.push({
                user_id: userId,
                description: descriptionWithOccurrence,
                amount: (installmentAmountsInCents[occurrence] ?? 0) / 100,
                type,
                category,
                date: transactionDate.toISOString().substring(0, 10),
                is_fixed: Boolean(is_fixed),
                installments: occurrenceCount,
                installment_number: occurrence + 1,
                billing_day: isInstallment ? firstDate.getUTCDate() : null,
                installment_group_id: installmentGroupId,
                recurrence_end_date: parsed.data.recurrence_end_date ?? null,
                account_id,
                card: type === 'expense' ? card ?? null : null,
                is_paid: type === 'income' || (occurrence === 0 && is_paid),
            });
        }
        const created = await this.transactionRepository.createMany(newTransactions, is_fixed ? parsed.data : undefined);
        return created[0] as Transaction;
    }

    async updateTransaction(
        id: number,
        userId: number,
        data: Omit<Transaction, 'id' | 'user_id' | 'created_at'>,
        updateSeries = false,
    ): Promise<Transaction> {

        const existingTransaction = await this.transactionRepository.findById(id);

        if (!existingTransaction) {
            throw new Error('Transação não encontrada.');
        }

        if (!belongsToUser(existingTransaction.user_id, userId)) {
            throw new Error('Acesso negado. Você não tem permissão para alterar esta transação.');
        }

        const parsed = transactionUpdateSchema.safeParse(data);
        if (!parsed.success) throw new Error(parsed.error.issues[0]?.message ?? 'Dados da transação inválidos.');
        await this.validateAccount(userId, parsed.data.account_id);
        if (
            parsed.data.card &&
            parsed.data.card !== existingTransaction.card &&
            !(await this.transactionRepository.cardBelongsToUser(userId, parsed.data.card))
        ) {
            throw new Error('O cartão selecionado não pertence à sua conta.');
        }

        const updatedTransaction: Transaction = {
            id,
            user_id: userId,
            ...parsed.data,
            card: parsed.data.type === 'expense' ? (parsed.data.card === undefined ? existingTransaction.card ?? null : parsed.data.card) : null,
            is_paid: parsed.data.type === 'income' || (data.is_paid ?? Boolean(existingTransaction.is_paid)),
            date: parsed.data.date.toISOString().substring(0, 10),
        };

        const isInstallmentExpense =
            existingTransaction.type === 'expense' &&
            !existingTransaction.is_fixed &&
            (existingTransaction.installments ?? 1) > 1;

        if (isInstallmentExpense && updatedTransaction.type !== 'expense') {
            throw new Error('Uma parcela de despesa não pode ser convertida em receita.');
        }
        if (existingTransaction.is_fixed && updatedTransaction.type !== existingTransaction.type) {
            throw new Error('O tipo de uma recorrência não pode ser alterado.');
        }
        if ((isInstallmentExpense || existingTransaction.is_fixed) && updateSeries) {
            requireSeriesId(existingTransaction);
            const end = existingTransaction.recurrence_end_date;
            const endDate = end instanceof Date ? end.toISOString().slice(0, 10) : end;
            if (existingTransaction.is_fixed && endDate && String(updatedTransaction.date) > endDate) {
                throw new Error('A nova data ultrapassa o encerramento da recorrência.');
            }
            await this.transactionRepository.updateSeries(
                existingTransaction,
                updatedTransaction,
            );
        } else {
            await this.transactionRepository.update(id, updatedTransaction);
        }

        return { ...updatedTransaction, is_fixed: Boolean(existingTransaction.is_fixed),
            installments: existingTransaction.installments ?? 1, account_id: parsed.data.account_id === undefined
            ? existingTransaction.account_id ?? null : parsed.data.account_id };
    }

    async togglePaymentStatus(id: number, userId: number, isPaid?: boolean): Promise<{ id: number; is_paid: boolean }> {
        const existingTransaction = await this.transactionRepository.findById(id);

        if (!existingTransaction) {
            throw new Error('Transação não encontrada.');
        }

        if (!belongsToUser(existingTransaction.user_id, userId)) {
            throw new Error('Acesso negado. Você não tem permissão para alterar esta transação.');
        }

        if (existingTransaction.type === 'income') {
            throw new Error('O status de pagamento se aplica apenas a despesas.');
        }
        const newStatus = await this.transactionRepository.updatePaymentStatus(id, userId, isPaid);
        return { id, is_paid: newStatus };
    }

    async deleteTransaction(
        id: number,
        userId: number,
        deleteSeries = false,
    ): Promise<{ deletedRecurrence: boolean; deletedSeries: boolean }> {
        const existingTransaction = await this.transactionRepository.findById(id);

        if (!existingTransaction) {
            throw new Error('Transação não encontrada.');
        }

        if (!belongsToUser(existingTransaction.user_id, userId)) {
            throw new Error('Acesso negado. Você não tem permissão para excluir esta transação.');
        }

        const recurring = Boolean(existingTransaction.is_fixed);
        const installment = existingTransaction.type === 'expense' && !recurring && (existingTransaction.installments ?? 1) > 1;
        if (deleteSeries && (recurring || installment)) requireSeriesId(existingTransaction);
        if (recurring && deleteSeries) {
            await this.transactionRepository.deleteRecurringFromOccurrence(userId, existingTransaction);
        } else if (installment && deleteSeries) {
            await this.transactionRepository.deleteInstallmentSeries(userId, existingTransaction);
        } else {
            await this.transactionRepository.delete(id, userId);
        }

        return { deletedRecurrence: recurring && deleteSeries, deletedSeries: installment && deleteSeries };
    }

    async getTransactionSummary(userId: number, month?: number, year?: number) {
        return await this.transactionRepository.getSummary(userId, month, year);
    }

    async getTransactionsByUserId(userId: number, options: Parameters<TransactionRepository['findByUserId']>[1]) {
        return await this.transactionRepository.findByUserId(userId, options);
    }
}
