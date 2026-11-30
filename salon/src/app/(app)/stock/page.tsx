import { asc, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { products, staff, stockMovements } from "@/db/schema";
import { requireDesk } from "@/lib/auth";
import { mad, timeLabel } from "@/lib/format";
import { tr } from "@/lib/i18n";
import { isAdmin } from "@/lib/policy";
import { ActionForm } from "@/components/form";
import { moveStock, removeDemoProducts, saveProduct } from "../../actions";

const REASON: Record<string, string> = { sale: "Sale", receive: "Delivery", adjust: "Correction", use: "Used in salon", void: "Cancelled ticket" };

export default async function Stock() {
  const me = await requireDesk();
  const t = tr(me.locale);
  const admin = isAdmin(me.role);
  const list = (await db.select().from(products).orderBy(asc(products.category), asc(products.name))).filter((p) => admin || p.active);
  const moves = await db.select({ m: stockMovements, product: products.name, who: staff.name }).from(stockMovements)
    .innerJoin(products, eq(products.id, stockMovements.productId)).innerJoin(staff, eq(staff.id, stockMovements.staffId))
    .orderBy(desc(stockMovements.createdAt)).limit(25);
  const cats = [...new Set(list.map((p) => p.category))];
  const low = list.filter((p) => p.active && p.qty <= p.lowAt);
  const hasDemo = list.some((p) => p.demo);

  return (
    <>
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <h1 className="h1 mr-auto">{t("Stock")}</h1>
        {low.length > 0 && <span className="pill bg-warn-soft text-warn">{low.length} {t("to reorder")}</span>}
      </div>
      {hasDemo && admin && (
        <form action={removeDemoProducts} className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-warn-soft px-3 py-2 text-sm">
          <span className="flex-1">{t("These are example products so you can try the screens. Remove them when your real list is ready.")}</span>
          <button className="btn btn-sm">{t("Remove the examples")}</button>
        </form>
      )}
      <datalist id="pcats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-4">
          {cats.map((c) => (
            <section key={c} className="card overflow-x-auto">
              <h2 className="eyebrow px-3 pt-3">{c}</h2>
              <table className="tbl mt-1">
                <thead><tr><th>{t("Product")}</th><th className="!text-right">{t("Price")}</th><th className="!text-right">{t("In stock")}</th><th>{t("Movement")}</th></tr></thead>
                <tbody>
                  {list.filter((p) => p.category === c).map((p) => (
                    <tr key={p.id} className={p.active ? "" : "opacity-50"}>
                      <td>
                        <span className="font-semibold">{p.name}</span>{p.demo && <span className="pill ml-2 bg-sunk text-muted">{t("example")}</span>}
                        {admin && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-[13px] text-brand">{t("Edit")}</summary>
                            <ActionForm action={saveProduct} className="mt-2 grid grid-cols-2 gap-2">
                              <input type="hidden" name="id" value={p.id} />
                              <input name="name" required defaultValue={p.name} aria-label={t("Name")} className="field col-span-2" />
                              <input name="category" list="pcats" required defaultValue={p.category} aria-label={t("Category")} className="field" />
                              <input name="price" required inputMode="decimal" defaultValue={mad(p.priceCents)} aria-label={t("Price")} className="field num" />
                              <label className="text-[13px] text-muted">{t("Alert at")}<input name="lowAt" type="number" min={0} defaultValue={p.lowAt} className="field num" /></label>
                              <div className="flex flex-col justify-end gap-1 text-[13px]">
                                <label className="flex items-center gap-1.5"><input type="checkbox" name="forSale" defaultChecked={p.forSale} className="h-5 w-5" />{t("Sold to clients")}</label>
                                <label className="flex items-center gap-1.5"><input type="checkbox" name="active" defaultChecked={p.active} className="h-5 w-5" />{t("Active")}</label>
                              </div>
                              <button className="btn btn-sm col-span-2">{t("Save")}</button>
                            </ActionForm>
                          </details>
                        )}
                      </td>
                      <td className="num text-right">{p.forSale ? mad(p.priceCents) : <span className="text-muted">{t("salon use")}</span>}</td>
                      <td className="num text-right"><span className={`text-base font-bold ${p.qty <= p.lowAt ? "text-crit" : ""}`}>{p.qty}</span></td>
                      <td>
                        <ActionForm action={moveStock} resetOnOk className="flex flex-wrap items-center gap-1.5">
                          <input type="hidden" name="productId" value={p.id} /><input type="hidden" name="sign" value="-" /><input type="hidden" name="note" value="" />
                          <select name="reason" aria-label={t("Movement")} className="h-9 rounded-lg border border-line bg-surface px-1.5 text-[13px]">
                            <option value="use">− {t("Used in salon")}</option><option value="receive">+ {t("Delivery")}</option>{admin && <option value="adjust">− {t("Correction")}</option>}
                          </select>
                          <input name="qty" type="number" min={1} defaultValue={1} aria-label={t("Quantity")} className="num h-9 w-16 rounded-lg border border-line px-2" />
                          <button className="btn btn-sm">{t("OK")}</button>
                        </ActionForm>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ))}
          {!list.length && <p className="card p-5 text-muted">{t("No product yet.")}</p>}
        </div>
        <aside className="min-w-0 space-y-4">
          {admin && (
            <ActionForm action={saveProduct} resetOnOk className="card grid grid-cols-2 gap-2 p-4">
              <h2 className="eyebrow col-span-2">{t("Add a product")}</h2>
              <input name="name" required placeholder={t("Name")} aria-label={t("Name")} className="field col-span-2" />
              <input name="category" list="pcats" required placeholder={t("Category")} aria-label={t("Category")} className="field col-span-2" />
              <label className="text-[13px] text-muted">{t("Price")} MAD<input name="price" required inputMode="decimal" defaultValue="0" className="field num" /></label>
              <label className="text-[13px] text-muted">{t("In stock")}<input name="qty" type="number" min={0} defaultValue={0} className="field num" /></label>
              <label className="text-[13px] text-muted">{t("Alert at")}<input name="lowAt" type="number" min={0} defaultValue={2} className="field num" /></label>
              <label className="flex items-center gap-1.5 self-end pb-2 text-[13px]"><input type="checkbox" name="forSale" defaultChecked className="h-5 w-5" />{t("Sold to clients")}</label>
              <input type="hidden" name="active" value="1" />
              <button className="btn btn-primary col-span-2">{t("Add")}</button>
            </ActionForm>
          )}
          <section className="card p-4">
            <h2 className="eyebrow mb-2">{t("Last movements")}</h2>
            <ul className="divide-y divide-line text-[13px]">
              {moves.map(({ m, product, who }) => (
                <li key={m.id} className="flex justify-between gap-2 py-1.5">
                  <span className="min-w-0"><span className="font-semibold">{product}</span><br /><span className="text-muted">{t(REASON[m.reason])} · {who} · <span className="num">{m.createdAt.toISOString().slice(5, 10).split("-").reverse().join("/")} {timeLabel(m.createdAt)}</span></span></span>
                  <span className={`num shrink-0 font-bold ${m.delta < 0 ? "text-crit" : "text-ok"}`}>{m.delta > 0 ? "+" : ""}{m.delta}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </>
  );
}
