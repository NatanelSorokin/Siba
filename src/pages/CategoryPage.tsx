import { Check, ChevronDown, ChevronLeft, Minus, Plus, Search, X, ZoomIn } from 'lucide-react';
import { type ReactNode, useEffect, useMemo, useRef, useState } from 'react';
import { formatPrice, priceLines, useCart } from '../cart';
import { productsIn, sellables, stockLeft } from '../catalog';
import CartIcon from '../components/CartIcon';
import SmartImage from '../components/SmartImage';
import { useContent } from '../content/store';
import type { Product } from '../content/types';
import { telHref } from '../legal/business';
import { navigate } from '../useRoute';
import NotFound from './NotFound';

type OnAdd = (product: Product, qty: number) => void;

/* ------------------------------------------------------------------ */
/* Filters and sorting                                                 */
/* ------------------------------------------------------------------ */

const PRICE_RANGES = [
  { id: 'to20', label: 'עד ₪20', min: 0, max: 20 },
  { id: '20to50', label: '₪20 עד ₪50', min: 20, max: 50 },
  { id: '50to100', label: '₪50 עד ₪100', min: 50, max: 100 },
  { id: 'over100', label: 'מעל ₪100', min: 100, max: Infinity },
];

const SORTS = [
  { id: 'featured', label: 'מומלץ' },
  { id: 'newest', label: 'החדש ביותר' },
  { id: 'price-asc', label: 'מחיר: מהנמוך לגבוה' },
  { id: 'price-desc', label: 'מחיר: מהגבוה לנמוך' },
] as const;
type SortId = (typeof SORTS)[number]['id'];

/** When a product was added: new products get ids like "p-lmq3k2x" (a base-36 timestamp). */
const addedAt = (p: Product, index: number) => {
  const t = /^p-([0-9a-z]{6,})$/.exec(p.id) ? parseInt(p.id.slice(2), 36) : NaN;
  return Number.isFinite(t) ? t : index;
};

const distinct = (values: string[]) => [...new Set(values.map((v) => v.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'he'));

/** A filter or sort menu: a native select, dressed as a pill. Highlighted while a filter is on. */
function PillSelect({ label, value, onChange, children, active = false }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode; active?: boolean }) {
  return (
    <span className="relative inline-flex shrink-0">
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`h-10 min-w-[7.5rem] cursor-pointer appearance-none rounded-full border bg-white pe-10 ps-4 text-sm font-medium text-ink-900 transition-colors hover:border-ink-400 focus:border-brand-500 focus:shadow-[0_0_0_4px_var(--color-brand-100)] focus:outline-none ${
          active ? 'border-brand-500 bg-brand-50 font-semibold text-brand-800' : 'border-ink-200'
        }`}
      >
        {children}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute end-3.5 top-1/2 size-4 -translate-y-1/2 text-ink-600" />
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Quantity                                                            */
/* ------------------------------------------------------------------ */

const stepButton =
  'inline-flex size-9 items-center justify-center rounded-full text-ink-700 transition-colors hover:bg-ink-100 hover:text-ink-900 disabled:pointer-events-none disabled:opacity-30';

function Stepper({ qty, max, name, onChange, className = '' }: { qty: number; max: number; name: string; onChange: (n: number) => void; className?: string }) {
  return (
    <div role="group" aria-label={`כמות של ${name}`} className={`items-center rounded-full ring-1 ring-ink-200 ${className}`}>
      <button type="button" className={stepButton} onClick={() => onChange(Math.min(max, qty + 1))} disabled={qty >= max} aria-label="הוספת יחידה">
        <Plus aria-hidden="true" className="size-4" />
      </button>
      <output aria-live="polite" className="w-7 text-center text-sm font-semibold tabular-nums">
        {qty}
      </output>
      <button type="button" className={stepButton} onClick={() => onChange(Math.max(1, qty - 1))} disabled={qty <= 1} aria-label="הורדת יחידה">
        <Minus aria-hidden="true" className="size-4" />
      </button>
    </div>
  );
}

/** Quantity plus the add-to-cart button, with a short "נוסף" confirmation. */
function useAdd(p: Product, onAdd: OnAdd) {
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);
  useEffect(() => {
    if (!added) return;
    const t = window.setTimeout(() => setAdded(false), 1800);
    return () => window.clearTimeout(t);
  }, [added]);
  const add = () => {
    onAdd(p, qty);
    setAdded(true);
    setQty(1);
  };
  return { qty, setQty, added, add };
}

function AddButton({ name, added, onClick, className = '' }: { name: string; added: boolean; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={added ? `${name} נוסף לסל` : `הוספת ${name} לסל`}
      className={`inline-flex h-10 items-center justify-center gap-1.5 rounded-full px-4 text-sm font-semibold text-white transition-colors ${
        added ? 'bg-lagoon-700' : 'bg-ink-900 hover:bg-brand-700'
      } ${className}`}
    >
      {added ? <Check aria-hidden="true" className="size-4" /> : <CartIcon aria-hidden="true" className="size-4" />}
      <span aria-hidden="true">{added ? 'נוסף לסל' : 'הוספה לסל'}</span>
    </button>
  );
}

const discountOf = (p: Product) => {
  const price = Number(p.price);
  const old = Number(p.oldPrice);
  return old > price && price > 0 ? Math.floor((1 - price / old) * 100) : 0;
};

function Price({ p, large = false }: { p: Product; large?: boolean }) {
  return (
    <p className={`flex flex-wrap items-baseline gap-x-2 ${large ? '' : 'justify-center'}`}>
      <span className={`font-bold text-ink-900 tabular-nums ${large ? 'text-3xl' : 'text-base sm:text-[1.0625rem]'}`}>
        <span className="sr-only">מחיר: </span>
        {formatPrice(Number(p.price))}
      </span>
      {discountOf(p) > 0 && (
        <del className={`text-ink-500 tabular-nums ${large ? 'text-lg' : 'text-sm'}`}>
          <span className="sr-only">במקום </span>
          {formatPrice(Number(p.oldPrice))}
        </del>
      )}
    </p>
  );
}

/* ------------------------------------------------------------------ */
/* Product card                                                        */
/* ------------------------------------------------------------------ */

/**
 * White card: photo, name, price. With a mouse, hovering lifts it and unfolds the
 * quantity and add-to-cart row below it (also on keyboard focus); on touch screens
 * the row is always there.
 */
function ProductCard({ product: p, seed, onAdd, onZoom }: { product: Product; seed: number; onAdd: OnAdd; onZoom: () => void }) {
  const max = stockLeft(p);
  const { qty, setQty, added, add } = useAdd(p, onAdd);
  const off = discountOf(p);

  return (
    <li className="group/card relative can-hover:hover:z-20 can-hover:focus-within:z-20">
      <article className="relative flex h-full flex-col rounded-xl border border-ink-200 bg-white transition-[box-shadow,border-color] duration-200 can-hover:group-hover/card:rounded-b-none can-hover:group-hover/card:border-transparent can-hover:group-hover/card:shadow-[0_14px_34px_-10px_rgb(33_23_42/0.28)] can-hover:group-focus-within/card:rounded-b-none can-hover:group-focus-within/card:border-transparent can-hover:group-focus-within/card:shadow-[0_14px_34px_-10px_rgb(33_23_42/0.28)]">
        <div className="relative aspect-square p-3 sm:p-5">
          <SmartImage src={p.image} alt="" seed={seed} width={480} height={480} className={`size-full rounded-lg object-contain ${max === 0 ? 'opacity-50' : ''}`} />
          {max === 0 ? (
            <span className="absolute start-2 top-2 rounded-full bg-ink-900 px-2.5 py-1 text-xs font-semibold text-white">אזל מהמלאי</span>
          ) : (
            off > 0 && <span className="absolute start-2 top-2 rounded-full bg-brand-600 px-2.5 py-1 text-xs font-bold text-white tabular-nums">{off}%-</span>
          )}
          <button
            type="button"
            onClick={onZoom}
            aria-label={`תצוגה מוגדלת של ${p.name}`}
            className="absolute end-2 top-2 inline-flex size-9 items-center justify-center rounded-full bg-white/90 text-ink-800 ring-1 ring-ink-200 transition-[opacity,color] hover:text-brand-700 can-hover:opacity-0 can-hover:group-hover/card:opacity-100 can-hover:focus-visible:opacity-100"
          >
            <ZoomIn aria-hidden="true" strokeWidth={1.75} className="size-[1.125rem]" />
          </button>
        </div>

        <h2 className="line-clamp-2 min-h-[2.8em] px-3 text-center text-sm leading-snug text-ink-800 sm:text-[0.9375rem]">{p.name}</h2>
        <div className="mt-auto px-3 pb-3 pt-2 sm:pb-4">
          <Price p={p} />
        </div>

        {/* Add to cart: in the card on touch screens, unfolding under it on hover with a mouse */}
        <div className="px-3 pb-3 can-hover:pointer-events-none can-hover:absolute can-hover:inset-x-0 can-hover:top-full can-hover:rounded-b-xl can-hover:bg-white can-hover:pt-1 can-hover:opacity-0 can-hover:shadow-[0_14px_34px_-10px_rgb(33_23_42/0.28)] can-hover:[clip-path:inset(0_-40px_-40px_-40px)] can-hover:group-hover/card:pointer-events-auto can-hover:group-hover/card:opacity-100 can-hover:group-focus-within/card:pointer-events-auto can-hover:group-focus-within/card:opacity-100 can-hover:transition-opacity can-hover:duration-200">
          {max > 0 ? (
            <div className="flex items-center justify-between gap-2">
              <Stepper qty={qty} max={max} name={p.name} onChange={setQty} className="hidden sm:flex" />
              <AddButton name={p.name} added={added} onClick={add} className="flex-1 sm:flex-none" />
            </div>
          ) : (
            <p className="flex h-10 items-center justify-center rounded-full bg-ink-100 text-sm font-semibold text-ink-600">אזל מהמלאי</p>
          )}
        </div>
      </article>
    </li>
  );
}

/* ------------------------------------------------------------------ */
/* Close-up view                                                       */
/* ------------------------------------------------------------------ */

function QuickView({ product: p, onAdd, onClose }: { product: Product | null; onAdd: OnAdd; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(0);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (p && !d.open) {
      setShown(0);
      d.showModal();
    } else if (!p && d.open) d.close();
  }, [p]);

  return (
    <dialog
      ref={ref}
      aria-labelledby="quick-view-title"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="quick-view m-auto max-h-[calc(100dvh-2rem)] w-[min(56rem,calc(100vw-2rem))] max-w-none overflow-y-auto rounded-3xl bg-white p-0 text-ink-900 shadow-[0_30px_80px_-20px_rgb(23_15_29/0.5)]"
    >
      {p && <QuickViewBody key={p.id} p={p} shown={shown} setShown={setShown} onAdd={onAdd} onClose={onClose} />}
    </dialog>
  );
}

function QuickViewBody({ p, shown, setShown, onAdd, onClose }: { p: Product; shown: number; setShown: (i: number) => void; onAdd: OnAdd; onClose: () => void }) {
  const photos = [p.image, ...p.images].filter(Boolean);
  const max = stockLeft(p);
  const { qty, setQty, added, add } = useAdd(p, onAdd);
  const details = [
    ['מותג', p.brand],
    ['צבע', p.color],
  ].filter(([, v]) => v.trim());

  return (
    <div className="relative grid gap-6 p-5 sm:grid-cols-2 sm:gap-8 sm:p-8">
      <button
        type="button"
        onClick={onClose}
        aria-label="סגירה"
        className="absolute end-3 top-3 z-10 inline-flex size-10 items-center justify-center rounded-full bg-white/90 text-ink-700 ring-1 ring-ink-200 transition-colors hover:text-ink-950"
      >
        <X aria-hidden="true" className="size-5" />
      </button>

      <div>
        <div className="aspect-square overflow-hidden rounded-2xl bg-white ring-1 ring-ink-100">
          <SmartImage key={photos[shown] ?? 'none'} src={photos[shown] ?? ''} alt={p.name} width={800} height={800} eager className="size-full object-contain p-4" />
        </div>
        {photos.length > 1 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="תמונות המוצר">
            {photos.map((src, i) => (
              <li key={src + i}>
                <button
                  type="button"
                  onClick={() => setShown(i)}
                  aria-label={`תמונה ${i + 1}`}
                  aria-current={i === shown ? 'true' : undefined}
                  className="size-16 overflow-hidden rounded-lg bg-white ring-1 ring-ink-200 transition-shadow aria-[current=true]:ring-2 aria-[current=true]:ring-ink-900"
                >
                  <SmartImage src={src} alt="" className="size-full object-contain p-1" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="flex flex-col">
        <h2 id="quick-view-title" className="pe-10 font-display text-2xl font-bold leading-tight sm:text-3xl">
          {p.name}
        </h2>
        <div className="mt-3">
          <Price p={p} large />
        </div>
        {p.description && <p className="mt-4 whitespace-pre-line leading-relaxed text-ink-700">{p.description}</p>}
        {details.length > 0 && (
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
            {details.map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-500">{k}</dt>
                <dd className="font-semibold text-ink-900">{v}</dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-6 sm:mt-auto sm:pt-6">
          {max > 0 ? (
            <div className="flex items-center gap-3">
              <Stepper qty={qty} max={max} name={p.name} onChange={setQty} className="flex" />
              <AddButton name={p.name} added={added} onClick={add} className="h-12 flex-1 text-base" />
            </div>
          ) : (
            <p className="flex h-12 items-center justify-center rounded-full bg-ink-100 font-semibold text-ink-600">אזל מהמלאי</p>
          )}
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Cart summary beside the products (desktop)                          */
/* ------------------------------------------------------------------ */

function MiniCart() {
  const content = useContent();
  const { lines, count, open } = useCart();
  const items = useMemo(() => sellables(content), [content]);
  const { rows, total } = priceLines(lines, items);
  const ready = rows.length > 0 && rows.every((r) => r.available && !r.tooMany);

  return (
    <section aria-labelledby="mini-cart-title" className="rounded-xl border border-ink-200 bg-white p-5 text-center">
      <h2 id="mini-cart-title" className="font-display text-2xl font-bold text-ink-900">
        סל קניות
      </h2>
      <p className="mt-0.5 text-sm text-ink-600 tabular-nums">{count === 0 ? 'מוצרים' : count === 1 ? 'מוצר אחד' : `${count} מוצרים`}</p>

      {rows.length === 0 ? (
        <p className="mt-5 text-ink-700">סל הקניות שלך ריק.</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-ink-100 border-y border-ink-100 text-start text-sm">
            {rows.slice(0, 5).map((r) => (
              <li key={r.id} className="flex items-baseline justify-between gap-3 py-2">
                <span className="min-w-0 truncate text-ink-800">
                  {r.name}
                  {r.qty > 1 && <span className="text-ink-500 tabular-nums"> × {r.qty}</span>}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{r.available ? formatPrice(r.price * r.qty) : 'לא זמין'}</span>
              </li>
            ))}
          </ul>
          {rows.length > 5 && <p className="mt-2 text-xs text-ink-500">ועוד {rows.length - 5} מוצרים בסל</p>}
          <p className="mt-3 flex items-baseline justify-between font-semibold">
            <span>סה"כ</span>
            <span className="text-lg tabular-nums">{formatPrice(total)}</span>
          </p>
          <div className="mt-4 flex flex-col gap-2">
            <button
              type="button"
              disabled={!ready}
              onClick={() => navigate('/checkout')}
              className="h-11 rounded-full bg-ink-900 text-sm font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-not-allowed disabled:bg-ink-300"
            >
              להזמנה ולתשלום
            </button>
            <button type="button" onClick={open} className="h-10 rounded-full text-sm font-semibold text-ink-800 ring-1 ring-ink-200 transition-colors hover:bg-ink-50">
              לסל הקניות
            </button>
          </div>
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* The page                                                            */
/* ------------------------------------------------------------------ */

/** A category's own page (/category/<id>): its products, with filters, sorting and the cart beside them. */
export default function CategoryPage({ id, onAdd }: { id: string; onAdd: OnAdd }) {
  const content = useContent();
  const category = content.catalog.categories.find((c) => c.id === id);
  const all = useMemo(() => productsIn(content, id), [content, id]);

  const [color, setColor] = useState('');
  const [brand, setBrand] = useState('');
  const [price, setPrice] = useState('');
  const [sort, setSort] = useState<SortId>('featured');
  const [zoomed, setZoomed] = useState<Product | null>(null);

  const colors = useMemo(() => distinct(all.map((p) => p.color)), [all]);
  const brands = useMemo(() => distinct(all.map((p) => p.brand)), [all]);
  const ranges = useMemo(() => PRICE_RANGES.filter((r) => all.some((p) => Number(p.price) >= r.min && Number(p.price) < r.max)), [all]);

  const shown = useMemo(() => {
    const range = PRICE_RANGES.find((r) => r.id === price);
    const list = all
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => (!color || p.color.trim() === color) && (!brand || p.brand.trim() === brand) && (!range || (Number(p.price) >= range.min && Number(p.price) < range.max)));
    if (sort === 'newest') list.sort((a, b) => addedAt(b.p, b.i) - addedAt(a.p, a.i));
    if (sort === 'price-asc') list.sort((a, b) => Number(a.p.price) - Number(b.p.price));
    if (sort === 'price-desc') list.sort((a, b) => Number(b.p.price) - Number(a.p.price));
    return list;
  }, [all, color, brand, price, sort]);

  if (!category) return <NotFound text="הקטגוריה הזו לא קיימת, או שהוסרה." />;
  const filtering = Boolean(color || brand || price);
  const clear = () => {
    setColor('');
    setBrand('');
    setPrice('');
  };

  return (
    <section aria-labelledby="category-title" className="mx-auto w-full max-w-7xl px-4 pt-6 sm:px-6 sm:pt-8 md:pt-10">
      <nav aria-label="פירורי לחם" className="text-sm text-ink-600">
        <ol className="flex items-center gap-1.5">
          <li>
            <a href="/" className="underline-offset-4 hover:text-brand-700 hover:underline">
              דף הבית
            </a>
          </li>
          <li aria-hidden="true">
            <ChevronLeft className="size-4" />
          </li>
          <li aria-current="page" className="font-semibold text-ink-900">
            {category.name}
          </li>
        </ol>
      </nav>

      <h1 id="category-title" className="mt-3 font-display text-[2rem] font-bold text-ink-900 sm:text-4xl">
        {category.name}
      </h1>
      {category.description && <p className="mt-2 max-w-2xl text-lg leading-relaxed text-ink-600">{category.description}</p>}

      {all.length === 0 ? (
        <div className="mt-10 flex flex-col items-start gap-4 rounded-3xl bg-brand-50 p-8 ring-1 ring-brand-100 md:p-10">
          <p className="text-xl font-bold text-ink-900">המוצרים של הקטגוריה הזו עוד לא באתר.</p>
          <p className="max-w-xl text-ink-700">בינתיים אפשר לשאול עליהם בטלפון, או לבחור חבילת מסיבה מוכנה.</p>
          <div className="flex flex-wrap gap-3">
            <a href="/#party-in-a-box" className="inline-flex h-12 items-center rounded-full bg-brand-600 px-6 font-semibold text-white transition-colors hover:bg-brand-700">
              לחבילות המסיבה
            </a>
            {content.business.phone && (
              <a
                href={`tel:${telHref(content.business.phone)}`}
                className="inline-flex h-12 items-center rounded-full bg-white px-6 font-semibold text-ink-900 ring-1 ring-ink-200 transition-colors hover:bg-ink-50"
              >
                <span className="sr-only">טלפון: </span>
                <span dir="ltr">{content.business.phone}</span>
              </a>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* Filter (start) · sort (end) */}
          <div className="-mx-4 mt-6 flex items-center gap-x-6 gap-y-3 overflow-x-auto px-4 pb-1 scrollbar-hide sm:mx-0 sm:flex-wrap sm:justify-between sm:overflow-visible sm:px-0">
            <div className="flex items-center gap-2">
              {(colors.length > 1 || brands.length > 1 || ranges.length > 1) && <span className="shrink-0 font-bold text-ink-900">סינון לפי</span>}
              {colors.length > 1 && (
                <PillSelect label="סינון לפי צבע" value={color} onChange={setColor} active={Boolean(color)}>
                  <option value="">צבע</option>
                  {colors.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </PillSelect>
              )}
              {brands.length > 1 && (
                <PillSelect label="סינון לפי מותג" value={brand} onChange={setBrand} active={Boolean(brand)}>
                  <option value="">מותג</option>
                  {brands.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </PillSelect>
              )}
              {ranges.length > 1 && (
                <PillSelect label="סינון לפי מחיר" value={price} onChange={setPrice} active={Boolean(price)}>
                  <option value="">מחיר</option>
                  {ranges.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.label}
                    </option>
                  ))}
                </PillSelect>
              )}
              {filtering && (
                <button type="button" onClick={clear} className="shrink-0 px-2 text-sm font-semibold text-brand-700 underline underline-offset-4">
                  ניקוי
                </button>
              )}
            </div>
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-sm font-semibold text-ink-700">מיון לפי</span>
              <PillSelect label="מיון לפי" value={sort} onChange={(v) => setSort(v as SortId)}>
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </PillSelect>
            </div>
          </div>
          <p role="status" className="mt-3 text-sm text-ink-600 tabular-nums">
            {filtering ? `${shown.length} מתוך ${all.length} מוצרים` : all.length === 1 ? 'מוצר אחד' : `${all.length} מוצרים`}
          </p>

          <div className="mt-4 pb-16 lg:grid lg:grid-cols-[15rem_1fr] lg:items-start lg:gap-8 xl:grid-cols-[16.5rem_1fr]">
            <aside className="hidden lg:sticky lg:top-36 lg:block">
              <MiniCart />
            </aside>

            {shown.length === 0 ? (
              <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-ink-300 px-6 py-14 text-center">
                <Search aria-hidden="true" className="size-6 text-ink-400" />
                <p className="font-semibold text-ink-900">אין מוצרים שמתאימים לסינון.</p>
                <button type="button" onClick={clear} className="h-10 rounded-full bg-ink-900 px-5 text-sm font-semibold text-white hover:bg-brand-700">
                  ניקוי הסינון
                </button>
              </div>
            ) : (
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-x-5 sm:gap-y-6 lg:gap-x-6 lg:gap-y-8 2xl:grid-cols-4">
                {shown.map(({ p, i }) => (
                  <ProductCard key={p.id} product={p} seed={i + 40} onAdd={onAdd} onZoom={() => setZoomed(p)} />
                ))}
              </ul>
            )}
          </div>
        </>
      )}

      <QuickView product={zoomed} onAdd={onAdd} onClose={() => setZoomed(null)} />
    </section>
  );
}
