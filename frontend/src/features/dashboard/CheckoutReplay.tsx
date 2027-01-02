import { useState } from 'react';
import { Network, ShoppingBag, CreditCard, BellRing } from 'lucide-react';
import './checkout-replay.css';

const symbols = [Network, ShoppingBag, CreditCard, BellRing];

const steps = [
  ['Gateway', '18 ms', 'The gateway accepts a checkout request and forwards it to Orders.'],
  ['Orders', '42 ms', 'Orders reserves inventory, then waits for the payment response.'],
  ['Payment', '4,200 ms', 'Payment times out. Orders returns an error and the gateway reports a failed checkout.'],
  ['Incident', 'Payment first', 'Payment timed out first in this trace. Check its dependencies before confirming a root cause.']
];

export function CheckoutReplay() {
  const [step, setStep] = useState(0);
  return <details className="checkout-replay" open>
    <summary>Trace a checkout outage <small>Guided example · Separate from the simulator</small></summary>
    <div role="group" className="request-stages" aria-label="Sample request trace">
      {steps.map(([name, value], i) => {
        const Icon = symbols[i];
        return <button type="button" key={name} aria-pressed={step === i}
          data-passed={step > i} onClick={() => setStep(i)}>
          <span className="request-node"><Icon size={23} aria-hidden="true"/></span>
          <span>{name}</span><strong>{value}</strong>
        </button>;
      })}
    </div>
    <footer>
      <p role="status"><span key={step}><b>{step+1} of {steps.length} · {steps[step][0]}</b> — {steps[step][2]}</span></p>
      <button type="button" className="console-link" disabled={step === 0} onClick={() => setStep(step - 1)}>← Previous step</button>
      <button type="button" className="console-link" onClick={() => setStep((step + 1) % steps.length)}>
        {step === steps.length - 1 ? 'Restart trace' : 'Next step →'}
      </button>
    </footer>
  </details>;
}
