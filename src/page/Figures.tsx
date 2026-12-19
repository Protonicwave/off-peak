import { timeOf, type Plan } from "../shared/plan.ts";
import { clock, dayName } from "../shared/times.ts";

export function Figures({ plan }: { plan: Plan }) {
  return (
    <details>
      <summary>See every half hour as a table</summary>
      <div className="figures" tabIndex={0} role="region" aria-label="Carbon forecast table">
        <table>
          <thead><tr><th scope="col">From</th><th scope="col">g of CO<sub>2</sub> per kWh</th></tr></thead>
          <tbody>
            {plan.values.map((value, i) => (
              <tr key={timeOf(plan, i)}>
                <th scope="row">{clock(timeOf(plan, i))} {dayName(timeOf(plan, i), plan.now)}</th>
                <td>{value}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}
