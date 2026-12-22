type Request = {
  isError: boolean;
  refetch: () => Promise<unknown>;
};

export function FinancialRequestStatus({ queries }: { queries: Request[] }) {
  const failed = queries.filter(query => query.isError);
  return (
    <div role="status" className="p-6 text-center text-sm text-[#64756a]">
      {failed.length ? (
        <>
          Não foi possível carregar os dados.{" "}
          <button type="button" className="font-semibold underline"
            onClick={() => failed.forEach(query => void query.refetch())}>
            Tentar novamente
          </button>
        </>
      ) : "Carregando…"}
    </div>
  );
}
