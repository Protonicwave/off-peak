import { Accuracy } from "./Accuracy.tsx";

export function Notes() {
  return (
    <div className="wrap notes">
      <section id="about">
        <h2>Cleanest is not always cheapest</h2>
        <p>Electricity is cleaner when more of it comes from wind, sun and nuclear, and dirtier when gas fills the gap. Off-Peak finds the stretch with the least carbon that is long enough for your job.</p>
        <p>It does not know your tariff. Unless your price changes through the day, moving a wash will not change your bill.</p>
        <p>Forecasts come from the <a href="https://carbonintensity.org.uk/">Carbon Intensity API</a> by NESO, used under <a href="https://creativecommons.org/licenses/by/4.0/">CC&nbsp;BY&nbsp;4.0</a>.</p>
        <p>If that runs short, Off-Peak goes by the wind and solar forecast instead. Contains BMRS data © Elexon Limited copyright and database right {new Date().getFullYear()}, used under <a href="https://www.elexon.co.uk/data/balancing-mechanism-reporting-agent/copyright-licence-bmrs-data/">its licence</a>.</p>
      </section>
      <section id="accuracy">
        <h2>How often is it right?</h2>
        <Accuracy />
      </section>
    </div>
  );
}
