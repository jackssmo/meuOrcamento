import { PDFDocument, StandardFonts, rgb, type PDFPage } from "pdf-lib";
import { formatCurrency, formatDate } from "../../utils/formatters";
import { displayName } from "../../utils/transactionDisplay";
import { money, percent, rangeLabel, rateChange, saved, savingsRate, signedMoney, type Report } from "../../utils/advancedReport";

export async function makePdf(report: Report, filters: string) {
  const pdf = await PDFDocument.create();
  pdf.setTitle("Meu Orçamento · Relatório financeiro");
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const supported = new Set(regular.getCharacterSet());
  const green = rgb(0.13, 0.39, 0.27);
  const ink = rgb(0.11, 0.18, 0.14);
  const muted = rgb(0.34, 0.42, 0.37);
  const pale = rgb(0.94, 0.96, 0.94);
  const { primary, comparison } = report;
  const range = rangeLabel(primary.range) + "   /   Comparação com " + rangeLabel(comparison.range);
  let page: PDFPage;
  let y = 0;

  function text(value: string, x: number, width: number, size = 9, strong = false, color = ink, right = false) {
    const font = strong ? bold : regular;
    const measure = (s: string) => font.widthOfTextAtSize(s, size);
    let line = Array.from(value.normalize("NFC").replace(/\s+/g, " "), ch =>
      supported.has(ch.codePointAt(0)!) ? ch : "?").join("");
    if (measure(line) > width) {
      while (line.length && measure(line + "...") > width) line = line.slice(0, -1);
      line += "...";
    }
    page.drawText(line, { x: right ? x + width - measure(line) : x, y, size, font, color });
  }

  function newPage() {
    page = pdf.addPage([595, 842]);
    y = 799;
    text("Meu Orçamento", 36, 200, 16, true, green);
    text("RELATÓRIO FINANCEIRO", 330, 229, 10, true, muted, true);
    y -= 22;
    text(range, 36, 523, 10, true);
    y -= 16;
    text(filters, 36, 523, 9, false, muted);
    y -= 32;
  }

  function title(label: string) {
    if (y < 120) newPage();
    text(label, 36, 523, 12, true, green);
    y -= 20;
  }

  function table(label: string, headers: string[], widths: number[], rows: string[][]) {
    function row(values: string[], header: boolean) {
      if (header) page.drawRectangle({ x: 36, y: y - 5, width: 523, height: 18, color: pale });
      let x = 36;
      values.forEach((cell, i) => {
        text(cell, x + 4, widths[i] - 8, 8, header, header ? muted : ink, i > 0);
        x += widths[i];
      });
      y -= 18;
    }
    title(label);
    row(headers, true);
    if (!rows.length) row(["Sem lançamentos neste período."], false);
    for (const values of rows) {
      if (y < 58) {
        newPage();
        title(label + " (continuação)");
        row(headers, true);
      }
      row(values, false);
    }
    y -= 13;
  }

  newPage();
  const a = primary.total, b = comparison.total;
  table("Resumo", ["Período", "Receitas", "Despesas", "Resultado", "Economia", "Patrimônio"],
    [83, 95, 95, 95, 63, 92], [
      ["Principal", money(a.income), money(a.expense), money(saved(a)), percent(savingsRate(a)), money(primary.closing)],
      ["Comparação", money(b.income), money(b.expense), money(saved(b)), percent(savingsRate(b)), money(comparison.closing)],
      ["Diferença", signedMoney(a.income - b.income), signedMoney(a.expense - b.expense), signedMoney(saved(a) - saved(b)),
        rateChange(a, b), primary.closing === null || comparison.closing === null ? "—" : signedMoney(primary.closing - comparison.closing)],
    ]);
  title("Receitas e despesas");
  const max = Math.max(a.income, a.expense, b.income, b.expense, 1);
  for (const [i, amount] of [a.income, a.expense, b.income, b.expense].entries()) {
    text((i < 2 ? "Principal" : "Comparação") + (i % 2 ? " · Despesas" : " · Receitas"), 36, 125, 9);
    page!.drawRectangle({ x: 165, y: y - 1, width: 268 * amount / max, height: 9, color: i % 2 ? rgb(0.75, 0.4, 0.31) : green });
    text(money(amount), 435, 124, 9, true, ink, true);
    y -= 17;
  }
  y -= 5;
  text("Patrimônio financeiro até " + formatDate(report.today) + " · Saldos iniciais e movimentos realizados da conta, inclusive transferências.", 36, 523, 8, false, muted);
  y -= 13;
  text("O cartão filtra os lançamentos por data de compra ou parcela. Economia sem receita é indicada por um traço.", 36, 523, 8, false, muted);
  y -= 25;
  for (const [label, series] of [["Principal", primary], ["Comparação", comparison]] as const) {
    table(label + " · " + rangeLabel(series.range), ["Período", "Receitas", "Despesas", "Resultado", "Economia", "Patrimônio"],
      [68, 96, 96, 96, 67, 100], series.points.map(p =>
        [p.label, money(p.income), money(p.expense), money(saved(p)), percent(savingsRate(p)), money(p.wealth)]));
  }
  for (const [label, rows] of [["Despesas por categoria", report.categories], ["Despesas por cartão", report.cards]] as const) {
    table(label, ["Nome", "Principal", "Comparação"], [245, 139, 139], rows.map(row =>
      [rows === report.categories ? displayName(row.name) : row.name, money(row.primary.expense), money(row.comparison.expense)]));
  }
  table("Movimentações por conta", ["Conta", "Receitas", "Despesas", "Receitas comp.", "Despesas comp."],
    [137, 96, 96, 97, 97], report.accounts.map(r =>
      [r.name, money(r.primary.income), money(r.primary.expense), money(r.comparison.income), money(r.comparison.expense)]));
  table("10 maiores despesas do período principal", ["Descrição", "Data", "Categoria", "Conta / cartão", "Valor"],
    [144, 62, 95, 125, 97], report.largest.map((r, i) => [
      (i + 1) + ". " + r.description, formatDate(r.date), displayName(r.category),
      [r.account, r.card].filter(Boolean).join(" / ") || "—", formatCurrency(r.amount),
    ]));
  for (const [label, series] of [["Principal", primary], ["Comparação", comparison]] as const) {
    const categoryRows = series.points.flatMap(p => [...p.categories].map(([key, amount]) =>
      [p.label, displayName(key), money(amount)]));
    if (categoryRows.length) table(label + " · Evolução dos gastos por categoria", ["Período", "Categoria", "Despesas"],
      [90, 284, 149], categoryRows);
  }
  const pages = pdf.getPages();
  pages.forEach((p, i) => {
    page = p;
    y = 28;
    text("Meu Orçamento · " + formatDate(report.today), 36, 260, 8, false, muted);
    text("Página " + (i + 1) + " de " + pages.length, 360, 199, 8, false, muted, true);
  });
  return pdf.save();
}

export async function exportReport(report: Report, filters: string) {
  const bytes = await makePdf(report, filters);
  const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "application/pdf" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "relatorio-" + report.params.start + "-" + report.params.end + ".pdf";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
