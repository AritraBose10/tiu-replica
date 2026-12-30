import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import EnquiryForm from './EnquiryForm';

// ─── Meritto (NoPaperForms) enquiry widget ───────────────────────────────────
// Replaces the in-house EnquiryForm with Meritto's hosted widget so enquiries
// land directly in the Meritto CRM (account 7327, Form 1 — all courses).
//
// EnquiryForm.jsx and api/enquiry.js are intentionally left in the repo: to roll
// back, swap the import at the call site. Nothing else needs to change.
//
// Tracking is unchanged. The page-level pixels in index.html (GTM, Google Ads,
// Meta, OpenAI) fire as before, and the conversion snippets in pages/ThankYou.jsx
// are untouched — this component only reproduces the trigger that EnquiryForm
// used to provide, by setting the same sessionStorage flag and routing to
// /thank-you when the widget reports a submission.

export const MERITTO_WIDGET_ID = 'deebca9cf5ed6899f6798d00c6901c52';
export const MERITTO_BASE_URL = 'z84pd2g4qm.in4.widgets.nopaperforms.com';

const IFRAME_SCRIPT = `https://${MERITTO_BASE_URL}/vemwgts.js`;
const POPUP_SCRIPT = 'https://in4cdn.npfs.co/js/widget/vnpfwpopup.js';

// Same key ThankYou.jsx reads. Keep both in step if either changes.
const LEAD_FLAG_KEY = 'tiu_lead_submitted_at';

const markLeadSubmitted = () => {
    try {
        sessionStorage.setItem(LEAD_FLAG_KEY, String(Date.now()));
    } catch {
        /* private mode — the conversion is skipped, the lead is still captured */
    }
};

// The widget renders in a cross-origin iframe, so the page cannot read the form.
// Meritto posts a message on submission; we accept it only from its own origin
// and only when it looks like a success signal.
const isMerittoOrigin = (origin) => {
    try {
        const { hostname } = new URL(origin);
        return hostname.endsWith('.nopaperforms.com') || hostname.endsWith('.npfs.co');
    } catch {
        return false;
    }
};

const looksLikeSubmission = (data) => {
    const text =
        typeof data === 'string'
            ? data
            : data && typeof data === 'object'
              ? JSON.stringify(data)
              : '';
    return /success|submitted|thank|lead_created/i.test(text);
};

// Loads a script once per document and resolves when it is ready.
const loadScript = (src) =>
    new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${src}"]`);
        if (existing) {
            if (existing.dataset.loaded === 'true') return resolve();
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', reject, { once: true });
            return;
        }
        const el = document.createElement('script');
        el.src = src;
        el.async = true;
        el.addEventListener('load', () => {
            el.dataset.loaded = 'true';
            resolve();
        }, { once: true });
        el.addEventListener('error', reject, { once: true });
        document.body.appendChild(el);
    });

// Listens for the widget's submission message and routes to /thank-you so the
// existing conversion snippets fire exactly as they did for EnquiryForm.
const useConversionBridge = () => {
    const navigate = useNavigate();
    const navigateRef = useRef(navigate);

    useEffect(() => {
        navigateRef.current = navigate;
    }, [navigate]);

    useEffect(() => {
        const onMessage = (event) => {
            if (!isMerittoOrigin(event.origin)) return;
            if (!looksLikeSubmission(event.data)) return;
            markLeadSubmitted();
            navigateRef.current('/thank-you');
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, []);
};

// ─── Liveness ────────────────────────────────────────────────────────────────
// Earlier this waited for Meritto to postMessage the parent. That was wrong:
// the widget only speaks on submit, so a perfectly healthy widget was ruled
// dead after a few seconds and replaced. Use the frame's own origin instead.
//
// A cross-origin document that actually loaded is unreadable from here, so
// iframe.contentDocument is null. A frame Meritto refused never navigates at
// all — it stays on the initial about:blank, which IS same-origin, so
// contentDocument is readable. That inverts cleanly:
//     contentDocument === null  → Meritto served the form  → alive
//     contentDocument readable  → still about:blank         → blocked
// Poll, because a slow connection sits on about:blank for a moment first, and
// only call it dead once the frame is still blank at the deadline.
const BLOCK_VERDICT_MS = 10000;
const POLL_INTERVAL_MS = 400;

const frameHasLoadedCrossOrigin = (frame) => {
    if (!frame) return false;
    try {
        // null means the browser is withholding it: a real cross-origin document.
        return frame.contentDocument === null;
    } catch {
        // A throw is also a cross-origin document.
        return true;
    }
};

const useWidgetLiveness = (containerRef) => {
    const [status, setStatus] = useState('pending');

    useEffect(() => {
        let settled = false;
        const startedAt = Date.now();

        // A message from Meritto is still proof of life, it just isn't required.
        const onMessage = (event) => {
            if (settled || !isMerittoOrigin(event.origin)) return;
            settled = true;
            setStatus('alive');
        };
        window.addEventListener('message', onMessage);

        const poll = setInterval(() => {
            if (settled) return;
            const frame = containerRef.current?.querySelector('iframe');
            if (frameHasLoadedCrossOrigin(frame)) {
                settled = true;
                setStatus('alive');
                return;
            }
            if (Date.now() - startedAt >= BLOCK_VERDICT_MS) {
                settled = true;
                setStatus('dead');
            }
        }, POLL_INTERVAL_MS);

        return () => {
            window.removeEventListener('message', onMessage);
            clearInterval(poll);
        };
    }, [containerRef]);

    return status;
};

// Meritto's widget never reports its content height (it posts no messages at
// all), so the frame can't auto-size. A frame shorter than the form gives the
// iframe its own scrollbar, which looks broken inside the page. Size it to the
// taller case instead: the form stacks into one column on narrow screens, so
// mobile needs noticeably more room than desktop.
const MOBILE_WIDGET_HEIGHT = '820px';
const DESKTOP_WIDGET_HEIGHT = '660px';
const MOBILE_BREAKPOINT_PX = 768;

const pickWidgetHeight = () => {
    // Prerender has no window; assume the taller value so the first paint is
    // never too short, then the client render corrects it before the widget
    // script reads data-height.
    if (typeof window === 'undefined') return MOBILE_WIDGET_HEIGHT;
    return window.innerWidth < MOBILE_BREAKPOINT_PX
        ? MOBILE_WIDGET_HEIGHT
        : DESKTOP_WIDGET_HEIGHT;
};

// ─── Inline (iframe) widget ──────────────────────────────────────────────────
// Drop-in for <EnquiryForm />. Keeps the same props so call sites and layouts
// are unchanged.
const MerittoWidget = ({
    placement = 'unknown',
    title = 'Enquire Now',
    subtitle = 'Tell us a little about yourself and our admissions team will call you back.',
    bare = false,
    className = '',
    height,
}) => {
    const containerRef = useRef(null);
    const [resolvedHeight] = useState(() => height ?? pickWidgetHeight());
    useConversionBridge();
    const liveness = useWidgetLiveness(containerRef);

    useEffect(() => {
        // vemwgts.js scans for .npf_wgts when it runs. On SPA navigation the file
        // is cached but must execute again for the newly mounted container, so a
        // fresh element is appended per mount and removed on unmount.
        const el = document.createElement('script');
        el.src = IFRAME_SCRIPT;
        el.async = true;
        el.type = 'text/javascript';
        document.body.appendChild(el);
        return () => el.remove();
    }, []);

    // Meritto never answered — hand the visitor the in-house form so the enquiry
    // is still captured. api/enquiry.js is untouched, so this path still works.
    if (liveness === 'dead') {
        return (
            <EnquiryForm
                placement={`${placement}-fallback`}
                title={title}
                subtitle={subtitle}
                bare={bare}
                className={className}
            />
        );
    }

    // The iframe paints nothing until Meritto answers, so the container would sit
    // empty for up to LIVENESS_TIMEOUT_MS. Overlay a spinner for that window —
    // pointer-events-none so it never intercepts clicks meant for the widget, and
    // it clears the moment the widget reports in.
    const widget = (
        <div ref={containerRef} className="relative w-full" style={{ minHeight: resolvedHeight }}>
            <div
                className="npf_wgts w-full"
                data-height={resolvedHeight}
                data-w={MERITTO_WIDGET_ID}
                data-placement={placement}
            />
            {liveness === 'pending' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none">
                    <div className="w-8 h-8 rounded-full border-2 border-white/15 border-t-[#FF0000] animate-spin" />
                    <p className="text-gray-500 text-xs tracking-wide">Loading enquiry form…</p>
                </div>
            )}
        </div>
    );

    if (bare) return <div className={className}>{widget}</div>;

    return (
        <div className={`w-full ${className}`}>
            {title && (
                <h3 className="text-2xl md:text-3xl font-bold text-white mb-2">{title}</h3>
            )}
            {subtitle && <p className="text-gray-400 text-sm mb-6">{subtitle}</p>}
            <div className="rounded-2xl overflow-hidden bg-white/[0.03] border border-white/10">
                {widget}
            </div>
        </div>
    );
};

// ─── Pop-up widget ───────────────────────────────────────────────────────────
// A button that opens the same form in Meritto's modal. Use where a full form
// would crowd the layout.
export const MerittoPopupButton = ({
    label = 'Enquire Now',
    className = '',
    formTitle = 'Admissions Enquiry',
}) => {
    const [ready, setReady] = useState(false);
    useConversionBridge();

    useEffect(() => {
        let cancelled = false;
        loadScript(POPUP_SCRIPT)
            .then(() => {
                if (cancelled) return;
                if (typeof window.NpfWidgetsInit !== 'function') return;
                // Initialise once per page; the constructor binds every button
                // carrying the npfWidget-<id> class.
                if (!window.__tiuNpfPopup) {
                    window.__tiuNpfPopup = new window.NpfWidgetsInit({
                        widgetId: MERITTO_WIDGET_ID,
                        baseurl: MERITTO_BASE_URL,
                        formTitle,
                        titleColor: '#FF0000',
                        backgroundColor: '#0a0a0f',
                        iframeHeight: '540px',
                        buttonbgColor: '#FF0000',
                        buttonTextColor: '#FFF',
                    });
                }
                setReady(true);
            })
            .catch(() => setReady(false));
        return () => {
            cancelled = true;
        };
    }, [formTitle]);

    return (
        <button
            type="button"
            className={`npfWidgetButton npfWidget-${MERITTO_WIDGET_ID} ${className}`}
            data-ready={ready ? 'true' : 'false'}
        >
            {label}
        </button>
    );
};

export default MerittoWidget;
