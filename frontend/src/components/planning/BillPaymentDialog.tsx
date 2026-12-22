import { useEffect, useRef, useState } from "react";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import { useAccounts } from "../../hooks/useFinancialQueries";
import { usePayBill } from "../../hooks/useFinancialMutations";
import { MONTH_NAMES } from "../../constants/designSystem";
import { formatCurrency } from "../../utils/formatters";
import { Button } from "../ui/Button";
import { FinancialRequestStatus } from "../ui/FinancialRequestStatus";

export type Bill = { id: number; name: string; amount: number; month: number; year: number };

export function BillPaymentDialog({ bill, close }: { bill: Bill; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const accounts = useAccounts();
  const payment = usePayBill();
  const [accountId, setAccountId] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  async function pay() {
    try {
      const response = await payment.mutateAsync({
        id: bill.id, month: bill.month, year: bill.year,
        account_id: accountId ? Number(accountId) : undefined,
      });
      close();
      toast.success(response.message);
    } catch (err) {
      setError((isAxiosError(err) && err.response?.data?.error) || "Erro ao quitar fatura.");
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="bill-title"
      className="m-auto w-[calc(100%-2rem)] max-w-md rounded-2xl bg-white p-5 text-[#1b2920] shadow-xl backdrop:bg-black/40"
      onCancel={event => { event.preventDefault(); if (!payment.isPending) close(); }}>
      <h3 id="bill-title" className="font-bold">Quitar fatura de {bill.name}</h3>
      <p className="text-sm text-[#64756a]">{MONTH_NAMES[bill.month - 1]} de {bill.year}</p>
      <p className="my-4 rounded-xl bg-[#fbf9f4] p-3 text-sm flex justify-between">
        Valor pendente <strong>{formatCurrency(bill.amount)}</strong>
      </p>
      {accounts.isError ? <FinancialRequestStatus queries={[accounts]} /> : (
        <label className="block text-sm font-semibold">Conta de pagamento
          <select className="bespoke-input mt-1" value={accountId}
            onChange={event => setAccountId(event.target.value)} disabled={accounts.isPending || payment.isPending}>
            <option value="">Manter a conta de cada lançamento</option>
            {accounts.data?.map(account => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </label>
      )}
      <p className="mt-2 text-xs text-[#64756a]">
        {accountId ? "Todas as despesas pendentes desta fatura serão pagas pela conta escolhida, inclusive as vinculadas a outra conta."
          : "As despesas pendentes serão marcadas como pagas. Lançamentos sem conta continuarão sem vínculo."}
      </p>
      {error && <p role="alert" className="text-sm text-[#b33a3a]">{error}</p>}
      <div className="flex justify-end gap-2 mt-5">
        <Button size="sm" variant="outline" onClick={close} disabled={payment.isPending}>Cancelar</Button>
        <Button size="sm" onClick={pay} isLoading={payment.isPending} disabled={accounts.isPending || accounts.isError}>
          Confirmar pagamento
        </Button>
      </div>
    </dialog>
  );
}
