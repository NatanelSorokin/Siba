import { ArrowLeft, Search } from 'lucide-react';
import { type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent, useEffect, useRef, useState } from 'react';
import { categoryHref } from '../catalog';
import { navigate } from '../useRoute';
import { glideToTop, setScrollLocked } from '../useSmoothScroll';
import { useCart } from '../cart';
import { useContent } from '../content/store';
import { telHref } from '../legal/business';
import Logo from './Logo';
import CartIcon from './CartIcon';

/** Desktop: outlined like the search field; just the icon while the header is compact, the label grows back in when it isn't. */
const deskButton =
  'relative inline-flex h-14 min-w-12 shrink-0 items-center justify-center rounded-full border border-ink-200 bg-white px-[0.6875rem] text-ink-900 transition-[height,padding,background-color,border-color,color,transform] duration-200 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-700 active:scale-95 group-data-[collapsed=true]/header:h-12 group-data-[collapsed=false]/header:ps-4 group-data-[collapsed=false]/header:pe-5';

/** Phones and tablets: bare, thin icons in a slim bar, each with a 44px touch area. */
const barIcon =
  'relative inline-flex size-11 shrink-0 items-center justify-center rounded-full text-ink-800 transition-[opacity,color] duration-200 hover:text-ink-950';

/** Where an overlay row sits in the cascade (its entrance waits a beat per row). */
const rowDelay = (i: number) => ({ '--i': i }) as CSSProperties;

/** Customer-service pages, listed small under the categories (the cancellation link comes first, as the law asks). */
const serviceLinks = [
  { label: 'ביטול עסקה', href: '/cancel' },
  { label: 'משלוחים ואיסוף', href: '/shipping' },
  { label: 'תקנון האתר', href: '/terms' },
  { label: 'הצהרת נגישות', href: '/accessibility' },
];

function DesktopSearch({ onFocusChange }: { onFocusChange: (focused: boolean) => void }) {
  return (
    // Search results aren't built yet. Submitting must not put the typed words into the
    // address, where they would end up in server logs and browser history.
    <form role="search" className="relative w-full" onSubmit={(e) => e.preventDefault()}>
      <label htmlFor="site-search" className="sr-only">
        חיפוש מוצרים
      </label>
      <input
        id="site-search"
        name="q"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder="מה מחפשים?"
        onFocus={() => onFocusChange(true)}
        onBlur={() => onFocusChange(false)}
        className="h-14 w-full rounded-full border border-ink-200 bg-ink-50 pe-5 ps-14 text-lg text-ink-900 transition-[height,padding,border-color,background-color,box-shadow,color] duration-300 placeholder:text-ink-500 placeholder:transition-opacity hover:border-ink-300 focus:border-brand-400 focus:bg-white focus:shadow-[0_0_0_4px_var(--color-brand-100)] focus:outline-none group-data-[collapsed=true]/header:h-12 group-data-[collapsed=true]/header:cursor-pointer group-data-[collapsed=true]/header:bg-white group-data-[collapsed=true]/header:pe-0 group-data-[collapsed=true]/header:ps-11 group-data-[collapsed=true]/header:text-base group-data-[collapsed=true]/header:text-transparent group-data-[collapsed=true]/header:placeholder:opacity-0 group-data-[collapsed=true]/header:hover:border-brand-300 group-data-[collapsed=true]/header:hover:bg-brand-50"
      />
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute start-5 top-1/2 size-5 -translate-y-1/2 text-ink-500 transition-[inset-inline-start,width,height,color] duration-300 group-data-[collapsed=true]/header:start-3 group-data-[collapsed=true]/header:size-6 group-data-[collapsed=true]/header:text-ink-900"
      />
    </form>
  );
}

/**
 * The logo leads to the top of the home page. Already on it: glide up to the header
 * (and drop any #section from the address). Elsewhere: open the home page at its top.
 */
function goHome(e: MouseEvent<HTMLAnchorElement>) {
  if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  if (window.location.pathname === '/' && !window.location.search) {
    if (window.location.hash) history.replaceState(null, '', '/');
    glideToTop();
  } else {
    navigate('/'); // a new page starts at the top
  }
}

type Overlay = 'menu' | 'search' | null;

export default function Header() {
  const cart = useCart();
  const { business, catalog } = useContent();
  const here = window.location.pathname;
  const [isScrolled, setIsScrolled] = useState(false);

  // Phones and tablets: the menu or the search covers the page below the bar.
  const [overlay, setOverlay] = useState<Overlay>(null);
  const [closing, setClosing] = useState(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const searchRef = useRef<HTMLInputElement>(null);
  const toggleRef = useRef<HTMLButtonElement>(null);

  // Desktop: when collapsed, hovering (or keyboard-focusing) the header brings back the full version.
  const [hovered, setHovered] = useState(false);
  const [keyboardInside, setKeyboardInside] = useState(false);
  const [searchFocused, setSearchFocused] = useState(false); // typing in the desktop field keeps it open
  const hoverTimer = useRef<number | undefined>(undefined);
  const collapsed = isScrolled && !hovered && !keyboardInside && !searchFocused;

  useEffect(
    () => () => {
      window.clearTimeout(hoverTimer.current);
      window.clearTimeout(closeTimer.current);
    },
    [],
  );

  const onPointerEnter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return; // touch has no hover; tapping shouldn't reflow the header
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHovered(true), 120);
  };
  const onPointerLeave = () => {
    window.clearTimeout(hoverTimer.current);
    hoverTimer.current = window.setTimeout(() => setHovered(false), 220);
  };
  const onFocus = (e: FocusEvent) => {
    if ((e.target as Element).matches(':focus-visible')) setKeyboardInside(true);
  };
  const onBlur = (e: FocusEvent<HTMLElement>) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setKeyboardInside(false);
  };

  useEffect(() => {
    // Hysteresis: collapse past 56px, expand again only near the top, so the
    // header never flickers when the scroll position hovers at the threshold.
    const onScroll = () => {
      const y = window.scrollY;
      setIsScrolled((prev) => (prev ? y > 8 : y > 56));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  /** Open one overlay (closing the other), or close the open one with a quick fade. */
  const show = (next: Overlay) => {
    window.clearTimeout(closeTimer.current);
    setClosing(false);
    setOverlay(next);
  };
  const close = (instant = false) => {
    if (!overlay) return;
    const still = instant || window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('a11y-no-motion');
    if (still) return show(null);
    setClosing(true);
    window.clearTimeout(closeTimer.current);
    closeTimer.current = window.setTimeout(() => show(null), 200);
  };

  // While an overlay is open: the page behind stays put, Escape closes it, and the search field takes focus.
  useEffect(() => {
    if (!overlay) return;
    setScrollLocked(true);
    if (overlay === 'search') searchRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      close();
      toggleRef.current?.focus();
    };
    // Widening past tablet size: the desktop header takes over.
    const desktop = window.matchMedia('(min-width: 64rem)');
    const onWide = () => desktop.matches && show(null);
    window.addEventListener('keydown', onKey);
    desktop.addEventListener('change', onWide);
    return () => {
      setScrollLocked(false);
      window.removeEventListener('keydown', onKey);
      desktop.removeEventListener('change', onWide);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-run only when which overlay is open changes
  }, [overlay]);
  // A new page closes it at once.
  useEffect(() => show(null), [here]);

  const open = overlay !== null && !closing;
  const quickLinks = catalog.categories.slice(0, 5);

  return (
    <header
      data-scrolled={isScrolled}
      data-collapsed={collapsed}
      data-overlay={open || undefined}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      className="group/header fixed inset-x-0 top-0 z-50 border-b border-ink-900/10 bg-white/80 backdrop-blur-xl backdrop-saturate-150 transition-[background-color,border-color,box-shadow] duration-300 data-[overlay]:border-transparent data-[overlay]:bg-white lg:border-ink-100 lg:bg-white/95 lg:backdrop-blur-md lg:data-[scrolled=true]:shadow-[0_10px_30px_-18px_rgb(33_23_42/0.35)] lg:supports-[backdrop-filter]:bg-white/85"
    >
      {/* Phones and tablets: logo (start) · search, cart, menu (end), in one slim bar */}
      <div className="flex h-12 items-center justify-between gap-3 ps-4 pe-2 sm:h-14 sm:ps-6 sm:pe-4 lg:hidden">
        <a href="/" onClick={goHome} className="block rounded-full" aria-label={`${business.tradeName} – לדף הבית`}>
          <Logo eager alt="" compact className="size-9 shadow-none sm:size-10" />
        </a>

        <div className="flex items-center">
          {/* While the menu or search is open, only the close button stays */}
          <div className={`flex items-center transition-opacity duration-200 ${open ? 'pointer-events-none opacity-0' : ''}`} inert={open}>
            <button type="button" className={barIcon} aria-label="חיפוש" aria-expanded={overlay === 'search'} aria-controls="phone-search" onClick={() => show('search')}>
              <Search aria-hidden="true" strokeWidth={1.6} className="size-[1.1875rem]" />
            </button>
            <button
              type="button"
              onClick={cart.open}
              aria-haspopup="dialog"
              aria-label={cart.count === 0 ? 'סל הקניות, ריק' : cart.count === 1 ? 'סל הקניות, פריט אחד' : `סל הקניות, ${cart.count} פריטים`}
              className={barIcon}
            >
              <CartIcon aria-hidden="true" strokeWidth={1.6} className="size-5" />
              {cart.count > 0 && (
                <span
                  key={cart.count}
                  aria-hidden="true"
                  className="badge-bump absolute end-1 top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand-600 px-1 text-[0.625rem] font-bold leading-none text-white tabular-nums"
                >
                  {cart.count}
                </span>
              )}
            </button>
          </div>

          {/* Two lines that turn into an ✕ */}
          <button
            ref={toggleRef}
            type="button"
            className={barIcon}
            aria-label={overlay === 'search' ? 'סגירת החיפוש' : overlay === 'menu' ? 'סגירת התפריט' : 'תפריט'}
            aria-expanded={overlay === 'menu'}
            aria-controls="phone-menu"
            onClick={() => (overlay ? close() : show('menu'))}
          >
            <span aria-hidden="true" className="relative block h-[11px] w-[1.125rem]">
              <span className={`menu-line top-0.5 ${open ? 'translate-y-[2.75px] rotate-45' : ''}`} />
              <span className={`menu-line bottom-0.5 ${open ? '-translate-y-[2.75px] -rotate-45' : ''}`} />
            </span>
          </button>
        </div>
      </div>

      {/* Phones and tablets: the menu, over the whole page below the bar */}
      <div
        id="phone-menu"
        hidden={overlay !== 'menu'}
        data-lenis-prevent
        className={`overlay-panel absolute inset-x-0 top-full h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain bg-white sm:h-[calc(100dvh-3.5rem)] lg:hidden ${closing ? 'is-closing' : ''}`}
      >
        <div className="mx-auto max-w-2xl px-8 pb-28 pt-4 sm:px-12 sm:pt-8">
          <nav aria-label="קטגוריות">
            <ul>
              {catalog.categories.map((c, i) => {
                const href = categoryHref(c.id);
                return (
                  <li key={c.id} className="overlay-row" style={rowDelay(i)}>
                    <a
                      href={href}
                      aria-current={here === href ? 'page' : undefined}
                      onClick={() => close(true)}
                      className="block py-[0.4375rem] text-[1.75rem] font-semibold leading-tight tracking-[-0.01em] text-ink-900 transition-colors hover:text-brand-700 aria-[current=page]:text-brand-700"
                    >
                      {c.name}
                    </a>
                  </li>
                );
              })}
            </ul>
          </nav>

          <nav aria-labelledby="phone-service-title" className="overlay-row mt-10" style={rowDelay(catalog.categories.length)}>
            <h2 id="phone-service-title" className="text-xs font-medium text-ink-500">
              שירות לקוחות
            </h2>
            <ul className="mt-3 space-y-1">
              {serviceLinks.map((link) => (
                <li key={link.href}>
                  <a href={link.href} onClick={() => close(true)} className="block py-1 text-[0.9375rem] font-semibold text-ink-800 transition-colors hover:text-brand-700">
                    {link.label}
                  </a>
                </li>
              ))}
              {business.phone && (
                <li>
                  <a href={`tel:${telHref(business.phone)}`} className="block py-1 text-[0.9375rem] font-semibold text-ink-800 transition-colors hover:text-brand-700">
                    הזמנה בטלפון{' '}
                    <span dir="ltr" className="tabular-nums">
                      {business.phone}
                    </span>
                  </a>
                </li>
              )}
            </ul>
          </nav>
        </div>
      </div>

      {/* Phones and tablets: search, over the whole page below the bar */}
      <div
        id="phone-search"
        hidden={overlay !== 'search'}
        data-lenis-prevent
        className={`overlay-panel absolute inset-x-0 top-full h-[calc(100dvh-3rem)] overflow-y-auto overscroll-contain bg-white sm:h-[calc(100dvh-3.5rem)] lg:hidden ${closing ? 'is-closing' : ''}`}
      >
        <div className="mx-auto max-w-2xl px-8 pb-28 pt-4 sm:px-12 sm:pt-8">
          <form role="search" onSubmit={(e) => e.preventDefault()} className="overlay-row flex items-center gap-3 border-b border-ink-200 pb-3 transition-colors focus-within:border-brand-500" style={rowDelay(0)}>
            <Search aria-hidden="true" strokeWidth={1.6} className="size-6 shrink-0 text-ink-500" />
            <label htmlFor="phone-site-search" className="sr-only">
              חיפוש מוצרים
            </label>
            <input
              ref={searchRef}
              id="phone-site-search"
              name="q"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              placeholder="חיפוש באתר"
              className="min-w-0 flex-1 bg-transparent text-2xl font-semibold text-ink-900 placeholder:text-ink-400 focus:outline-none"
            />
          </form>

          <h2 className="overlay-row mt-8 text-xs font-medium text-ink-500" style={rowDelay(1)}>
            קישורים מהירים
          </h2>
          <ul className="mt-3">
            {quickLinks.map((c, i) => (
              <li key={c.id} className="overlay-row" style={rowDelay(i + 2)}>
                <a
                  href={categoryHref(c.id)}
                  onClick={() => close(true)}
                  className="flex items-center gap-3 py-1.5 text-[0.9375rem] font-semibold text-ink-800 transition-colors hover:text-brand-700"
                >
                  <ArrowLeft aria-hidden="true" strokeWidth={1.75} className="size-4 text-ink-400" />
                  {c.name}
                </a>
              </li>
            ))}
          </ul>
        </div>
      </div>

      {/* Desktop: search (start) · logo (centre) · cart (end) */}
      <div
        className={`mx-auto hidden max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-6 transition-[height] duration-500 ease-out-expo lg:grid ${
          collapsed ? 'h-[4.5rem]' : 'h-40'
        }`}
      >
        <div className="flex items-center justify-start">
          {/* The field itself, which narrows to a round magnifier while compact */}
          <div className="w-full max-w-md transition-[max-width] duration-500 ease-out-expo group-data-[collapsed=true]/header:max-w-12">
            <DesktopSearch onFocusChange={setSearchFocused} />
          </div>
        </div>

        <a href="/" onClick={goHome} className="block rounded-full" aria-label={`${business.tradeName} – לדף הבית`}>
          <Logo eager alt="" compact={collapsed} className={`transition-[width,height] duration-500 ease-out-expo ${collapsed ? 'size-14' : 'size-36'}`} />
        </a>

        <div className="flex items-center justify-end">
          <button
            type="button"
            onClick={cart.open}
            aria-haspopup="dialog"
            aria-label={cart.count === 0 ? 'סל הקניות, ריק' : cart.count === 1 ? 'סל הקניות, פריט אחד' : `סל הקניות, ${cart.count} פריטים`}
            className={deskButton}
          >
            <CartIcon aria-hidden="true" className="size-6 shrink-0" />
            <span aria-hidden="true" className="header-label">
              סל הקניות
            </span>
            {cart.count > 0 && (
              // On the icon's corner while compact; beside the label otherwise.
              <span
                key={cart.count}
                aria-hidden="true"
                className="badge-bump absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-white bg-brand-600 px-1 text-xs font-bold leading-none text-white tabular-nums group-data-[collapsed=false]/header:static group-data-[collapsed=false]/header:ms-2 group-data-[collapsed=false]/header:h-6 group-data-[collapsed=false]/header:min-w-6 group-data-[collapsed=false]/header:border-0 group-data-[collapsed=false]/header:px-1.5 group-data-[collapsed=false]/header:text-sm"
              >
                {cart.count}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Desktop: the category bar */}
      <nav aria-label="קטגוריות" className="hidden border-t border-ink-100 lg:block">
        <div className="nav-fade scrollbar-hide mx-auto max-w-[1600px] overflow-x-auto px-4">
          <ul className="flex h-12 w-max min-w-full items-center justify-center gap-2">
            {catalog.categories.map((c) => {
              const href = categoryHref(c.id);
              return (
                <li key={c.id}>
                  <a
                    href={href}
                    aria-current={here === href ? 'page' : undefined}
                    className="block whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium text-ink-700 transition-colors duration-200 hover:bg-brand-50 hover:text-brand-700 aria-[current=page]:bg-brand-50 aria-[current=page]:font-semibold aria-[current=page]:text-brand-700"
                  >
                    {c.name}
                  </a>
                </li>
              );
            })}
          </ul>
        </div>
      </nav>
    </header>
  );
}
