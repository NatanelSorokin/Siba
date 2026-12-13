import { ArrowRight, Check, CreditCard, Lock, PhoneCall, Smartphone } from 'lucide-react';
import { type FormEvent, type ReactNode, useEffect, useId, useMemo, useRef, useState } from 'react';
import { api, ApiError } from '../api';
import { formatPrice, priceLines, useCart } from '../cart';
import { sellables } from '../catalog';
import { useContent } from '../content/store';
import { telHref } from '../legal/business';
import { jumpTo } from '../useSmoothScroll';

type Options = { enabled: boolean; delivery: boolean; deliveryFee: string; pickup: boolean; maxPayments: number; bit: boolean };
type Method = 'delivery' | 'pickup';
type Step = 'details' | 'payment';
type Payment = 'card' | 'bit';

/** What the customer types. Kept in memory only: never saved in the browser. */
type Details = {
  name: string;
  phone: string;
  email: string;
  city: string;
  street: string;
  houseNumber: string;
  apartment: string;
  notes: string;
};
type FieldName = keyof Details;

const EMPTY: Details = { name: '', phone: '', email: '', city: '', street: '', houseNumber: '', apartment: '', notes: '' };

const LIMITS: Record<FieldName, number> = { name: 80, phone: 20, email: 120, city: 60, street: 80, houseNumber: 10, apartment: 25, notes: 500 };

/** An Israeli number: 05x / 07x with 7 more digits, or a landline 0x with 7 (the +972 prefix is fine). */
function isIsraeliPhone(value: string): boolean {
  if (!/^[0-9+\-\s()]{9,20}$/.test(value)) return false;
  let digits = value.replace(/\D/g, '');
  if (digits.startsWith('972')) digits = '0' + digits.slice(3).replace(/^0+/, '');
  return /^0(?:5\d{8}|7\d{8}|[23489]\d{7})$/.test(digits);
}

function validate(d: Details, method: Method | null): Partial<Record<FieldName, string>> {
  const errors: Partial<Record<FieldName, string>> = {};
  const name = d.name.trim();
  if (!name) errors.name = 'נא למלא שם מלא.';
  else if (name.split(/\s+/).length < 2) errors.name = 'נא לכתוב שם פרטי ושם משפחה.';
  if (!d.phone.trim()) errors.phone = 'נא למלא מספר טלפון.';
  else if (!isIsraeliPhone(d.phone.trim())) errors.phone = 'מספר הטלפון לא תקין. לדוגמה: 050-1234567.';
  if (!d.email.trim()) errors.email = 'נא למלא כתובת דוא"ל.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(d.email.trim())) errors.email = 'כתובת הדוא"ל לא תקינה. לדוגמה: name@gmail.com.';
  if (method === 'delivery') {
    if (!d.city.trim()) errors.city = 'נא למלא עיר.';
    if (!d.street.trim()) errors.street = 'נא למלא רחוב.';
    if (!d.houseNumber.trim()) errors.houseNumber = 'נא למלא מספר בית.';
  }
  return errors;
}

const input =
  'h-12 w-full rounded-xl border border-ink-200 bg-white px-4 text-base text-ink-900 transition-[border-color,box-shadow] placeholder:text-ink-400 hover:border-ink-300 focus:border-brand-400 focus:shadow-[0_0_0_4px_var(--color-brand-100)] focus:outline-none aria-[invalid=true]:border-brand-600';

const primaryButton =
  'flex h-14 w-full items-center justify-center gap-2 rounded-full bg-brand-600 text-lg font-semibold text-white transition-colors hover:bg-brand-700 disabled:cursor-wait disabled:bg-brand-400';

function Field({
  label,
  optional,
  hint,
  error,
  className = '',
  children,
}: {
  label: string;
  optional?: boolean;
  hint?: string;
  error?: string;
  className?: string;
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  const described = [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block font-semibold text-ink-900">
        {label}
        {optional && <span className="font-normal text-ink-500"> (לא חובה)</span>}
      </label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': described })}
      {hint && !error && (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-ink-600">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-semibold text-brand-700">
          {error}
        </p>
      )}
    </div>
  );
}

/** "1 פרטים ומשלוח · 2 תשלום": where the customer is in checkout. */
function Steps({ step, onBack }: { step: Step; onBack: () => void }) {
  const items: { id: Step; label: string }[] = [
    { id: 'details', label: 'פרטים ומשלוח' },
    { id: 'payment', label: 'תשלום' },
  ];
  return (
    <ol className="mb-8 flex items-center gap-3 text-sm font-semibold sm:text-base">
      {items.map((item, i) => {
        const current = item.id === step;
        const done = step === 'payment' && item.id === 'details';
        const marker = (
          <span
            className={`grid size-8 shrink-0 place-items-center rounded-full tabular-nums ${current ? 'bg-brand-600 text-white' : done ? 'bg-brand-100 text-brand-700' : 'bg-ink-100 text-ink-500'}`}
          >
            {done ? <Check aria-hidden="true" className="size-4" /> : i + 1}
          </span>
        );
        return (
          <li key={item.id} aria-current={current ? 'step' : undefined} className="flex items-center gap-3">
            {i > 0 && <span aria-hidden="true" className="h-px w-8 bg-ink-200 sm:w-14" />}
            {done ? (
              <button type="button" onClick={onBack} className="flex items-center gap-2 text-ink-700 underline-offset-4 hover:underline">
                {marker}
                {item.label}
                <span className="sr-only"> (הושלם, לעריכה)</span>
              </button>
            ) : (
              <span className={`flex items-center gap-2 ${current ? 'text-ink-900' : 'text-ink-500'}`}>
                {marker}
                {item.label}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Checkout in two steps: the customer's details and delivery, then payment on
 * Cardcom's secure page. Card details are typed only there. Nothing typed here is
 * kept in the browser, and it is sent once, to this site's own server.
 */
export default function CheckoutPage() {
  const content = useContent();
  const { business } = content;
  const { lines, open: openCart } = useCart();
  const items = useMemo(() => sellables(content), [content]);
  const { rows, total: subtotal } = priceLines(lines, items);
  const available = rows.filter((r) => r.available && !r.tooMany);

  const [options, setOptions] = useState<Options | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [method, setMethod] = useState<Method | null>(null);
  const [step, setStep] = useState<Step>('details');
  const [payment, setPayment] = useState<Payment>('card');
  const [details, setDetails] = useState<Details>(EMPTY);
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    api<Options>('/api/checkout/', { signal: ctrl.signal })
      .then((o) => {
        setOptions(o);
        setMethod(o.delivery ? 'delivery' : o.pickup ? 'pickup' : null);
      })
      .catch((e) => (e as Error).name !== 'AbortError' && setLoadError(true));
    return () => ctrl.abort();
  }, []);

  const fee = method === 'delivery' && options ? Number(options.deliveryFee) : 0;
  const total = subtotal + fee;

  const goTo = (next: Step) => {
    setStep(next);
    setError('');
    // New step: back to the top, and screen readers hear which step this is.
    // (The heading is at the top of the page, and the new step is a different height.)
    requestAnimationFrame(() => {
      jumpTo(0);
      headingRef.current?.focus({ preventScroll: true });
    });
  };

  const set = (name: FieldName) => (e: { target: { value: string } }) => {
    const value = e.target.value;
    setDetails((d) => ({ ...d, [name]: value }));
    // Clear a field's error as soon as it's being fixed.
    if (errors[name]) setErrors((errs) => ({ ...errs, [name]: undefined }));
  };

  const continueToPayment = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const found = validate(details, method);
    setErrors(found);
    const first = (Object.keys(found) as FieldName[])[0];
    if (first) {
      // Bring the field and its label into view below the sticky header, then focus it.
      const field = formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`);
      const wrapper = field?.closest<HTMLElement>('div');
      if (field && wrapper) {
        jumpTo(wrapper);
        field.focus({ preventScroll: true });
      }
      return;
    }
    goTo('payment');
  };

  const pay = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    const accepted = new FormData(e.currentTarget).get('terms') === 'on';
    const d = Object.fromEntries(Object.entries(details).map(([k, v]) => [k, v.trim()])) as Details;
    setError('');
    setBusy(true);
    try {
      const res = await api<{ paymentUrl: string }>('/api/orders/', {
        method: 'POST',
        json: {
          items: available.map((r) => ({ id: r.id, qty: r.qty })),
          customer: { name: d.name, phone: d.phone, email: d.email },
          delivery:
            method === 'delivery'
              ? { method, city: d.city, street: d.street, houseNumber: d.houseNumber, apartment: d.apartment }
              : { method },
          notes: d.notes,
          payment: options?.bit ? payment : 'card',
          acceptedTerms: accepted,
        },
      });
      // Cardcom's payment page. The server only ever answers with a Cardcom address.
      if (!/^https?:\/\//.test(res.paymentUrl)) throw new ApiError('לא הצלחנו לפתוח את עמוד התשלום.', 0);
      window.location.assign(res.paymentUrl);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'משהו השתבש. נסו שוב בעוד רגע.');
      setBusy(false);
    }
  };

  const phoneLink = business.phone && (
    <a href={`tel:${telHref(business.phone)}`} className="inline-flex h-12 items-center gap-2 rounded-full bg-brand-600 px-6 font-semibold text-white transition-colors hover:bg-brand-700">
      <PhoneCall aria-hidden="true" className="size-5" />
      להזמנה בטלפון <span dir="ltr">{business.phone}</span>
    </a>
  );

  const textInput = (name: FieldName, extra: Record<string, unknown> = {}) =>
    (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => (
      <input {...props} name={name} value={details[name]} onChange={set(name)} maxLength={LIMITS[name]} className={input} {...extra} />
    );

  /* ------------------------------------------------------------ summary */
  const summary = (action: ReactNode) =>
    options && (
      <aside className="flex flex-col gap-4 rounded-3xl bg-ink-50 p-5 ring-1 sm:p-6 ring-ink-100 lg:sticky lg:top-40">
        <h2 className="font-display text-2xl font-bold text-ink-900">ההזמנה שלך</h2>
        <ul className="flex flex-col gap-2 text-ink-700">
          {available.map((r) => (
            <li key={r.id} className="flex justify-between gap-3">
              <span>
                {r.name} <span className="text-ink-500 tabular-nums">× {r.qty}</span>
              </span>
              <span className="tabular-nums">{formatPrice(r.price * r.qty)}</span>
            </li>
          ))}
          {method === 'delivery' && (
            <li className="flex justify-between gap-3">
              <span>משלוח</span>
              <span className="tabular-nums">{fee > 0 ? formatPrice(fee) : 'חינם'}</span>
            </li>
          )}
        </ul>
        <p className="flex items-baseline justify-between gap-3 border-t border-ink-200 pt-4">
          <span className="font-semibold">סה"כ לתשלום, כולל מע"מ</span>
          <span className="font-display text-3xl font-bold tabular-nums">{formatPrice(total)}</span>
        </p>
        {options.maxPayments > 1 && !(step === 'payment' && payment === 'bit') && (
          <p className="text-sm text-ink-600">בתשלום בכרטיס אשראי אפשר לחלק לעד {options.maxPayments} תשלומים.</p>
        )}
        {rows.length > available.length && (
          <p role="status" className="rounded-xl bg-sun-100 p-3 text-sm text-ink-900 ring-1 ring-sun-500">
            חלק מהמוצרים בסל אזלו, או שנשארו מהם פחות יחידות, ולכן הם לא כלולים בהזמנה.{' '}
            <button type="button" onClick={openCart} className="font-semibold text-brand-700 underline underline-offset-4">
              לעדכון הסל
            </button>
          </p>
        )}
        {action}
      </aside>
    );

  /* ------------------------------------------------------------ steps */
  let body: ReactNode;
  if (available.length === 0) {
    body = (
      <div className="flex flex-col items-start gap-4">
        <p className="text-lg text-ink-700">הסל ריק, אין עדיין מה לשלם.</p>
        <a href="/" className="inline-flex h-12 items-center rounded-full bg-brand-600 px-6 font-semibold text-white transition-colors hover:bg-brand-700">
          לדף הבית
        </a>
      </div>
    );
  } else if (loadError || (options && !options.delivery && !options.pickup)) {
    body = (
      <div className="flex flex-col items-start gap-4 rounded-3xl bg-brand-50 p-8 ring-1 ring-brand-100">
        <p className="text-xl font-bold text-ink-900">ההזמנה באתר עדיין לא זמינה.</p>
        <p className="text-ink-700">אפשר להשלים את ההזמנה בטלפון: מוסרים את פרטי הסל ומשלמים מול נציג.</p>
        {phoneLink}
      </div>
    );
  } else if (!options) {
    body = <p className="text-ink-600">טוען…</p>;
  } else if (step === 'details') {
    body = (
      <form ref={formRef} onSubmit={continueToPayment} noValidate className="grid gap-6 sm:gap-10 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="flex flex-col gap-10">
          {!options.enabled && (
            <p role="status" className="rounded-2xl bg-sun-100 p-4 text-ink-900 ring-1 ring-sun-500">
              התשלום באתר עוד לא פעיל. אפשר כבר עכשיו להזמין בטלפון{business.phone && <> <span dir="ltr" className="font-semibold">{business.phone}</span></>}.
            </p>
          )}

          <fieldset className="grid gap-5 sm:grid-cols-2">
            <legend className="mb-4 font-display text-2xl font-bold text-ink-900">פרטי המזמין</legend>
            <Field label="שם מלא" error={errors.name} className="sm:col-span-2">
              {textInput('name', { autoComplete: 'name', placeholder: 'שם פרטי ושם משפחה' })}
            </Field>
            <Field label="טלפון נייד" error={errors.phone} hint="נתקשר רק אם צריך לתאם את המשלוח.">
              {textInput('phone', { type: 'tel', autoComplete: 'tel', inputMode: 'tel', dir: 'ltr', placeholder: '050-1234567', className: `${input} text-right` })}
            </Field>
            <Field label='דוא"ל' error={errors.email} hint="לשם נשלחת הקבלה. בלי דיוור.">
              {textInput('email', { type: 'email', autoComplete: 'email', inputMode: 'email', dir: 'ltr', placeholder: 'name@gmail.com', className: `${input} text-right` })}
            </Field>
          </fieldset>

          <fieldset>
            <legend className="mb-4 font-display text-2xl font-bold text-ink-900">{options.delivery ? 'משלוח' : 'איסוף עצמי'}</legend>
            {options.delivery && options.pickup && (
              <div className="mb-6 grid gap-3 sm:grid-cols-2">
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-ink-200 transition-shadow has-[:checked]:ring-2 has-[:checked]:ring-brand-600">
                  <input type="radio" name="method" value="delivery" checked={method === 'delivery'} onChange={() => setMethod('delivery')} className="mt-1 size-5 accent-brand-600" />
                  <span>
                    <span className="block font-semibold text-ink-900">משלוח עד הבית</span>
                    <span className="text-sm text-ink-600">{Number(options.deliveryFee) > 0 ? formatPrice(Number(options.deliveryFee)) : 'חינם'}</span>
                  </span>
                </label>
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-ink-200 transition-shadow has-[:checked]:ring-2 has-[:checked]:ring-brand-600">
                  <input type="radio" name="method" value="pickup" checked={method === 'pickup'} onChange={() => setMethod('pickup')} className="mt-1 size-5 accent-brand-600" />
                  <span>
                    <span className="block font-semibold text-ink-900">איסוף עצמי מהחנות</span>
                    <span className="text-sm text-ink-600">{business.address || 'ללא עלות'}</span>
                  </span>
                </label>
              </div>
            )}

            {method === 'delivery' ? (
              <div className="grid gap-5 sm:grid-cols-6">
                {!options.pickup && <p className="text-ink-700 sm:col-span-6">ההזמנה נשלחת עד הבית{fee > 0 ? `, ב-${formatPrice(fee)}` : ', ללא עלות'}.</p>}
                <Field label="עיר" error={errors.city} className="sm:col-span-6">
                  {textInput('city', { autoComplete: 'address-level2' })}
                </Field>
                <Field label="רחוב" error={errors.street} className="sm:col-span-4">
                  {textInput('street', { autoComplete: 'address-line1' })}
                </Field>
                <Field label="מספר בית" error={errors.houseNumber} className="sm:col-span-2">
                  {textInput('houseNumber', { inputMode: 'text' })}
                </Field>
                <Field label="דירה, קומה, כניסה" optional className="sm:col-span-6">
                  {textInput('apartment', { autoComplete: 'address-line2', placeholder: 'לדוגמה: דירה 4, קומה 2' })}
                </Field>
              </div>
            ) : (
              <p className="text-ink-700">
                אוספים את ההזמנה מהחנות{business.address ? `: ${business.address}` : ''}.
              </p>
            )}
          </fieldset>

          <Field label={method === 'delivery' ? 'הערות למשלוח' : 'הערות להזמנה'} optional hint={`עד ${LIMITS.notes} תווים.`}>
            {(props) => (
              <textarea
                {...props}
                name="notes"
                value={details.notes}
                onChange={set('notes')}
                maxLength={LIMITS.notes}
                rows={4}
                placeholder={method === 'delivery' ? 'קוד לבניין, שעה נוחה, להשאיר אצל השכנים…' : 'מתי נוח לכם לאסוף, בקשות מיוחדות…'}
                className={`${input} h-auto resize-y py-3 leading-relaxed`}
              />
            )}
          </Field>
        </div>

        {summary(
          <button type="submit" disabled={!method} className={primaryButton}>
            המשך לתשלום
          </button>,
        )}
      </form>
    );
  } else {
    const d = details;
    body = (
      <form onSubmit={pay} className="grid gap-6 sm:gap-10 lg:grid-cols-[1fr_24rem] lg:items-start">
        <div className="flex flex-col gap-6">
          <fieldset>
            <legend className="mb-4 font-display text-2xl font-bold text-ink-900">איך משלמים?</legend>
            <div className="grid gap-3 sm:grid-cols-2">
              {(
                [
                  {
                    id: 'card',
                    icon: CreditCard,
                    title: 'כרטיס אשראי',
                    text: options.maxPayments > 1 ? `בעמוד תשלום מאובטח. אפשר לחלק לעד ${options.maxPayments} תשלומים.` : 'בעמוד תשלום מאובטח.',
                  },
                  ...(options.bit ? [{ id: 'bit', icon: Smartphone, title: 'Bit', text: 'מאשרים את התשלום באפליקציית Bit בטלפון.' }] : []),
                ] as { id: Payment; icon: typeof CreditCard; title: string; text: string }[]
              ).map(({ id, icon: Icon, title, text }) => (
                <label
                  key={id}
                  className="flex cursor-pointer items-start gap-3 rounded-2xl bg-white p-4 ring-1 ring-ink-200 transition-shadow has-[:checked]:ring-2 has-[:checked]:ring-brand-600"
                >
                  <input
                    type="radio"
                    name="payment"
                    value={id}
                    checked={payment === id}
                    onChange={() => {
                      setPayment(id);
                      setError('');
                    }}
                    className="mt-1 size-5 shrink-0 accent-brand-600"
                  />
                  <span className="flex-1">
                    <span className="flex items-center gap-2 font-semibold text-ink-900" lang={id === 'bit' ? 'en' : undefined}>
                      <Icon aria-hidden="true" className="size-5 text-brand-600" />
                      {title}
                    </span>
                    <span className="mt-1 block text-sm text-ink-600">{text}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <section aria-labelledby="review-title" className="rounded-3xl bg-white p-5 ring-1 ring-ink-200 sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 id="review-title" className="font-display text-2xl font-bold text-ink-900">
                הפרטים שלך
              </h2>
              <button type="button" onClick={() => goTo('details')} className="font-semibold text-brand-700 underline underline-offset-4">
                עריכה
              </button>
            </div>
            <dl className="grid gap-x-6 gap-y-3 sm:grid-cols-[auto_1fr]">
              <dt className="text-ink-600">שם</dt>
              <dd className="font-semibold text-ink-900">{d.name.trim()}</dd>
              <dt className="text-ink-600">טלפון</dt>
              <dd className="font-semibold text-ink-900" dir="ltr">
                <span className="block text-right">{d.phone.trim()}</span>
              </dd>
              <dt className="text-ink-600">דוא"ל</dt>
              <dd className="font-semibold text-ink-900" dir="ltr">
                <span className="block text-right">{d.email.trim()}</span>
              </dd>
              <dt className="text-ink-600">{method === 'delivery' ? 'משלוח אל' : 'איסוף'}</dt>
              <dd className="font-semibold text-ink-900">
                {method === 'delivery'
                  ? `${d.street.trim()} ${d.houseNumber.trim()}${d.apartment.trim() ? `, ${d.apartment.trim()}` : ''}, ${d.city.trim()}`
                  : `מהחנות${business.address ? `, ${business.address}` : ''}`}
              </dd>
              {d.notes.trim() && (
                <>
                  <dt className="text-ink-600">{method === 'delivery' ? 'הערות למשלוח' : 'הערות'}</dt>
                  <dd className="whitespace-pre-line text-ink-900">{d.notes.trim()}</dd>
                </>
              )}
            </dl>
          </section>

          <button type="button" onClick={() => goTo('details')} className="inline-flex items-center gap-2 self-start font-semibold text-ink-700 hover:text-ink-900">
            <ArrowRight aria-hidden="true" className="size-5" />
            חזרה לפרטים
          </button>
        </div>

        {summary(
          options.enabled ? (
            <>
              <label className="flex items-start gap-3 text-sm text-ink-700">
                <input type="checkbox" name="terms" required className="mt-0.5 size-5 shrink-0 accent-brand-600" />
                <span>
                  קראתי ואני מסכים/ה ל
                  <a href="/terms" target="_blank" rel="noopener" className="font-semibold text-brand-700 underline underline-offset-4">
                    תקנון ותנאי הרכישה
                  </a>{' '}
                  ול
                  <a href="/privacy" target="_blank" rel="noopener" className="font-semibold text-brand-700 underline underline-offset-4">
                    מדיניות הפרטיות
                  </a>
                  .
                </span>
              </label>

              {error && (
                <p role="alert" className="rounded-xl bg-brand-50 p-3 text-sm font-semibold text-brand-800 ring-1 ring-brand-200">
                  {error}
                </p>
              )}

              <button type="submit" disabled={busy} className={primaryButton}>
                <Lock aria-hidden="true" className="size-5" />
                {busy ? 'פותח את עמוד התשלום…' : payment === 'bit' ? 'לתשלום ב-Bit' : 'לתשלום מאובטח בכרטיס'}
              </button>
              <p className="text-sm leading-relaxed text-ink-600">
                {payment === 'bit'
                  ? 'התשלום ב-Bit עובר דרך חברת הסליקה Cardcom, ומאושר באפליקציה שלכם. פרטי החשבון לא עוברים דרך האתר שלנו.'
                  : 'התשלום מתבצע בעמוד המאובטח של חברת הסליקה Cardcom. פרטי הכרטיס מוקלדים שם בלבד, ואינם עוברים דרך האתר שלנו ואינם נשמרים בו.'}
              </p>
            </>
          ) : (
            <div className="flex flex-col items-start gap-3">
              <p className="font-semibold text-ink-900">התשלום באתר עוד לא פעיל.</p>
              <p className="text-sm text-ink-700">אפשר להשלים את ההזמנה בטלפון: מוסרים את פרטי הסל ומשלמים מול נציג.</p>
              {phoneLink}
            </div>
          ),
        )}
      </form>
    );
  }

  return (
    <section aria-labelledby="checkout-title" className="mx-auto w-full max-w-6xl px-4 pt-6 sm:px-6 sm:pt-8 md:pt-12">
      <h1 ref={headingRef} tabIndex={-1} id="checkout-title" className="mb-4 font-display text-[2rem] font-bold sm:mb-6 sm:text-4xl text-ink-900 outline-none md:text-5xl">
        {step === 'details' ? 'פרטים ומשלוח' : 'תשלום'}
      </h1>
      {available.length > 0 && options && (options.delivery || options.pickup) && <Steps step={step} onBack={() => goTo('details')} />}
      {body}
    </section>
  );
}
