import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Loader2, RefreshCw } from 'lucide-react';

// ─── Admissions enquiry form ─────────────────────────────────────────────────
// Replaces the ExtraEdge "softiu / form-8" widget with the same fields:
// Full Name, Mobile No., Email Id, State, City, Course, Captcha, I agree.
// Submits to /api/enquiry, which checks the captcha and forwards to a Google Sheet.

const COURSES = [
  'B.Tech CSE with Cloud Computing',
  'B.Tech Computer Science Engineering Data Science',
  'B.Tech Computer Science Engineering',
  'B.Tech CSE with Artificial Intelligence and Machine Learning',
  'B.Tech in Semiconductor Technology',
  'B.Tech COMPUTER SCIENCE AND INFORMATION TECHNOLOGY',
  'B.Tech.CSE in Cyber Security and Block Chain',
  'M.Tech in AI/ML',
  'BBA (Hons) with Specialization in Business Analytics in collaboration with IBM',
  'Bachelor of Hotel and Hospitality Management',
  'Master of Business Administration (MBA)-MARKETING,HUMAN RESOURCE,FINANCE,ENTREPRENEURSHIP,INFORMATION TECHNOLOGY',
  'Executive MBA',
  'B.Des in Visual Communication and Digital Design (in collaboration with Ecole Intuit Lab)',
  'B.Des in Game Art and Design (in collaboration with Ecole Intuit Lab)',
  'B.Des in Product Design (in collaboration with Ecole Intuit Lab)',
  'B.Des in Fashion Design and Sustainability (in collaboration with ESEDS School of Fashion Design)',
  'B.Des in Interior Design and Sustainability (in collaboration with ESEDS School of Fashion Design)',
  'M.Des in Advertising Design & Digital Communication (collaboration with Ecole Intuit Lab)',
  'M.Des in Fashion Design and Sustainability (in collaboration with ESEDS School of Fashion Design)',
  'M.Des in Interior Design and Sustainability (in collaboration with ESEDS School of Fashion Design)',
  'Bachelor of Physiotherapy (BPT)',
  'Bachelors of Medical Radiology and Imaging Technology (BMRIT)',
  'B.Sc. (Hons.) in Anesthesia and Operation Theater Technology',
  'B.Sc. (Hons.) in Cardiovascular Technology',
  'Master of Physiotherapy (MPT)',
  'Masters of Medical Lab Technology (MMLT)',
  'B.Sc. (Hons.) in Film Making',
  'B.Sc. (Hons.) in Game Development',
  'B.Sc. (Hons.) in Sound Engineering',
  'B.Sc. (Hons.) in Visual Effect and Animation',
  'BCA (Hons) with Specialization in Data Science and Artificial Intelligence in collaboration with IBM',
  'B.Sc. in Cyber Security and Ethical Hacking',
  'B.Sc. in Data analytics and Generative AI',
  'MCA in Data Science and AI',
  'B.Des in Animation and Motion Design',
];

// Read (and cleared) by pages/ThankYou.jsx so conversions fire once per real submission.
const LEAD_FLAG_KEY = 'tiu_lead_submitted_at';

const UTM_KEYS =['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'];

// Same attribution rule the ExtraEdge embed used: remember a UTM landing URL for 30 days.
function rememberLandingUrl() {
  try {
    const p = new URLSearchParams(window.location.search);
    if (![...UTM_KEYS, 'channel'].some((k) => p.has(k))) return;
    const u = new URL(window.location.href);
    if (p.has('channel') && !p.has('utm_source')) u.searchParams.set('utm_source', p.get('channel'));
    localStorage.setItem('stored_url', JSON.stringify({ url: u.href, expiry: Date.now() + 2592000000 }));
  } catch { /* storage may be blocked */ }
}

function attribution() {
  let landingUrl = '';
  try {
    const stored = JSON.parse(localStorage.getItem('stored_url') || 'null');
    if (stored && stored.expiry > Date.now()) landingUrl = stored.url;
  } catch { /* ignore */ }
  const src = new URL(landingUrl || window.location.href);
  const get = (k) => (src.searchParams.get(k) || '').slice(0, 200);
  return {
    pageUrl: window.location.href.slice(0, 1000),
    landingUrl: landingUrl.slice(0, 1000),
    utmSource: get('utm_source') || get('channel'),
    utmMedium: get('utm_medium'),
    utmCampaign: get('utm_campaign'),
    utmTerm: get('utm_term'),
    utmContent: get('utm_content'),
  };
}

const track = (eventName, params = {}) => {
  try {
    if (typeof window.gtag === 'function') window.gtag('event', eventName, params);
    if (typeof window.fbq === 'function') window.fbq('trackCustom', eventName, params);
  } catch { /* analytics must never break the page */ }
};

// Loaded once per page and shared by every form instance.
let citiesPromise = null;
const loadCities = () => {
  if (!citiesPromise) {
    citiesPromise = fetch('/data/india-states-cities.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('cities'))))
      .catch((e) => { citiesPromise = null; throw e; });
  }
  return citiesPromise;
};

const EMPTY = { fullName: '', countryCode: '91', mobile: '', email: '', state: '', city: '', course: '', captcha: '', agree: false, website: '' };

function validateClient(f) {
  const e = {};
  if (!f.fullName.trim()) e.fullName = 'Full Name is mandatory.';
  else if (!/^[A-Za-z .'-]{2,50}$/.test(f.fullName.trim())) e.fullName = 'Enter valid Full Name.';
  if (!f.mobile) e.mobile = 'Mobile No. is mandatory.';
  else if (f.countryCode === '91' ? !/^[6-9]\d{9}$/.test(f.mobile) : !/^\d{6,12}$/.test(f.mobile)) e.mobile = 'Please enter a valid 10 digit Mobile No.';
  if (!f.email.trim()) e.email = 'Email Id is mandatory.';
  else if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email.trim())) e.email = 'Enter valid Email Id.';
  if (!f.state) e.state = 'State is mandatory.';
  if (!f.city.trim()) e.city = 'City is mandatory.';
  if (!f.course) e.course = 'Course is mandatory.';
  if (!f.captcha.trim()) e.captcha = 'Captcha is mandatory.';
  if (!f.agree) e.agree = 'Please accept to continue.';
  return e;
}

const fieldBase = 'w-full bg-white/[0.04] border rounded-xl px-4 py-3 text-sm placeholder:text-gray-500 focus:outline-none focus:bg-white/[0.06] transition-colors';
const borderClass = (err) => (err ? 'border-red-500/70 focus:border-red-500' : 'border-white/10 focus:border-[#FF0000]/60');
const fieldClass = (err) => `${fieldBase} text-white ${borderClass(err)}`;
const selectClass = (err, empty) => `${fieldBase} ${borderClass(err)} appearance-none pr-10 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${empty ? 'text-gray-500' : 'text-white'}`;

const Chevron = () => (
  <svg className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
    <path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
  </svg>
);

const FieldError = ({ id, msg }) => (msg ? <p id={id} className="mt-1.5 text-[11px] text-red-400">{msg}</p> : null);

/**
 * @param {string}  placement  where the form sits, saved to the sheet (e.g. "contact-page")
 * @param {string}  title      heading inside the card; pass null to hide it
 * @param {string}  subtitle   optional line under the heading
 * @param {boolean} bare       true = no card around the form (for popups that draw their own)
 */
const EnquiryForm = ({ placement = 'website', title = 'Enquire Now', subtitle = '', bare = false, className = '' }) => {
  const navigate = useNavigate();
  const uid = useRef(`enq-${Math.random().toString(36).slice(2, 8)}`).current;
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | submitting | error
  const [serverError, setServerError] = useState('');
  const [cities, setCities] = useState(null);
  const [captcha, setCaptcha] = useState({ svg: '', token: '', loading: true, failed: false });
  const viewTracked = useRef(false);

  const refreshCaptcha = useCallback(async () => {
    setCaptcha((c) => ({ ...c, loading: true, failed: false }));
    try {
      const r = await fetch('/api/enquiry', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      const { svg, token } = await r.json();
      setCaptcha({ svg, token, loading: false, failed: false });
    } catch {
      setCaptcha({ svg: '', token: '', loading: false, failed: true });
    }
    setForm((f) => ({ ...f, captcha: '' }));
  }, []);

  useEffect(() => {
    rememberLandingUrl();
    refreshCaptcha();
    loadCities().then(setCities).catch(() => setCities({}));
    if (!viewTracked.current) {
      viewTracked.current = true;
      track('enquiry_form_view', { form: placement });
    }
  }, [refreshCaptcha, placement]);

  const set = (field, value) => {
    setForm((f) => ({ ...f, [field]: value }));
    if (errors[field]) setErrors((e) => ({ ...e, [field]: undefined }));
  };
  const onText = (field) => (e) => set(field, e.target.value);

  const stateCities = (cities && form.state && cities[form.state]) || [];
  const freeTextCity = !!form.state && cities !== null && stateCities.length === 0; // e.g. "Other"

  const handleSubmit = async (e) => {
    e.preventDefault();
    setServerError('');
    const clientErrors = validateClient(form);
    if (Object.keys(clientErrors).length) {
      setErrors(clientErrors);
      const first = document.getElementById(`${uid}-${Object.keys(clientErrors)[0]}`);
      first?.focus();
      return;
    }

    setStatus('submitting');
    track('form_submit_attempt', { form: placement });
    try {
      const res = await fetch('/api/enquiry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          fullName: form.fullName.trim(),
          email: form.email.trim(),
          city: form.city.trim(),
          captcha: form.captcha.trim(),
          captchaToken: captcha.token,
          placement,
          ...attribution(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const fieldErrs = {};
        for (const [k, v] of Object.entries(data.details || {})) fieldErrs[k] = Array.isArray(v) ? v[0] : String(v);
        if (fieldErrs.captcha) fieldErrs.captcha = 'Incorrect captcha, please try the new one.';
        setErrors(fieldErrs);
        throw new Error(data.error || 'Something went wrong. Please try again.');
      }
      track('form_submit', { form: placement, course: form.course });
      // One-time pass: /thank-you only reports an ad conversion when this is set.
      try { sessionStorage.setItem(LEAD_FLAG_KEY, String(Date.now())); } catch { /* storage blocked */ }
      navigate('/thank-you');
    } catch (err) {
      setStatus('error');
      setServerError(err.message || 'Something went wrong. Please try again.');
      refreshCaptcha(); // a captcha can only be tried once
    }
  };

  const err = (k) => errors[k];
  const aria = (k) => ({ id: `${uid}-${k}`, 'aria-invalid': !!err(k), 'aria-describedby': err(k) ? `${uid}-${k}-err` : undefined });

  const body = (
    <form onSubmit={handleSubmit} noValidate className="space-y-3.5">
      {title && (
        <div className="text-center pb-1">
          <h3 className="text-2xl font-black text-white tracking-tight">{title}</h3>
          <div className="mx-auto mt-2 h-0.5 w-12 rounded-full" style={{ background: 'linear-gradient(90deg, #FF0000, #CC0000)' }} />
          {subtitle && <p className="text-gray-400 text-xs mt-2">{subtitle}</p>}
        </div>
      )}

      {/* Honeypot — hidden from people, bots tend to fill it */}
      <input type="text" name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={onText('website')}
        className="hidden" aria-hidden="true" />

      <div>
        <label htmlFor={`${uid}-fullName`} className="sr-only">Full Name</label>
        <input {...aria('fullName')} type="text" autoComplete="name" maxLength={50} placeholder="Enter Full Name*"
          value={form.fullName} onChange={onText('fullName')} className={fieldClass(err('fullName'))} />
        <FieldError id={`${uid}-fullName-err`} msg={err('fullName')} />
      </div>

      <div>
        <label htmlFor={`${uid}-mobile`} className="sr-only">Mobile No.</label>
        <div className="flex gap-2">
          <div className="relative w-[88px] shrink-0">
            <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm text-gray-400">+</span>
            <input type="text" inputMode="numeric" aria-label="Country code" maxLength={3} value={form.countryCode}
              onChange={(e) => set('countryCode', e.target.value.replace(/\D/g, ''))}
              className={`${fieldClass(false)} pl-7 pr-2 text-center`} />
          </div>
          <input {...aria('mobile')} type="tel" inputMode="numeric" autoComplete="tel-national" placeholder="Enter Mobile No.*"
            maxLength={form.countryCode === '91' ? 10 : 12} value={form.mobile}
            onChange={(e) => set('mobile', e.target.value.replace(/\D/g, ''))} className={fieldClass(err('mobile'))} />
        </div>
        <FieldError id={`${uid}-mobile-err`} msg={err('mobile')} />
      </div>

      <div>
        <label htmlFor={`${uid}-email`} className="sr-only">Email Id</label>
        <input {...aria('email')} type="email" autoComplete="email" maxLength={100} placeholder="Enter Email Id*"
          value={form.email} onChange={onText('email')} className={fieldClass(err('email'))} />
        <FieldError id={`${uid}-email-err`} msg={err('email')} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div>
          <label htmlFor={`${uid}-state`} className="sr-only">State</label>
          <div className="relative">
            <select {...aria('state')} value={form.state} disabled={cities === null}
              onChange={(e) => { setForm((f) => ({ ...f, state: e.target.value, city: '' })); setErrors((x) => ({ ...x, state: undefined, city: undefined })); }}
              className={selectClass(err('state'), !form.state)}>
              <option value="" disabled>{cities === null ? 'Loading states…' : 'Select State*'}</option>
              {cities && Object.keys(cities).map((s) => <option key={s} value={s} className="bg-[#0a0a0f] text-white">{s}</option>)}
            </select>
            <Chevron />
          </div>
          <FieldError id={`${uid}-state-err`} msg={err('state')} />
        </div>

        <div>
          <label htmlFor={`${uid}-city`} className="sr-only">City</label>
          {freeTextCity ? (
            <input {...aria('city')} type="text" maxLength={100} placeholder="Enter City*" value={form.city}
              onChange={onText('city')} className={fieldClass(err('city'))} />
          ) : (
            <div className="relative">
              <select {...aria('city')} value={form.city} disabled={!form.state} onChange={onText('city')}
                className={selectClass(err('city'), !form.city)}>
                <option value="" disabled>{form.state ? 'Select City*' : 'Select State first'}</option>
                {stateCities.map((c) => <option key={c} value={c} className="bg-[#0a0a0f] text-white">{c}</option>)}
              </select>
              <Chevron />
            </div>
          )}
          <FieldError id={`${uid}-city-err`} msg={err('city')} />
        </div>
      </div>

      <div>
        <label htmlFor={`${uid}-course`} className="sr-only">Course</label>
        <div className="relative">
          <select {...aria('course')} value={form.course} onChange={onText('course')} className={selectClass(err('course'), !form.course)}>
            <option value="" disabled>Select Course*</option>
            {COURSES.map((c) => <option key={c} value={c} className="bg-[#0a0a0f] text-white">{c}</option>)}
          </select>
          <Chevron />
        </div>
        <FieldError id={`${uid}-course-err`} msg={err('course')} />
      </div>

      {/* Captcha */}
      <div>
        <label htmlFor={`${uid}-captcha`} className="sr-only">Enter the text shown in the image</label>
        <div className="flex gap-2 items-stretch">
          <div className="relative shrink-0 w-[120px] h-[40px] sm:w-[150px] sm:h-[50px] self-center rounded-xl overflow-hidden border border-white/10 bg-[#140707] flex items-center justify-center">
            {captcha.loading && <Loader2 className="w-5 h-5 animate-spin text-gray-500" />}
            {!captcha.loading && captcha.failed && <span className="text-[11px] text-gray-500 px-2 text-center">Couldn't load</span>}
            {!captcha.loading && captcha.svg && (
              <img src={`data:image/svg+xml;utf8,${encodeURIComponent(captcha.svg)}`} alt="Captcha text" width={150} height={50} draggable={false} className="select-none w-full h-full" />
            )}
          </div>
          <button type="button" onClick={refreshCaptcha} aria-label="Refresh captcha" title="Refresh"
            className="shrink-0 w-11 rounded-xl border border-white/10 bg-white/[0.04] text-gray-400 hover:text-white hover:border-[#FF0000]/50 transition-colors flex items-center justify-center">
            <RefreshCw className={`w-4 h-4 ${captcha.loading ? 'animate-spin' : ''}`} />
          </button>
          <input {...aria('captcha')} type="text" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={10}
            placeholder="Enter Text*" value={form.captcha} onChange={onText('captcha')}
            className={`${fieldClass(err('captcha'))} min-w-0 uppercase tracking-[0.2em] placeholder:tracking-normal placeholder:normal-case`} />
        </div>
        <FieldError id={`${uid}-captcha-err`} msg={err('captcha')} />
      </div>

      <div>
        <label className="flex items-start gap-3 cursor-pointer select-none group">
          <input {...aria('agree')} type="checkbox" checked={form.agree} onChange={(e) => set('agree', e.target.checked)}
            className="peer sr-only" />
          <span className={`mt-0.5 w-5 h-5 shrink-0 rounded-md border flex items-center justify-center transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[#FF0000]/50
            ${form.agree ? 'bg-[#FF0000] border-[#FF0000]' : err('agree') ? 'border-red-500/70 bg-white/[0.04]' : 'border-white/20 bg-white/[0.04] group-hover:border-white/40'}`}>
            {form.agree && (
              <svg className="w-3.5 h-3.5 text-white" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path fillRule="evenodd" d="M16.7 5.3a1 1 0 010 1.4l-8 8a1 1 0 01-1.4 0l-4-4a1 1 0 111.4-1.4l3.3 3.29 7.3-7.3a1 1 0 011.4 0z" clipRule="evenodd" />
              </svg>
            )}
          </span>
          <span className="text-xs text-gray-400 leading-relaxed">
            I agree to receive information regarding my submitted applications by signing up on Techno India.<span className="text-[#FF0000]">*</span>
          </span>
        </label>
        <FieldError id={`${uid}-agree-err`} msg={err('agree')} />
      </div>

      {status === 'error' && serverError && (
        <p role="alert" className="flex items-center gap-2 text-red-400 text-xs bg-red-500/10 border border-red-500/20 rounded-xl px-3 py-2.5">
          <AlertCircle className="w-4 h-4 flex-shrink-0" /> {serverError}
        </p>
      )}

      <button type="submit" disabled={status === 'submitting'}
        style={{ background: 'linear-gradient(135deg, #FF0000, #CC0000)' }}
        className="w-full inline-flex items-center justify-center gap-2 text-white px-6 py-4 rounded-full font-black text-sm tracking-widest uppercase shadow-[0_4px_20px_rgba(255,0,0,0.35)] hover:shadow-[0_6px_30px_rgba(255,0,0,0.5)] hover:scale-[1.015] active:scale-[0.99] transition-all disabled:opacity-60 disabled:hover:scale-100">
        {status === 'submitting'
          ? (<><Loader2 className="w-4 h-4 animate-spin" /> Submitting…</>)
          : (<>Submit <ArrowRight className="w-4 h-4" /></>)}
      </button>
    </form>
  );

  if (bare) return <div className={className}>{body}</div>;

  return (
    <div className={`relative w-full bg-white/5 backdrop-blur-xl border border-white/10 rounded-3xl shadow-2xl p-5 sm:p-8 overflow-hidden ${className}`}>
      <div className="absolute top-0 left-0 right-0 h-1" style={{ background: 'linear-gradient(90deg, #FF0000, #CC0000)' }} />
      {body}
    </div>
  );
};

export default EnquiryForm;
