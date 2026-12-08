import React, { useEffect, useState } from 'react';
import pricing from '../../content/pricing.json';

type Code = 'USD' | 'GBP' | 'EUR' | 'CAD';
const CANADA = /^America\/(Toronto|Edmonton|Vancouver|Winnipeg|Halifax|Regina|St_Johns|Moncton|Whitehorse|Yellowknife|Iqaluit|Glace_Bay|Goose_Bay|Swift_Current|Dawson_Creek|Fort_Nelson|Creston|Atikokan|Blanc-Sablon|Cambridge_Bay|Inuvik|Rankin_Inlet|Resolute|Dawson)$/;

// Best guess from the visitor's time zone; they can always switch.
export function guessCurrency():Code {
  try {
    const saved = localStorage.getItem('dwn-currency');
    if (saved && ['USD', 'GBP', 'EUR', 'CAD'].includes(saved)) return saved as Code;
  } catch { /* storage optional */ }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  if (CANADA.test(zone)) return 'CAD';
  if (zone === 'Europe/London' || zone === 'Europe/Belfast') return 'GBP';
  if (zone.startsWith('Europe/')) return 'EUR';
  return 'USD';
}

const symbol = (code:Code) => pricing.currencies.find(c => c.code === code)!.symbol;

/* Membership pricing: three plans, currency tabs, one call to action per plan. Flat and quiet,
   with the annual plan marked as best value. `tone` matches a dark or light section. */
const Pricing:React.FC<{ tone?:'dark'|'light'; placement:string }> = ({ tone = 'dark', placement }) => {
  const [code, setCode] = useState<Code>('USD');
  useEffect(() => setCode(guessCurrency()), []);
  const choose = (next:Code) => { setCode(next); try { localStorage.setItem('dwn-currency', next); } catch { /* optional */ } };
  const dark = tone === 'dark';
  return (
    <div className={dark ? 'text-ivory' : 'text-primary'}>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-6">
        <div>
          <p className={`text-xs font-bold uppercase tracking-[0.18em] ${dark ? 'text-accent' : 'text-primary/60'}`}>DWN membership</p>
          <h3 className="text-2xl sm:text-3xl font-black tracking-tight mt-2">Choose your plan</h3>
          <p className={`mt-1 text-sm sm:text-base ${dark ? 'text-ivory/70' : 'text-primary/70'}`}>{pricing.includes}.</p>
        </div>
        <div role="tablist" aria-label="Currency" className={`inline-flex self-start sm:self-auto rounded-full p-1 ${dark ? 'bg-ivory/10' : 'bg-primary/5 border border-primary/10'}`}>
          {pricing.currencies.map(c => (
            <button key={c.code} role="tab" aria-selected={code === c.code} onClick={() => choose(c.code as Code)}
              className={`px-3.5 py-1.5 rounded-full text-sm font-bold transition-colors ${code === c.code
                ? (dark ? 'bg-accent text-primary' : 'bg-primary text-ivory')
                : (dark ? 'text-ivory/80 hover:text-ivory' : 'text-primary/70 hover:text-primary')}`}>
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {pricing.plans.map(plan => {
          const featured = !!plan.featured;
          const card = featured
            ? (dark ? 'bg-ivory text-primary border-accent' : 'bg-primary text-ivory border-primary')
            : (dark ? 'bg-ivory/5 border-ivory/15' : 'bg-white border-primary/10');
          const sub = featured ? (dark ? 'text-primary/70' : 'text-ivory/70') : (dark ? 'text-ivory/65' : 'text-primary/65');
          const perMonth = plan.perMonth?.[code as keyof typeof plan.perMonth];
          return (
            <article key={plan.id} className={`relative rounded-2xl border-2 p-6 flex flex-col ${card}`}>
              {plan.badge && <span className={`absolute -top-3 left-6 text-[11px] font-black uppercase tracking-widest px-3 py-1 rounded-full ${dark ? 'bg-accent text-primary' : 'bg-accent text-primary'}`}>{plan.badge}</span>}
              <h4 className="text-lg font-black">{plan.name}</h4>
              <p className={`text-sm ${sub}`}>{plan.billing}</p>
              <p className="mt-5 flex items-baseline gap-1.5">
                <span className="text-4xl sm:text-5xl font-black tracking-tight tabular-nums">{symbol(code)}{plan.prices[code]}</span>
                <span className={`text-sm font-semibold ${sub}`}>{plan.per === 'once' ? 'one time' : plan.per}</span>
              </p>
              <p className={`text-sm mt-1 h-5 ${sub}`}>{perMonth ? `About ${symbol(code)}${perMonth} a month` : plan.id === 'lifetime' ? 'Pay once, keep access' : 'Renews every month'}</p>
              <a href={pricing.checkout} target="_blank" rel="noreferrer" data-offer-id="dwn-membership" data-cta={`${placement}_${plan.id}_${code}`}
                className={`mt-6 text-center font-bold text-sm uppercase tracking-widest py-3.5 rounded-full transition-colors ${featured
                  ? (dark ? 'bg-primary text-ivory hover:bg-dark' : 'bg-accent text-primary hover:bg-ivory')
                  : (dark ? 'border-2 border-ivory/70 text-ivory hover:bg-ivory hover:text-primary' : 'border-2 border-primary text-primary hover:bg-primary hover:text-ivory')}`}>
                {pricing.cta}
              </a>
              <p className={`text-xs text-center mt-2.5 ${sub}`}>{plan.hint}</p>
            </article>
          );
        })}
      </div>
      <p className={`text-xs mt-4 ${dark ? 'text-ivory/60' : 'text-primary/60'}`}>Secure checkout and member access on Selfany. Prices shown in {code}. Membership is education and community; results depend on your own effort and nothing is guaranteed.</p>
    </div>
  );
};

export default Pricing;
