import { useState } from 'react';
import './checkout-replay.css';

const steps = [
  ['Gateway', '18 ms', 'The gateway accepts a checkout request and forwards it to Orders.'],
  ['Orders', '42 ms', 'Orders reserves inventory, then waits for the payment response.'],
  ['Payment', '4,200 ms', 'Payment times out. Orders returns an error and the gateway reports a failed checkout.'],
  ['Incident', '1 root cause', 'The three events share a trace ID. Investigate Payment first, then verify that checkout recovers.']
];

export function CheckoutReplay() {
  const [step, setStep] = useState(0);
  return <details className="checkout-replay">
    <summary>Replay a sample checkout outage <small>Simulation only</small></summary>
    <div role="group" aria-label="Sample request trace">
      {steps.map(([name, value], i) =>
        <button type="button" key={name} aria-pressed={step === i} onClick={() => setStep(i)}>
          {i + 1}. {name}<strong>{value}</strong>
        </button>)}
    </div>
    <footer>
      <p role="status"><span key={step}>{steps[step][2]}</span></p>
      <button type="button" className="console-link" onClick={() => setStep((step + 1) % steps.length)}>
        {step === steps.length - 1 ? 'Restart trace' : 'Next step →'}
      </button>
    </footer>
  </details>;
}
